import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as moderate } from "../moderate/route";
import { GET as issueToken } from "../token/route";

const roomId = "11111111-1111-4111-8111-111111111111";
const organizerId = "22222222-2222-4222-8222-222222222222";
const listenerId = "33333333-3333-4333-8333-333333333333";
const requestId = "44444444-4444-4444-8444-444444444444";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  rpc: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  room: vi.fn(),
  participant: vi.fn(),
}));

vi.mock("@/lib/auth-server", () => ({ requireAuth: mocks.auth }));
vi.mock("@/lib/war-room-server", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/war-room-server")>(),
  warRoomServices: () => ({
    apiKey: "test-api-key",
    apiSecret: "test-api-secret-long-enough-for-local-signing",
    liveKit: { updateParticipant: mocks.update, removeParticipant: mocks.remove },
    db: {
      rpc: mocks.rpc,
      from: (table: string) => {
        const read = table === "rooms" ? mocks.room : mocks.participant;
        const query = { select: () => query, eq: () => query, maybeSingle: read, single: read };
        return query;
      },
    },
  }),
}));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_LIVEKIT_URL", undefined);
  mocks.auth.mockResolvedValue({ id: listenerId });
  mocks.room.mockResolvedValue({ data: {
    creator_id: organizerId, status: "active", created_at: new Date().toISOString(), duration_minutes: 60,
  } });
  mocks.participant.mockResolvedValue({ data: { role: "listener", restriction: null } });
  mocks.rpc.mockResolvedValue({ error: null });
});
afterEach(() => vi.unstubAllEnvs());

const tokenRequest = () => new NextRequest(`http://localhost/api/livekit/token?room=${roomId}&identity=${organizerId}`);
const moderationRequest = (action: string) => new Request("http://localhost/api/livekit/moderate", {
  method: "POST",
  body: JSON.stringify({ roomId, userId: listenerId, requestId, action }),
});

async function claims(response: Response) {
  expect(response.status).toBe(200);
  const { token } = await response.json();
  return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
}

