import { SITE_URL } from "./seo";

export function appendEmailOpenPixel(html: string, logId: string): string {
  const url = new URL("/api/emails/track", SITE_URL);
  url.searchParams.set("id", logId);
  const pixel = `<img src="${url.href}" alt="" width="1" height="1" />`;
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, () => pixel + "</body>") : html + pixel;
}
