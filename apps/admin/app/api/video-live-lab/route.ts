import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { AccessToken, RoomServiceClient, TrackSource } from "livekit-server-sdk";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { videoLiveLabEnabled, VIDEO_LIVE_LAB_SOCKET } from "@/lib/video-live-lab";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), title: z.string().trim().min(1).max(100) }),
  z.object({ action: z.literal("watch"), id: z.string().uuid() }),
  z.object({ action: z.literal("end"), id: z.string().uuid() }),
]);

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const host = request.headers.get("host");
  if (!videoLiveLabEnabled(host) || request.headers.get("origin") !== `http://${host}`) {
    return reply({ error: "Laboratório indisponível." }, 404);
  }

  const input = actionSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return reply({ error: "Dados da live inválidos." }, 400);

  const apiKey = process.env.VIDEO_LAB_LIVEKIT_KEY;
  const apiSecret = process.env.VIDEO_LAB_LIVEKIT_SECRET;
  if (!apiKey || !apiSecret) return reply({ error: "Configure o LiveKit local." }, 503);

  const action = input.data;
  const id = action.action === "create" ? randomUUID() : action.id;
  const roomName = `video-lab-${id}`;
  const cookieName = `video-lab-host-${id}`;
  const cookieOptions = { httpOnly: true, sameSite: "strict", path: "/api/video-live-lab" } as const;
  const ownerProof = createHmac("sha256", apiSecret).update(roomName).digest("hex");
  const liveKit = new RoomServiceClient("http://127.0.0.1:7880", apiKey, apiSecret, { requestTimeout: 5 });

  try {
    if (action.action === "end") {
      const cookie = request.cookies.get(cookieName)?.value ?? "";
      if (cookie.length !== ownerProof.length || !/^[0-9a-f]+$/.test(cookie)
        || !timingSafeEqual(Buffer.from(cookie), Buffer.from(ownerProof))) {
        return reply({ error: "Apenas o anfitrião pode encerrar a live." }, 403);
      }
      const [room] = await liveKit.listRooms([roomName]);
      if (room) await liveKit.deleteRoom(roomName);
      const response = reply({ ended: true });
      response.cookies.set(cookieName, "", { ...cookieOptions, maxAge: 0 });
      return response;
    }

    const isHost = action.action === "create";
    const token = new AccessToken(apiKey, apiSecret, { identity: isHost ? "host" : randomUUID(), ttl: "1m" });
    token.addGrant({
      room: roomName,
      roomJoin: true,
      canPublish: isHost,
      canPublishSources: isHost ? [TrackSource.CAMERA, TrackSource.MICROPHONE] : [],
      canPublishData: false,
      canSubscribe: !isHost,
    });
    const jwt = await token.toJwt();
    const room = isHost
      ? await liveKit.createRoom({ name: roomName, metadata: action.title, emptyTimeout: 120, maxParticipants: 25 })
      : (await liveKit.listRooms([roomName]))[0];
    if (!room) return reply({ error: "Esta live não está disponível." }, 404);

    const response = reply({ id, title: room.metadata, url: VIDEO_LIVE_LAB_SOCKET, token: jwt });
    if (isHost) response.cookies.set(cookieName, ownerProof, cookieOptions);
    return response;
  } catch (error) {
    console.error("Falha no LiveKit do laboratório:", error);
    return reply({ error: "Não foi possível acessar o servidor de vídeo local." }, 503);
  }
}
