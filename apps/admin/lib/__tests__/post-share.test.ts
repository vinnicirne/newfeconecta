import { describe, expect, it } from "vitest";
import { postShareDescription, postShareImageKind, postShareStorageImages, postShareStorageVideo, postShareText, postShareUrl } from "@/lib/post-share";
import { SITE_URL } from "@/lib/seo";

const origin = "https://storage.example";
const base = `${origin}/storage/v1/object/public/posts`;

describe("public post sharing", () => {
  it("uses a canonical post link and finds images in both versions of the gallery", () => {
    expect(postShareUrl("public-id")).toBe(`${SITE_URL}/post/public-id`);
    const urls = postShareStorageImages({
      metadata: { media_urls: [`${base}/clip.mp4`, `${base}/primeira.webp`] },
      media_urls: JSON.stringify([`${base}/segunda.png`, `${base}/primeira.webp?size=large`]),
    }, origin);
    expect(urls.map(url => url.href)).toEqual([`${base}/primeira.webp`, `${base}/segunda.png`]);
  });

  it("uses a cover for video posts and ignores private storage or external requests", () => {
    const urls = postShareStorageImages({
      post_type: "video",
      media_url: `${base}/clip.mp4`,
      thumbnail_url: `${base}/capa.webp`,
      media_urls: [
        `${origin}/storage/v1/object/sign/posts/private.png?token=abc`,
        "https://outside.example/image.jpg",
      ],
    }, origin);
    expect(urls.map(url => url.href)).toEqual([`${base}/capa.webp`]);
  });

  it("finds the original public video when no thumbnail was saved", () => {
    expect(postShareStorageVideo({ post_type: "video", media_url: `${base}/videos/clip.mp4?download=1`, thumbnail_url: null }, origin)?.href)
      .toBe(`${base}/videos/clip.mp4`);
    expect(postShareStorageVideo({ media_url: `${base}/foto.jpg`, video_url: `${base}/clip.webm` }, origin)?.href)
      .toBe(`${base}/clip.webm`);
  });

  it.each([
    "https://outside.example/clip.mp4",
    `${origin}/storage/v1/object/sign/posts/private.mp4`,
    `${origin}/storage/v1/object/public/chat_media/clip.mp4`,
    `${base}/playlist.m3u8`,
  ])("rejects unsupported sources for frame extraction (%s)", (media_url) => {
    expect(postShareStorageVideo({ post_type: "video", media_url }, origin)).toBeNull();
  });

  it("keeps audio-only WebM out of video frame extraction", () => {
    expect(postShareStorageVideo({ post_type: "audio", media_url: `${base}/audio/clip.webm` }, origin)).toBeNull();
  });

  it("keeps poster excerpts readable and within the limit", () => {
    expect(postShareDescription("<p>O SENHOR</p> <p>é meu pastor</p>")).toBe("O SENHOR é meu pastor");
    expect(postShareDescription("Fé 🙏 e esperança", 5)).toBe("Fé 🙏…");
  });

  it("selects the uploaded photo for the attachment even with a separate thumbnail or legacy media type", () => {
    const post = { post_type: "image", media_type: "text", media_url: `${base}/foto.webp`, thumbnail_url: `${base}/capa.jpg` };
    expect(postShareImageKind(post, origin)).toBe("photo");
    expect(postShareStorageImages(post, origin, "photo").map(url => url.href)).toEqual([`${base}/foto.webp`]);
  });

  it("shares a text card and preserves the message paragraphs", () => {
    const content = "Bom dia, FéConecta!\n\nO SENHOR é meu pastor.";
    expect(postShareImageKind({ post_type: "text", media_url: "null", content }, origin)).toBe("text");
    expect(postShareText(content)).toBe(content);
    expect(postShareImageKind({ post_type: "video", thumbnail_url: `${base}/capa.jpg`, content }, origin)).toBeNull();
  });
});
