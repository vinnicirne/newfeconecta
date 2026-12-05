"use client";

import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { adjacentVerse, useProjectionBible } from '@/hooks/useProjectionBible';
import { BIBLE_BOOKS, type BibleBook } from '@/lib/bible-data';
import { parseBibleReference } from '@/lib/public-bible';
import { BIBLE_PROJECTION_VERSIONS, splitProjectionReference, withProjectionVersion, type BibleProjection, type BibleProjectionVersion } from '@/lib/bible-projection';
import { X, Book, Loader2, ChevronLeft, ChevronRight, Search } from 'lucide-react';

type BibleVersePickerProps = {
  onClose: () => void;
} & (
  | { onInsert: (text: string) => void; onProject?: never; projecting?: never; passage?: never }
  | { onInsert?: never; onProject: (passage: BibleProjection) => Promise<boolean>; projecting: boolean; passage: BibleProjection | null }
);

function normalizeBookName(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

export function BibleVersePicker({ onInsert, onProject, onClose, projecting, passage }: BibleVersePickerProps) {
  const projected = passage ? splitProjectionReference(passage.reference) : null;
  const projectedReference = projected ? parseBibleReference(projected.citation) : null;
  const [version, setVersion] = useState<BibleProjectionVersion>(projected?.version ?? "NVI");
  const [selectedBook, setSelectedBook] = useState<BibleBook | null>(projectedReference?.book ?? null);
  const [selectedChapter, setSelectedChapter] = useState<number | null>(projectedReference?.chapter ?? null);
  const [bookQuery, setBookQuery] = useState('');
  const searchText = normalizeBookName(bookQuery);
  const { data: bibleData, isLoading, error, mutate } = useProjectionBible(version);
  const books = BIBLE_BOOKS.filter(book =>
    (!onProject || normalizeBookName(book.name).includes(searchText))
    && bibleData?.some(entry => entry.abbrev === book.abbrev && entry.chapters.some(verses => verses.length)),
  );
  const chapters = bibleData?.find(book => book.abbrev === selectedBook?.abbrev)?.chapters;
  const chapter = selectedChapter === null ? undefined : chapters?.[selectedChapter - 1];
  const chapterReference = selectedBook && selectedChapter ? `${selectedBook.name} ${selectedChapter}` : '';
  const previousVerse = adjacentVerse(bibleData, projectedReference, -1);
  const nextVerse = adjacentVerse(bibleData, projectedReference, 1);

  function projectAdjacent(verse: ReturnType<typeof adjacentVerse>) {
    if (!verse || !onProject) return;
    setSelectedBook(verse.book);
    setSelectedChapter(verse.chapter);
    void onProject({ ...verse.passage, reference: withProjectionVersion(verse.passage.reference, version) });
  }

  async function selectVerse(text: string, number: number) {
    const reference = `${chapterReference}:${number}`;
    if (onProject) {
      if (await onProject({ reference: withProjectionVersion(reference, version), text })) onClose();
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
            <Dialog.Title className="text-xl font-bold text-foreground">{onProject ? `Projetar Bíblia (${version})` : 'Escrituras (NVI)'}</Dialog.Title>
            <Dialog.Description className="text-sm text-muted-foreground">
              {selectedChapter ? chapterReference : selectedBook ? `${selectedBook.name} · Escolha o capítulo` : 'Escolha um livro'}
            </Dialog.Description>
          </div>
        </div>

        {onProject && (
          <div className="mb-3 shrink-0 space-y-3 text-sm">
            <label className="inline-flex min-h-11 items-center gap-2 font-semibold">
              Versão
              <select value={version} disabled={projecting} onChange={event => setVersion(event.target.value as BibleProjectionVersion)} className="min-h-11 rounded-lg border border-border bg-card px-2">
                {BIBLE_PROJECTION_VERSIONS.map(value => <option key={value}>{value}</option>)}
              </select>
            </label>
            {passage && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-2.5">
                <p role="status" className="w-full font-semibold">Em projeção: {passage.reference}</p>
                <button type="button" disabled={!previousVerse || projecting} onClick={() => projectAdjacent(previousVerse)} className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-border px-2 font-medium hover:bg-muted disabled:opacity-50">
                  <ChevronLeft size={16} aria-hidden="true" /> Versículo anterior
                </button>
                <button type="button" disabled={!nextVerse || projecting} onClick={() => projectAdjacent(nextVerse)} className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-border px-2 font-medium hover:bg-muted disabled:opacity-50">
                  Próximo versículo <ChevronRight size={16} aria-hidden="true" />
                </button>
              </div>
            )}
            {selectedBook ? (
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={projecting} onClick={() => { setSelectedBook(null); setSelectedChapter(null); setBookQuery(''); }} className="min-h-11 rounded-lg border border-border px-2.5 font-medium hover:bg-muted disabled:opacity-50">Escolher livro</button>
                {selectedChapter && <button type="button" disabled={projecting} onClick={() => setSelectedChapter(null)} className="min-h-11 rounded-lg border border-border px-2.5 font-medium hover:bg-muted disabled:opacity-50">Escolher capítulo</button>}
              </div>
            ) : (
              <label className="flex min-h-11 items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 focus-within:ring-2 focus-within:ring-emerald-500">
                <Search size={17} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="sr-only">Buscar livro</span>
                <input type="search" value={bookQuery} placeholder="Buscar livro" onChange={event => setBookQuery(event.target.value)}
                  className="min-h-11 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground" />
              </label>
            )}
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
                {books.map(book => (
                  <button
                    key={book.id}
                    type="button"
                    onClick={() => setSelectedBook(book)}
                    className={`p-3 text-sm font-medium bg-muted/50 hover:bg-amber-500/10 hover:text-amber-500 rounded-xl transition-colors text-left border border-transparent hover:border-amber-500/30 ${onProject ? 'min-h-11 break-words' : 'truncate'}`}
                  >
                    {book.name}
                  </button>
                ))}
                {books.length === 0 && <p role="status" className="col-span-full py-4 text-sm text-muted-foreground">Nenhum livro encontrado.</p>}
              </div>
            )}

            {selectedBook && !selectedChapter && !chapters?.some(verses => verses.length > 0) && (
              <p role="status" className="text-sm text-muted-foreground">Escolha outro livro ou troque a versão.</p>
            )}
            {selectedBook && !selectedChapter && (
              <div className="grid grid-cols-5 sm:grid-cols-6 gap-2">
                {chapters?.map((verses, idx) => verses.length > 0 && (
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
                {!chapter?.length && <p role="status" className="text-sm text-muted-foreground">Capítulo indisponível nesta tradução. Escolha outro capítulo ou troque a versão.</p>}
                {chapter?.map((text, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={projecting}
                      onClick={() => void selectVerse(text, idx + 1)}
                      aria-current={passage?.reference === withProjectionVersion(`${chapterReference}:${idx + 1}`, version) ? "true" : undefined}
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

        {selectedBook && !onProject && (
          <div className="mt-4 flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <button
              type="button"
              disabled={projecting}
              onClick={() => selectedChapter ? setSelectedChapter(null) : setSelectedBook(null)}
              className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              ← Voltar
            </button>
          </div>
        )}
      </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
