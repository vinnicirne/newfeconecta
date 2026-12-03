"use client";

import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import useSWRImmutable from 'swr/immutable';
import { BIBLE_BOOKS, type BibleBook } from '@/lib/bible-data';
import { parseBibleReference } from '@/lib/public-bible';
import type { BibleProjection } from '@/lib/bible-projection';
import { X, Book, Loader2, ChevronLeft, ChevronRight } from 'lucide-react';

type TranslationBook = { abbrev: string; chapters: string[][] };

function adjacentVerse(translation: TranslationBook[] | undefined, reference: ReturnType<typeof parseBibleReference>, direction: -1 | 1) {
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

type BibleVersePickerProps = {
  onClose: () => void;
} & (
  | { onInsert: (text: string) => void; onProject?: never; projecting?: never; passage?: never }
  | { onInsert?: never; onProject: (passage: BibleProjection) => void; projecting: boolean; passage: BibleProjection | null }
);

export function BibleVersePicker({ onInsert, onProject, onClose, projecting, passage }: BibleVersePickerProps) {
  const projectedReference = passage ? parseBibleReference(passage.reference) : null;
  const [selectedBook, setSelectedBook] = useState<BibleBook | null>(projectedReference?.book ?? null);
  const [selectedChapter, setSelectedChapter] = useState<number | null>(projectedReference?.chapter ?? null);
  const { data: bibleData, isLoading, error, mutate } = useSWRImmutable<TranslationBook[]>(
    '/bible/nvi.json',
    async (url: string) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error('Não foi possível carregar a Bíblia.');
      return response.json();
    },
    { shouldRetryOnError: false }
  );
  const chapter = selectedBook && selectedChapter
    ? bibleData?.find(book => book.abbrev === selectedBook.abbrev)?.chapters[selectedChapter - 1]
    : undefined;
  const chapterReference = selectedBook && selectedChapter ? `${selectedBook.name} ${selectedChapter}` : '';
  const previousVerse = adjacentVerse(bibleData, projectedReference, -1);
  const nextVerse = adjacentVerse(bibleData, projectedReference, 1);

  function projectAdjacent(verse: ReturnType<typeof adjacentVerse>) {
    if (!verse || !onProject) return;
    setSelectedBook(verse.book);
    setSelectedChapter(verse.chapter);
    onProject(verse.passage);
  }

  function selectVerse(text: string, number: number) {
    const reference = `${chapterReference}:${number}`;
    if (onProject) {
      onProject({ reference, text });
      return;
    }
    onInsert(`"${text}" - ${reference}`);
    onClose();
  }

  return (
    <Dialog.Root open onOpenChange={open => { if (!open && !projecting) onClose(); }}>
      <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[350] bg-black/70" />
      <Dialog.Content className="fixed left-1/2 top-1/2 z-[351] flex max-h-[85dvh] w-[calc(100%_-_1.5rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-border bg-card p-5 text-foreground shadow-2xl">
        <Dialog.Close type="button" aria-label="Fechar Bíblia" disabled={projecting} className="absolute right-3 top-3 p-2 text-muted-foreground hover:bg-muted rounded-full disabled:opacity-50">
          <X className="w-5 h-5" />
        </Dialog.Close>
        
        <div className="flex items-center gap-3 mb-6 border-b border-border pb-4">
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-500 flex items-center justify-center">
            <Book className="w-5 h-5" />
          </div>
          <div>
            <Dialog.Title className="text-xl font-bold text-foreground">{onProject ? 'Projetar Bíblia (NVI)' : 'Escrituras (NVI)'}</Dialog.Title>
            <Dialog.Description className="text-sm text-muted-foreground">
              {selectedChapter ? chapterReference : selectedBook ? `${selectedBook.name} · Escolha o capítulo` : 'Escolha um livro'}
            </Dialog.Description>
          </div>
        </div>

        {onProject && (
          <div className="mb-3 shrink-0 space-y-2 text-sm">
            {passage && (
              <div className="flex flex-wrap items-center gap-2">
                <p role="status" className="w-full font-medium">Em projeção: {passage.reference}</p>
                <button type="button" disabled={!previousVerse || projecting} onClick={() => projectAdjacent(previousVerse)} className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-border px-2 font-medium hover:bg-muted disabled:opacity-50">
                  <ChevronLeft size={16} aria-hidden="true" /> Versículo anterior
                </button>
                <button type="button" disabled={!nextVerse || projecting} onClick={() => projectAdjacent(nextVerse)} className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-border px-2 font-medium hover:bg-muted disabled:opacity-50">
                  Próximo versículo <ChevronRight size={16} aria-hidden="true" />
                </button>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={projecting} onClick={() => { setSelectedBook(null); setSelectedChapter(null); }} className="min-h-10 rounded-lg px-2 font-medium underline underline-offset-4 disabled:opacity-50">Escolher livro</button>
              <button type="button" disabled={!selectedBook || projecting} onClick={() => setSelectedChapter(null)} className="min-h-10 rounded-lg px-2 font-medium underline underline-offset-4 disabled:opacity-50">Escolher capítulo</button>
            </div>
          </div>
        )}

        {isLoading ? (
          <div role="status" className="flex-1 flex flex-col items-center justify-center py-12">
            <Loader2 className="w-8 h-8 text-amber-500 animate-spin mb-4" />
            <p className="text-muted-foreground text-sm font-medium">Carregando a Bíblia…</p>
          </div>
        ) : error ? (
          <div className="space-y-3 py-6 text-sm">
            <p role="alert">Não foi possível carregar a Bíblia.</p>
            <button type="button" onClick={() => void mutate()} className="font-semibold underline">Tentar novamente</button>
          </div>
        ) : (
          <div key={`${selectedBook?.id ?? "books"}:${selectedChapter ?? "chapters"}`} className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-2 custom-scrollbar">
            {!selectedBook && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BIBLE_BOOKS.map(book => (
                  <button
                    key={book.id}
                    type="button"
                    onClick={() => setSelectedBook(book)}
                    className="p-3 text-sm font-medium bg-muted/50 hover:bg-amber-500/10 hover:text-amber-500 rounded-xl transition-colors text-left truncate border border-transparent hover:border-amber-500/30"
                  >
                    {book.name}
                  </button>
                ))}
              </div>
            )}

            {selectedBook && !selectedChapter && (
              <div className="grid grid-cols-5 sm:grid-cols-6 gap-2">
                {Array.from({ length: selectedBook.chapters }).map((_, idx) => (
                  <button
                    key={idx}
                      type="button"
                      aria-label={`Capítulo ${idx + 1}`}
                      onClick={() => setSelectedChapter(idx + 1)}
                    className="aspect-square flex items-center justify-center font-bold bg-muted/50 hover:bg-amber-500/10 hover:text-amber-500 rounded-xl transition-colors border border-transparent hover:border-amber-500/30"
                  >
                    {idx + 1}
                  </button>
                ))}
              </div>
            )}

            {selectedChapter && (
              <div className="space-y-2">
                {!chapter?.length && <p role="status" className="text-sm text-muted-foreground">Capítulo indisponível nesta tradução.</p>}
                {chapter?.map((text, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={projecting}
                      onClick={() => selectVerse(text, idx + 1)}
                      aria-current={passage?.reference === `${chapterReference}:${idx + 1}` ? "true" : undefined}
                      className="w-full text-left p-4 rounded-2xl bg-muted/30 hover:bg-amber-500/5 hover:border-amber-500/30 border border-transparent aria-[current=true]:border-emerald-500 aria-[current=true]:bg-emerald-500/10 transition-colors group"
                    >
                      <div className="flex gap-3">
                        <span className="font-bold text-amber-500 shrink-0 text-sm">{idx + 1}</span>
                        <span className="text-foreground/90 group-hover:text-foreground text-sm leading-relaxed">{text}</span>
                      </div>
                    </button>
                ))}
              </div>
            )}
          </div>
        )}

        {selectedBook && (
          <div className="mt-4 flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            {!onProject && <button
              type="button"
              disabled={projecting}
              onClick={() => selectedChapter ? setSelectedChapter(null) : setSelectedBook(null)}
              className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              ← Voltar
            </button>}
            {onProject && !!chapter?.length && (
              <button
                type="button"
                disabled={projecting}
                onClick={() => onProject({
                  reference: chapterReference,
                  text: chapter.map((text, index) => `${index + 1} ${text}`).join('\n'),
                })}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {projecting ? 'Projetando…' : 'Projetar capítulo inteiro'}
              </button>
            )}
          </div>
        )}
      </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
