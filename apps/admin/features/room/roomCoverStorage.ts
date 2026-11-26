import { compressImage } from "@/lib/image-compression";
import { supabase } from "@/lib/supabase";

const extensions = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

export const roomCoverAccept = Array.from(extensions.keys()).join(",");
const maxUploadSize = 5 * 1024 * 1024;

export function validateRoomCover(file: File) {
  if (!extensions.has(file.type)) return "Escolha uma imagem JPG, PNG ou WebP.";
  if (!file.size || file.size > 20 * 1024 * 1024) return "Escolha uma imagem de até 20 MB.";
  return null;
}

export async function uploadRoomCover(file: File, userId: string) {
  const validationError = validateRoomCover(file);
  if (validationError) throw new Error(validationError);

  const image = await compressImage(file, 1600, 900);
  const extension = extensions.get(image.type);
  if (!extension || image.size > maxUploadSize) {
    throw new Error("A capa precisa ter até 5 MB após a compressão.");
  }

  const path = `${userId}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from("room-covers").upload(path, image, {
    contentType: image.type,
    upsert: false,
  });
  if (error) throw new Error("Não foi possível enviar a imagem da capa. Tente novamente.");
  return path;
}

export async function removeRoomCover(path: string) {
  return supabase.storage.from("room-covers").remove([path]);
}

export async function signRoomCover(path: string) {
  const { data, error } = await supabase.storage.from("room-covers").createSignedUrl(path, 900);
  if (error) throw error;
  return data.signedUrl;
}
