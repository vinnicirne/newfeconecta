import useSWRImmutable from 'swr/immutable';
import { BIBLE_BOOKS } from '@/lib/bible-data';
import { projectionBibleUrl, type BibleProjectionVersion } from '@/lib/bible-projection';
import type { parseBibleReference } from '@/lib/public-bible';

type TranslationBook = { abbrev: string; chapters: string[][] };

export function adjacentVerse(translation: TranslationBook[] | undefined, reference: ReturnType<typeof parseBibleReference>, direction: -1 | 1) {
  if (!translation || !reference) return null;
  const firstBook = BIBLE_BOOKS.findIndex(book => book.id === reference.book.id);

  for (let bookIndex = firstBook; bookIndex >= 0 && bookIndex < BIBLE_BOOKS.length; bookIndex += direction) {
    const book = BIBLE_BOOKS[bookIndex];
    const chapters = translation.find(entry => entry.abbrev === book.abbrev)?.chapters;
    if (!chapters) continue;
    const firstChapter = bookIndex === firstBook ? reference.chapter - 1 : direction > 0 ? 0 : chapters.length - 1;

    for (let chapterIndex = firstChapter; chapterIndex >= 0 && chapterIndex < chapters.length; chapterIndex += direction) {
      const verses = chapters[chapterIndex];
      if (!verses?.length) continue;
      const sameChapter = bookIndex === firstBook && chapterIndex === firstChapter;
      const index = sameChapter
        ? (reference.firstVerse === null ? (direction > 0 ? -1 : 0) : reference.firstVerse - 1) + direction
        : direction > 0 ? 0 : verses.length - 1;
      const text = verses[index];
      if (text) {
        const chapter = chapterIndex + 1;
        return { book, chapter, passage: { reference: `${book.name} ${chapter}:${index + 1}`, text } };
      }
    }
  }
  return null;
}

export async function loadProjectionBible(url: string): Promise<TranslationBook[]> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Não foi possível carregar a Bíblia.');
  return response.json();
}

export function useProjectionBible(version: BibleProjectionVersion, enabled = true) {
  return useSWRImmutable<TranslationBook[]>(
    enabled ? projectionBibleUrl(version) : null,
    loadProjectionBible,
    { shouldRetryOnError: false }
  );
}
