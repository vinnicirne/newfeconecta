import sharp from "sharp";
import { downloadShareImage, maxShareImagePixels } from "@/lib/share-image-download";
import { readPostAuthor, readPublicPost } from "@/lib/public-post";
import { renderPostShareCard } from "@/lib/post-share-card";
import { postShareImageKind, postShareImageSize, postShareStorageImages, postShareStorageVideo } from "@/lib/post-share";
import { readPostShareVideoFrame } from "@/lib/post-share-video-frame";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

function asShareJpeg(bytes: Buffer, attachment: boolean) {
  const image = sharp(bytes, { limitInputPixels: maxShareImagePixels }).rotate();
  if (attachment) {
    return image.resize(2400, 2400, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" }).jpeg({ quality: 90 }).toBuffer();
  }
  return image.resize(postShareImageSize.width, postShareImageSize.height, {
    fit: "contain", background: "#062d28",
  }).flatten({ background: "#062d28" }).jpeg({ quality: 82 }).toBuffer();
}

function imageResponse(image: Buffer, filename?: string) {
  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(image.byteLength),
      "Cache-Control": "public, max-age=300, s-maxage=300",
      ...(filename ? { "Content-Disposition": `attachment; filename="${filename}"` } : {}),
    },
  });
}

export async function GET(request: Request, { params }: { params: { id: string } }) {
  const post = await readPublicPost(params.id);
  const notFound = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!post) return notFound();

  const storage = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const storageOrigin = storage && URL.canParse(storage) ? new URL(storage).origin : "";
  const attachment = new URL(request.url).searchParams.get("attachment") === "1";
  const kind = attachment ? postShareImageKind(post, storageOrigin) : null;
  const filename = attachment ? `feconecta-${params.id}.jpg` : undefined;
  if (attachment && !kind) return notFound();
  if (kind !== "text") {
    const candidates = postShareStorageImages(post, storageOrigin, attachment ? "photo" : "preview");
    for (const candidate of candidates.slice(0, 2)) {
      try {
        const bytes = await downloadShareImage(candidate);
        if (bytes) return imageResponse(await asShareJpeg(bytes, attachment), filename);
      } catch {
        // An unreadable upload still gets a text cover.
      }
    }
  }

  if (!attachment) {
    const video = postShareStorageVideo(post, storageOrigin);
    if (video) {
      try {
        const frame = await readPostShareVideoFrame(video);
        if (frame) return imageResponse(await asShareJpeg(frame, false));
      } catch {
        // Preserve the text cover when the source video cannot be decoded.
      }
    }
  }

  if (kind === "photo") return notFound();
  const author = await readPostAuthor(post.author_id || post.user_id);
  return imageResponse(await renderPostShareCard(post.content, author?.full_name || "FéConecta"), filename);
}
