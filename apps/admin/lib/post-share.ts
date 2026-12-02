import { SITE_URL } from "@/lib/seo";
import { getPostCarouselUrls } from "@/modules/post-carousel/domain/carousel-media.service";

export function postShareUrl(id: string) {
  return `${SITE_URL}/post/${encodeURIComponent(id)}`;
}

export const postShareImageSize = { width: 1200, height: 630 };

export function postShareDescription(content: unknown, limit = 150) {
  if (typeof content !== "string") return "";
  const plain = content.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  const characters = Array.from(plain);
  return characters.length > limit ? `${characters.slice(0, limit - 1).join("").trimEnd()}…` : plain;
}

type PostShareMedia = {
  thumbnail_url?: unknown;
  highlight_cover_url?: unknown;
  image_url?: unknown;
  media_url?: unknown;
  media_urls?: unknown;
  metadata?: unknown;
  post_type?: string | null;
  media_type?: string | null;
};

const imagePath = /\.(?:jpe?g|png|webp|avif|gif|bmp|tiff?)$/i;
const nonImagePath = /\.(?:mp4|webm|mov|mkv|m4v|m3u8|mp3|wav|m4a|ogg|aac|flac|opus|weba|svg|pdf)$/i;

export function postShareStorageImages(post: PostShareMedia, storageOrigin: string): URL[] {
  const audioOrVideo = [post.post_type, post.media_type].some(type => type === "audio" || type === "video");
  const gallery = [...getPostCarouselUrls(post), ...getPostCarouselUrls({ media_urls: post.media_urls })];
  const candidates = [
    post.thumbnail_url, post.highlight_cover_url, post.image_url,
    ...gallery,
    ...(!audioOrVideo ? [post.media_url] : []),
  ];

  const results = new Map<string, URL>();
  for (const candidate of candidates) {
    if (typeof candidate !== "string" || !URL.canParse(candidate)) continue;
    const url = new URL(candidate);
    if (url.origin !== storageOrigin || url.protocol !== "https:" || url.username || url.password
      || !url.pathname.startsWith("/storage/v1/object/public/") || nonImagePath.test(url.pathname)) continue;
    if (!imagePath.test(url.pathname) && candidate !== post.thumbnail_url
      && candidate !== post.highlight_cover_url && candidate !== post.image_url) continue;
    url.search = "";
    url.hash = "";
    results.set(url.href, url);
  }
  return Array.from(results.values());
}
