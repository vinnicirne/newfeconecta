import { BIBLE_BOOKS } from "@/lib/bible-data";

function normalizeBook(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/\s+/g, "-");
}

export const publicBibleBooks = BIBLE_BOOKS.map((book) => ({ ...book, slug: normalizeBook(book.name) }));
export type PublicBibleBook = (typeof publicBibleBooks)[number];

export function findBibleBook(slug: string) {
  return publicBibleBooks.find((book) => book.slug === slug);
}

export function bibleChapterPath(book: PublicBibleBook, chapter: number) {
  return `/biblia/${book.slug}/${chapter}`;
}

export function bibleVersePath(book: PublicBibleBook, chapter: number, verse: number) {
  return `${bibleChapterPath(book, chapter)}/${verse}`;
}

export function bibleChapterFromParams(livro: string, capitulo: string) {
  const book = findBibleBook(livro);
  const chapter = Number(capitulo);
  return book && /^[1-9]\d{0,2}$/.test(capitulo) && chapter <= book.chapters ? { book, chapter } : null;
}

export function parseBibleReference(value: string) {
  const match = /^(.*?)\s*(\d+)\s*(?::\s*(\d+)(?:\s*[-–]\s*(\d+))?)?$/.exec(value.trim());
  if (!match) return null;
  const name = match[1].trim().toLowerCase();
  const slug = normalizeBook(name);
  const book = publicBibleBooks.find((item) => item.name.toLowerCase() === name)
    ?? publicBibleBooks.find((item) => item.abbrev === name)
    ?? publicBibleBooks.find((item) => item.slug === slug || (item.abbrev === "sl" && slug === "salmo"));
  const chapter = Number(match[2]);
  const firstVerse = match[3] ? Number(match[3]) : null;
  const lastVerse = match[4] ? Number(match[4]) : firstVerse;
  if (!book || !Number.isInteger(chapter) || chapter < 1 || chapter > book.chapters) return null;
  if (firstVerse !== null && lastVerse !== null && (firstVerse < 1 || lastVerse < firstVerse || lastVerse > 176)) return null;
  return { book, chapter, firstVerse, lastVerse };
}
