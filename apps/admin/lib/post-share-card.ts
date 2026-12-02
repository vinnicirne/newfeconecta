import path from "node:path";
import sharp from "sharp";
import { postShareDescription, postShareImageSize } from "@/lib/post-share";

const fontfile = path.join(process.cwd(), "assets/fonts/NotoSans-Latin-Regular.ttf");

function textLayer(text: string, color: string, size: number, maxHeight: number) {
  const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return sharp({ text: {
    text: `<span foreground="${color}">${escaped}</span>`,
    font: `Noto Sans ${size}`, fontfile, width: 1040, rgba: true, wrap: "word-char",
  } }).resize({ width: 1040, height: maxHeight, fit: "inside", withoutEnlargement: true }).png().toBuffer();
}

export async function renderPostShareCard(content: unknown, name: string) {
  const excerpt = postShareDescription(content, 205) || "Veja esta publicação no FéConecta";
  const author = postShareDescription(name, 65) || "FéConecta";
  const [label, quote, credit] = await Promise.all([
    textLayer("FéConecta", "#6ee7b7", 36, 48),
    textLayer(excerpt, "#f1fff9", excerpt.length > 140 ? 47 : 56, 326),
    textLayer(author, "#bbf7d0", 30, 38),
  ]);
  return sharp({ create: { ...postShareImageSize, channels: 3, background: "#062d28" } })
    .composite([
      { input: label, left: 80, top: 64 },
      { input: quote, left: 80, top: 158 },
      { input: credit, left: 80, top: 530 },
    ])
    .jpeg({ quality: 88 })
    .toBuffer();
}
