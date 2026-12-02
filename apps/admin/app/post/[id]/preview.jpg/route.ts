import sharp from "sharp";
import { readPostAuthor, readPublicPost } from "@/lib/public-post";
import { renderPostShareCard } from "@/lib/post-share-card";
import { postShareImageSize, postShareStorageImages } from "@/lib/post-share";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const maxImageBytes = 8 * 1024 * 1024;
const maxPixels = 24_000_000;

async function downloadImage(url: URL) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(3000), redirect: "error", cache: "no-store",
  });
  if (!response.ok || !response.body || !/^image\/(?:jpeg|png|webp|avif|gif|bmp|tiff)(?:;|$)/i.test(response.headers.get("content-type") || "")
    || Number(response.headers.get("content-length")) > maxImageBytes) {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body.getReader();
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.byteLength;
      if (size > maxImageBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

function asShareJpeg(bytes: Buffer) {
  return sharp(bytes, { limitInputPixels: maxPixels })
    .rotate()
    .resize(postShareImageSize.width, postShareImageSize.height, {
      fit: "contain", background: "#062d28",
    })
    .flatten({ background: "#062d28" })
    .jpeg({ quality: 82 })
    .toBuffer();
}

function imageResponse(image: Buffer) {
  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(image.byteLength),
      "Cache-Control": "public, max-age=300, s-maxage=300",
    },
  });
}

export async function GET(_: Request, { params }: { params: { id: string } }) {
  const post = await readPublicPost(params.id);
  if (!post) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });

  const storage = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (storage && URL.canParse(storage)) {
    const candidates = postShareStorageImages(post, new URL(storage).origin);
    for (const candidate of candidates.slice(0, 2)) {
      try {
        const bytes = await downloadImage(candidate);
        if (bytes) return imageResponse(await asShareJpeg(bytes));
      } catch {
        // An unreadable upload still gets a text cover.
      }
    }
  }

  const author = await readPostAuthor(post.author_id || post.user_id);
  return imageResponse(await renderPostShareCard(post.content, author?.full_name || "FéConecta"));
}
