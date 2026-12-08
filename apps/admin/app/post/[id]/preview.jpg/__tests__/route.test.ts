import sharp from "sharp";
import { afterEach, expect, it, vi } from "vitest";
import { readPublicPost } from "@/lib/public-post";
import { readPostShareVideoFrame } from "@/lib/post-share-video-frame";
import { GET } from "../route";

vi.mock("@/lib/public-post", () => ({
  readPublicPost: vi.fn(),
  readPostAuthor: vi.fn(),
}));
vi.mock("@/lib/post-share-video-frame", () => ({ readPostShareVideoFrame: vi.fn() }));
vi.mock("@/lib/post-share-card", () => ({
  renderPostShareCard: () => { throw new Error("A prévia deve usar o vídeo"); },
}));

afterEach(() => vi.unstubAllEnvs());

it("returns a public JPEG preview for a video published without a thumbnail", async () => {
  const origin = "https://storage.example";
  const videoUrl = `${origin}/storage/v1/object/public/posts/videos/clip.mp4`;
  const id = "1c4092e8-af52-466e-990a-2aa383319d17";
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", origin);
  vi.mocked(readPublicPost).mockResolvedValue({ post_type: "video", media_url: videoUrl, thumbnail_url: null });
  const frame = await sharp({ create: { width: 320, height: 568, channels: 3, background: "red" } }).jpeg().toBuffer();
  vi.mocked(readPostShareVideoFrame).mockResolvedValue(frame);

  const response = await GET(new Request(`https://www.feconecta.com.br/post/${id}/preview.jpg?v=3`), { params: { id } });

  expect(readPostShareVideoFrame).toHaveBeenCalledWith(new URL(videoUrl));
  expect(response.status).toBe(200);
  expect(response.headers.get("Content-Type")).toBe("image/jpeg");
  const image = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
  expect(image).toMatchObject({ format: "jpeg", width: 1200, height: 630 });
});
