import { OFFICIAL_SITE_URL } from "@/lib/seo";

export const roomShareImageSize = { width: 1200, height: 630 };

export function roomSharePath(id: string) {
  return `/room/${encodeURIComponent(id)}`;
}

export function roomShareUrl(id: string) {
  return `${OFFICIAL_SITE_URL}${roomSharePath(id)}`;
}

export function roomSharePreviewPath(id: string) {
  return `${roomSharePath(id)}/preview.jpg`;
}
