import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/room/[id]/preview.jpg/route";
import { roomSharePreviewPath } from "@/lib/room-share";

const { readPublicRoom, createSignedUrl, downloadShareImage } = vi.hoisted(() => ({
  readPublicRoom: vi.fn(),
  createSignedUrl: vi.fn(),
  downloadShareImage: vi.fn(),
}));

vi.mock("@/lib/public-room", () => ({ readPublicRoom }));
vi.mock("@/lib/supabase", () => ({
  supabase: { storage: { from: () => ({ createSignedUrl }) } },
}));
vi.mock("@/lib/share-image-download", () => ({
  downloadShareImage,
  maxShareImagePixels: 24_000_000,
}));

const id = "a1000000-0000-4000-8000-000000000001";
const storage = "https://storage.example.test";
const coverPath = `${id}/${id}.jpg`;
const avatarUrl = `${storage}/storage/v1/object/public/avatars/profile.png`;
const signedCover = `${storage}/storage/v1/object/sign/room-covers/${coverPath}?token=example`;
const requestPreview = () => GET(new Request(`https://example.test${roomSharePreviewPath(id)}`), { params: { id } });

describe("war room share", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", storage);
  });

  afterEach(() => vi.unstubAllEnvs());

  it("uses the official domain regardless of deployment settings", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://newfeconecta.vercel.app");
    vi.resetModules();
    const { roomShareUrl } = await import("@/lib/room-share");
    expect(roomShareUrl(id)).toBe(`https://www.feconecta.com.br/room/${id}`);
  });

  it("uses the cover in preference to the host's avatar", async () => {
    readPublicRoom.mockResolvedValue({ name: "Oração", coverPath, profile: { avatar_url: avatarUrl } });
    createSignedUrl.mockResolvedValue({ data: { signedUrl: signedCover } });
    downloadShareImage.mockResolvedValue(await sampleImage());

    const response = await requestPreview();

    expect(createSignedUrl).toHaveBeenCalledWith(coverPath, 30);
    expect(downloadShareImage.mock.calls.map(([url]) => url.href)).toEqual([signedCover]);
    await expectJpeg(response);
  });

  it("falls back to the host's avatar when the cover cannot be downloaded", async () => {
    readPublicRoom.mockResolvedValue({ name: "Oração", coverPath, profile: { avatar_url: avatarUrl } });
    createSignedUrl.mockResolvedValue({ data: { signedUrl: signedCover } });
    downloadShareImage.mockResolvedValueOnce(null).mockResolvedValueOnce(await sampleImage());

    const response = await requestPreview();

    expect(downloadShareImage.mock.calls.map(([url]) => url.href)).toEqual([signedCover, avatarUrl]);
    await expectJpeg(response);
  });

  it("does not fetch an avatar from an arbitrary host", async () => {
    readPublicRoom.mockResolvedValue({
      name: "Oração", coverPath: null, profile: { avatar_url: "https://external.example.test/profile.jpg" },
    });

    await expectJpeg(await requestPreview());
    expect(downloadShareImage).not.toHaveBeenCalled();
  });

  it("does not expose images for rooms unavailable to anonymous viewers", async () => {
    readPublicRoom.mockResolvedValue(null);

    const response = await requestPreview();

    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(createSignedUrl).not.toHaveBeenCalled();
    expect(downloadShareImage).not.toHaveBeenCalled();
  });
});

function sampleImage() {
  return sharp({ create: { width: 48, height: 48, channels: 3, background: "#264653" } }).png().toBuffer();
}

async function expectJpeg(response: Response) {
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("image/jpeg");
  const metadata = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
  expect(metadata).toMatchObject({ format: "jpeg", width: 1200, height: 630 });
}