describe("War Room audio and moderation", () => {
  it("binds the listener token to the signed-in identity and forbids publishing", async () => {
    const jwt = await claims(await issueToken(tokenRequest()));
    expect(jwt.sub).toBe(listenerId);
    expect(jwt.video).toMatchObject({ room: `war-room-${roomId}`, canPublish: false, canPublishData: false });
  });

  it.each([organizerId, listenerId])("grants only microphone publishing to an authorized speaker", async userId => {
    mocks.auth.mockResolvedValue({ id: userId });
    if (userId === listenerId) mocks.participant.mockResolvedValue({ data: { role: "speaker", restriction: null } });
    const jwt = await claims(await issueToken(tokenRequest()));
    expect(jwt.video).toMatchObject({ canPublish: true, canPublishSources: ["microphone"], canPublishData: false });
  });

  it("authorizes only presentation at join and requires a separate camera allowance", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("FECONECTA_WAR_ROOM_VIDEO", "1");
    mocks.auth.mockResolvedValueOnce({ id: organizerId });
    expect((await claims(await issueToken(tokenRequest()))).video.canPublishSources).toEqual(["microphone", "screen_share"]);
    mocks.participant.mockResolvedValue({ data: { role: "speaker", restriction: null } });
    expect((await claims(await issueToken(tokenRequest()))).video.canPublishSources).toEqual(["microphone"]);
  });

  it("keeps production audio-only when secure media transport is missing", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("FECONECTA_WAR_ROOM_VIDEO", "1");
    mocks.auth.mockResolvedValue({ id: organizerId });
    expect((await claims(await issueToken(tokenRequest()))).video.canPublishSources).toEqual(["microphone"]);
  });

  it("allows production projection for the organizer while keeping the camera gated", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("FECONECTA_WAR_ROOM_VIDEO", "0");
    vi.stubEnv("NEXT_PUBLIC_LIVEKIT_URL", "wss://media.example.test");
    mocks.auth.mockResolvedValueOnce({ id: organizerId });
    const response = await issueToken(tokenRequest());
    await expect(response.clone().json()).resolves.toMatchObject({ projectionEnabled: true, videoEnabled: false });
    expect((await claims(response)).video.canPublishSources).toEqual(["microphone", "screen_share"]);
    mocks.participant.mockResolvedValue({ data: { role: "speaker", restriction: null } });
    expect((await claims(await issueToken(tokenRequest()))).video.canPublishSources).toEqual(["microphone"]);
  });

  it("refuses a token for a banned participant", async () => {
    mocks.participant.mockResolvedValue({ data: { role: "listener", restriction: "banned" } });
    expect((await issueToken(tokenRequest())).status).toBe(403);
  });

  it("allows speech-blocked members to listen without publishing", async () => {
    mocks.participant.mockResolvedValue({ data: { role: "listener", restriction: "blocked" } });
    expect((await claims(await issueToken(tokenRequest()))).video).toMatchObject({ canSubscribe: true, canPublish: false });
  });

  it("waits for the scheduled start before granting a token to the organizer", async () => {
    mocks.auth.mockResolvedValue({ id: organizerId });
    const scheduledAt = new Date(Date.now() + 600_000).toISOString();
    mocks.room.mockResolvedValue({ data: {
      creator_id: organizerId, status: "active", created_at: new Date().toISOString(),
      scheduled_at: scheduledAt, duration_minutes: 15,
    } });
    const response = await issueToken(tokenRequest());
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ scheduledAt });
  });

  it("counts the duration from the scheduled start rather than the creation date", async () => {
    mocks.room.mockResolvedValue({ data: {
      creator_id: organizerId, status: "active", created_at: new Date(Date.now() - 86_400_000).toISOString(),
      scheduled_at: new Date(Date.now() - 60_000).toISOString(), duration_minutes: 15,
    } });
    expect(await claims(await issueToken(tokenRequest()))).toMatchObject({ sub: listenerId });

    mocks.room.mockResolvedValue({ data: {
      creator_id: organizerId, status: "active", created_at: new Date(Date.now() - 86_400_000).toISOString(),
      scheduled_at: new Date(Date.now() - 900_000).toISOString(), duration_minutes: 15,
    } });
    expect((await issueToken(tokenRequest())).status).toBe(404);
  });

  it("does not contact LiveKit when the caller cannot moderate the room", async () => {
    mocks.rpc.mockResolvedValue({ error: { code: "42501" } });
    expect((await moderate(moderationRequest("approve"))).status).toBe(403);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("synchronizes approval and revocation with the current LiveKit participant", async () => {
    mocks.auth.mockResolvedValue({ id: organizerId });
    mocks.participant.mockResolvedValue({ data: { role: "speaker", restriction: null } });
    expect((await moderate(moderationRequest("approve"))).status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("moderate_war_room", expect.objectContaining({
      p_organizer: organizerId, p_action: "approve", p_request_id: requestId,
    }));
    expect(mocks.update).toHaveBeenLastCalledWith(`war-room-${roomId}`, listenerId, expect.objectContaining({
      permission: expect.objectContaining({ canPublish: true, canPublishData: false }),
    }));

    mocks.participant.mockResolvedValue({ data: { role: "listener", restriction: null } });
    expect((await moderate(moderationRequest("revoke"))).status).toBe(200);
    expect(mocks.update).toHaveBeenLastCalledWith(`war-room-${roomId}`, listenerId, expect.objectContaining({
      permission: expect.objectContaining({ canPublish: false }),
    }));
  });

  it("blocks publishing without disconnecting the participant", async () => {
    mocks.auth.mockResolvedValue({ id: organizerId });
    mocks.participant.mockResolvedValue({ data: { role: "listener", restriction: "blocked" } });
    expect((await moderate(moderationRequest("block"))).status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith(`war-room-${roomId}`, listenerId, { permission: expect.objectContaining({ canSubscribe: true, canPublish: false }) });
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("disconnects a banned participant and revokes the token", async () => {
    mocks.auth.mockResolvedValue({ id: organizerId });
    mocks.participant.mockResolvedValue({ data: { role: "listener", restriction: "banned" } });
    expect((await moderate(moderationRequest("ban"))).status).toBe(200);
    expect(mocks.remove).toHaveBeenCalledWith(`war-room-${roomId}`, listenerId, {
      revokeTokenTs: expect.any(BigInt),
    });
  });
});
