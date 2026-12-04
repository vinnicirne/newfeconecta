import sharp from "sharp";
import { supabase } from "@/lib/supabase";
import { readPublicRoom } from "@/lib/public-room";
import { roomShareImageSize } from "@/lib/room-share";
import { postShareStorageImages } from "@/lib/post-share";
import { renderPostShareCard } from "@/lib/post-share-card";
import { downloadShareImage, maxShareImagePixels } from "@/lib/share-image-download";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function imageResponse(image: Buffer) {
  return new Response(new Uint8Array(image), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" },
  });
}

async function renderImage(url: URL | undefined, fit: "cover" | "contain") {
  if (!url) return null;
  try {
    const bytes = await downloadShareImage(url);
    if (!bytes) return null;
    return await sharp(bytes, { limitInputPixels: maxShareImagePixels })
      .rotate()
      .resize({ ...roomShareImageSize, fit, background: "#062d28" })
      .flatten({ background: "#062d28" })
      .jpeg({ quality: 86 })
      .toBuffer();
  } catch {
    return null;
  }
}

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const room = await readPublicRoom(params.id);
  if (!room) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });

  const storage = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const storageOrigin = storage && URL.canParse(storage) ? new URL(storage).origin : "";

  if (room.coverPath && storageOrigin) {
    // Use the anonymous client so the Storage policy also checks room visibility.
    const { data } = await supabase.storage.from("room-covers").createSignedUrl(room.coverPath, 30);
    if (data?.signedUrl && URL.canParse(data.signedUrl)) {
      const cover = new URL(data.signedUrl);
      if (cover.origin === storageOrigin) {
        const image = await renderImage(cover, "cover");
        if (image) return imageResponse(image);
      }
    }
  }

  const [avatar] = postShareStorageImages({ image_url: room.profile?.avatar_url }, storageOrigin);
  const photo = await renderImage(avatar, "contain");
  return imageResponse(photo ?? await renderPostShareCard(room.name, "Sala de Guerra"));
}
