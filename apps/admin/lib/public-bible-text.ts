import { cache } from "react";
import type { PublicBibleBook } from "@/lib/public-bible";

type BibleText = Record<string, Record<string, string>>[];

// A edição Textus Receptus 2018.2.0 foi convertida em livros com chaves numéricas de capítulo e versículo.
const loadText = cache(async () =>
  (await import("@/data/biblia-livre-2018.json")).default as unknown as BibleText
);

export async function readBibleChapter(book: PublicBibleBook, chapter: number) {
  const books = await loadText();
  const verses = books[book.id - 1]?.[chapter];
  return Object.entries(verses ?? {}).map(([number, text]) => ({ number: Number(number), text }));
}
