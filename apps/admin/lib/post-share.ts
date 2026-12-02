import { SITE_URL } from "@/lib/seo";
import { getPostCarouselUrls } from "@/modules/post-carousel/domain/carousel-media.service";

export function postShareUrl(id: string) {
  return `${SITE_URL}/post/${encodeURIComponent(id)}`;
}

export const postShareImageSize = { width: 1200, height: 630 };

export function postShareText(content: unknown) {
  if (typeof content !== "string") return "";
  return content.replace(/<(?:br\s*\/?|\/(?:p|div|li))>/gi, "\n").replace(/<[^>]*>/g, " ").trim();
}

export function postShareDescription(content: unknown, limit = 150) {
  const plain = postShareText(content).replace(/\s+/g, " ");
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

export function postShareImageKind(post: PostShareMedia & { content?: unknown }, storageOrigin: string) {
  if ([post.post_type, post.media_type].some(type => type === "audio" || type === "video")) return null;
  if (postShareStorageImages(post, storageOrigin, "photo").length) return "photo";
  const hasMedia = [post.media_url, post.image_url, post.thumbnail_url, post.highlight_cover_url]
    .some(value => typeof value === "string" && value.trim() && value !== "null")
    || getPostCarouselUrls(post).length > 0;
  return !hasMedia && postShareDescription(post.content) ? "text" : null;
}

export function postShareStorageImages(
  post: PostShareMedia,
  storageOrigin: string,
  mode: "preview" | "photo" = "preview",
): URL[] {
  const audioOrVideo = [post.post_type, post.media_type].some(type => type === "audio" || type === "video");
  const gallery = [...getPostCarouselUrls(post), ...getPostCarouselUrls({ media_urls: post.media_urls })];
  const originals = [
    post.image_url,
    ...gallery,
    ...(!audioOrVideo ? [post.media_url] : []),
  ];
  const candidates = mode === "photo" ? originals : [post.thumbnail_url, post.highlight_cover_url, ...originals];

  const results = new Map<string, URL>();
  for (const candidate of candidates) {
    if (typeof candidate !== "string") continue;
    let url: URL;
    try {
      url = new URL(candidate);
    } catch {
      continue;
    }
    if (url.origin !== storageOrigin || url.protocol !== "https:" || url.username || url.password
      || !url.pathname.startsWith("/storage/v1/object/public/") || nonImagePath.test(url.pathname)) continue;
    if (!imagePath.test(url.pathname) && candidate !== post.thumbnail_url
      && candidate !== post.highlight_cover_url && candidate !== post.image_url
      && ![post.post_type, post.media_type].includes("image")) continue;
    url.search = "";
    url.hash = "";
    results.set(url.href, url);
  }
  return Array.from(results.values());
}
