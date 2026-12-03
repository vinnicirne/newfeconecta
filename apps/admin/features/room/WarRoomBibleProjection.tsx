"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { BookOpen, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { readBibleProjection, type BibleProjection } from "@/lib/bible-projection";
import { BIBLE_BOOKS, type BibleBook } from "@/lib/bible-data";
import { parseBibleReference } from "@/lib/public-bible";
import { adjacentVerse, useNviProjection } from "@/hooks/useNviProjection";

const arrowClass = "grid size-11 shrink-0 place-items-center rounded-lg text-emerald-200 hover:bg-emerald-400/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300 disabled:opacity-40";
const selectClass = "min-h-11 w-full min-w-0 rounded-lg border border-emerald-400/30 bg-[#102018] px-2 text-sm text-emerald-100 [color-scheme:dark] focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300 disabled:opacity-50";

function PassageSelectors({ reference, bibleData, updating, onProject }: {
  reference: NonNullable<ReturnType<typeof parseBibleReference>>;
  bibleData: ReturnType<typeof useNviProjection>["data"];
  updating: boolean;
  onProject: (passage: BibleProjection) => void;
}) {
  const [book, setBook] = useState<BibleBook>(reference.book);
  const [chapter, setChapter] = useState(reference.chapter);
  const chapters = bibleData?.find(entry => entry.abbrev === book.abbrev)?.chapters;
  const verses = chapters?.[chapter - 1];
  const selectedVerse = book.id === reference.book.id && chapter === reference.chapter ? reference.firstVerse : null;

  return (
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2">
      <label className="min-w-0 space-y-1 text-xs text-emerald-100">
        <span>Livro</span>
        <select value={book.id} disabled={!bibleData || updating} className={selectClass} onChange={event => {
          const selected = BIBLE_BOOKS.find(item => item.id === Number(event.target.value));
          if (selected) { setBook(selected); setChapter(1); }
        }}>
          {BIBLE_BOOKS.filter(item => bibleData?.some(entry => entry.abbrev === item.abbrev)).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <label className="min-w-0 space-y-1 text-xs text-emerald-100">
        <span>Capítulo</span>
        <select value={chapter} disabled={!chapters?.length || updating} className={selectClass} onChange={event => setChapter(Number(event.target.value))}>
          {chapters?.map((_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
        </select>
      </label>
      <label className="min-w-0 space-y-1 text-xs text-emerald-100">
        <span>Versículo</span>
        <select value={selectedVerse ?? ""} disabled={!verses?.length || updating} className={selectClass} onChange={event => {
          const number = Number(event.target.value);
          const text = verses?.[number - 1];
          if (text) onProject({ reference: `${book.name} ${chapter}:${number}`, text });
        }}>
          <option value="" disabled>Escolher</option>
          {verses?.map((_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
        </select>
      </label>
    </div>
  );
}

const BibleVersePicker = dynamic(
  () => import("@/components/santuario/BibleVersePicker").then(module => module.BibleVersePicker),
  { loading: () => <p role="status" className="text-sm text-zinc-300">Abrindo a Bíblia…</p> }
);

interface WarRoomBibleProjectionProps {
  roomId: string;
  creatorId: string;
  viewerId: string;
  passage: BibleProjection | null;
  pickerOpen: boolean;
  onClosePicker: () => void;
  onProjectionChange: (passage: BibleProjection | null, revision: number) => void;
}

export function WarRoomBibleProjection({
  roomId, creatorId, viewerId, passage: storedPassage, pickerOpen, onClosePicker, onProjectionChange,
}: WarRoomBibleProjectionProps) {
  const canProject = creatorId === viewerId;
  const [updating, setUpdating] = useState(false);
  const storedReference = storedPassage ? parseBibleReference(storedPassage.reference) : null;
  // Older projections stored the whole chapter as numbered lines.
  const firstVerse = storedReference && storedReference.firstVerse === null
    ? storedPassage?.text.split(/\r?\n(?=\d+\s)/, 1)[0].replace(/^1\s+/, "")
    : null;
  const passage = storedPassage && firstVerse
    ? { reference: `${storedPassage.reference}:1`, text: firstVerse }
    : storedPassage;
  const { data: bibleData, error: bibleError, mutate: reloadBible } = useNviProjection(canProject && Boolean(passage));
  const reference = canProject && passage ? parseBibleReference(passage.reference) : null;
  const previousVerse = adjacentVerse(bibleData, reference, -1)?.passage;
  const nextVerse = adjacentVerse(bibleData, reference, 1)?.passage;

  async function project(nextPassage: BibleProjection | null) {
    if (!canProject || updating) return;
    if (nextPassage && !readBibleProjection(nextPassage)) {
      toast.error("Não foi possível preparar esta passagem para projeção.");
      return;
    }

    setUpdating(true);
    try {
      const { data, error } = await supabase
        .from("rooms")
        .update({ bible_projection: nextPassage })
        .eq("id", roomId)
        .eq("creator_id", viewerId)
        .eq("status", "active")
        .select("bible_projection, bible_projection_revision")
        .single();
      if (error) throw error;
      onProjectionChange(readBibleProjection(data.bible_projection), data.bible_projection_revision);
    } catch {
      toast.error(nextPassage ? "Não foi possível projetar a passagem. Tente novamente." : "Não foi possível encerrar a projeção. Tente novamente.");
    } finally {
      setUpdating(false);
    }
  }

  const isPickerOpen = canProject && pickerOpen;
  if (!passage && !isPickerOpen) return null;

  return (
    <section aria-label="Projeção bíblica" className={passage ? "mb-3 w-full max-w-2xl shrink-0" : "contents"}>
      <div role="status" className="sr-only">
        {passage ? `Passagem em projeção: ${passage.reference}.` : "Projeção bíblica encerrada."}
      </div>
      {passage && (
        <figure className="rounded-2xl border border-emerald-400/30 bg-[#14221a] px-4 py-3">
          <figcaption className="mb-2 flex items-center justify-between gap-1 font-semibold text-emerald-200">
            <span className="flex items-center gap-2"><BookOpen size={17} className="shrink-0" aria-hidden="true" /> {passage.reference} · NVI</span>
            {canProject && (
              <div className="flex shrink-0">
                <button type="button" aria-label="Versículo anterior" disabled={!previousVerse || updating} onClick={() => previousVerse && void project(previousVerse)} className={arrowClass}><ChevronLeft size={18} aria-hidden="true" /></button>
                <button type="button" aria-label="Próximo versículo" disabled={!nextVerse || updating} onClick={() => nextVerse && void project(nextVerse)} className={arrowClass}><ChevronRight size={18} aria-hidden="true" /></button>
              </div>
            )}
          </figcaption>
          {reference && (
            <nav aria-label="Navegação da projeção" className="mb-3 space-y-2">
              <PassageSelectors key={passage.reference} reference={reference} bibleData={bibleData} updating={updating} onProject={project} />
              {bibleError && <button type="button" onClick={() => void reloadBible()} className="text-sm text-emerald-200 underline">Recarregar versículos</button>}
            </nav>
          )}
          <blockquote
            key={passage.reference}
            tabIndex={0}
            className="max-h-[25dvh] overflow-y-auto overscroll-contain whitespace-pre-line break-words text-base leading-relaxed text-white focus-visible:rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300 sm:text-lg"
          >
            {storedReference && <sup className="mr-2 font-semibold text-emerald-200">{storedReference.firstVerse ?? 1}</sup>}{passage.text}
          </blockquote>
        </figure>
      )}
      {canProject && passage && (
        <div className="mt-2 flex justify-center">
            <button
              type="button"
              disabled={updating}
              onClick={() => void project(null)}
              className="min-h-10 rounded-lg px-3 text-sm font-semibold text-zinc-200 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300 disabled:opacity-60"
            >
              Encerrar projeção
            </button>
        </div>
      )}

      {isPickerOpen && (
        <BibleVersePicker
          onClose={onClosePicker}
          onProject={project}
          projecting={updating}
          passage={passage}
        />
      )}
    </section>
  );
}
