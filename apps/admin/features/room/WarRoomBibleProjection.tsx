"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { BookOpen, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { BIBLE_PROJECTION_VERSIONS, projectionBibleUrl, splitProjectionReference, withProjectionVersion, readBibleProjection, type BibleProjection, type BibleProjectionVersion } from "@/lib/bible-projection";
import { BIBLE_BOOKS, type BibleBook } from "@/lib/bible-data";
import { parseBibleReference } from "@/lib/public-bible";
import { adjacentVerse, loadProjectionBible, useProjectionBible } from "@/hooks/useProjectionBible";

const arrowClass = "grid size-11 shrink-0 place-items-center rounded-lg text-emerald-200 hover:bg-emerald-400/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300 disabled:opacity-40";
const selectClass = "h-9 w-full min-w-0 rounded-md border border-emerald-400/30 bg-[#102018] px-1.5 text-sm text-emerald-100 [color-scheme:dark] focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300 disabled:opacity-50";

function PassageSelectors({ reference, bibleData, updating, onProject }: {
  reference: NonNullable<ReturnType<typeof parseBibleReference>>;
  bibleData: ReturnType<typeof useProjectionBible>["data"];
  updating: boolean;
  onProject: (passage: BibleProjection) => void;
}) {
  const [book, setBook] = useState<BibleBook>(reference.book);
  const [chapter, setChapter] = useState(reference.chapter);
  const chapters = bibleData?.find(entry => entry.abbrev === book.abbrev)?.chapters;
  const verses = chapters?.[chapter - 1];
  const selectedVerse = book.id === reference.book.id && chapter === reference.chapter ? reference.firstVerse : null;

  return (
    <div className="grid w-full max-w-[15rem] grid-cols-[minmax(0,1fr)_3.5rem_3.5rem] gap-1.5">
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
  const stored = splitProjectionReference(storedPassage?.reference ?? "");
  const { version } = stored;
  const storedReference = parseBibleReference(stored.citation);
  // Older projections stored the whole chapter as numbered lines.
  const firstVerse = storedReference && storedReference.firstVerse === null
    ? storedPassage?.text.split(/\r?\n(?=\d+\s)/, 1)[0].replace(/^1\s+/, "")
    : null;
  const passage = storedPassage && firstVerse
    ? { reference: `${stored.citation}:1`, text: firstVerse }
    : storedPassage;
  const { data: bibleData, error: bibleError, mutate: reloadBible } = useProjectionBible(version, canProject && Boolean(passage));
  const reference = canProject && passage ? parseBibleReference(splitProjectionReference(passage.reference).citation) : null;
  const previousVerse = adjacentVerse(bibleData, reference, -1)?.passage;
  const nextVerse = adjacentVerse(bibleData, reference, 1)?.passage;

  const [changingVersion, setChangingVersion] = useState(false);
  const busy = updating || changingVersion;

  async function changeVersion(nextVersion: BibleProjectionVersion) {
    if (!reference?.firstVerse || busy) return;
    setChangingVersion(true);
    try {
      const translation = await loadProjectionBible(projectionBibleUrl(nextVersion));
      const text = translation.find(book => book.abbrev === reference.book.abbrev)?.chapters[reference.chapter - 1]?.[reference.firstVerse - 1];
      if (!text) throw new Error("Versículo indisponível");
      await project({ reference: `${reference.book.name} ${reference.chapter}:${reference.firstVerse}`, text }, nextVersion);
    } catch {
      toast.error("Não foi possível carregar este versículo na versão escolhida.");
    } finally {
      setChangingVersion(false);
    }
  }

  async function project(nextPassage: BibleProjection | null, selectedVersion = version) {
    if (!canProject || updating) return;
    if (nextPassage && !readBibleProjection(nextPassage)) {
      toast.error("Não foi possível preparar esta passagem para projeção.");
      return;
    }

    setUpdating(true);
    try {
      const { data, error } = await supabase
        .from("rooms")
        .update({ bible_projection: nextPassage && {
          ...nextPassage,
          reference: withProjectionVersion(splitProjectionReference(nextPassage.reference).citation, selectedVersion),
        } })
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
            <span className="flex items-center gap-2"><BookOpen size={17} className="shrink-0" aria-hidden="true" /> {splitProjectionReference(passage.reference).citation} · {version}</span>
            {canProject && (
              <div className="flex shrink-0">
                <button type="button" aria-label="Versículo anterior" disabled={!previousVerse || busy} onClick={() => previousVerse && void project(previousVerse)} className={arrowClass}><ChevronLeft size={18} aria-hidden="true" /></button>
                <button type="button" aria-label="Próximo versículo" disabled={!nextVerse || busy} onClick={() => nextVerse && void project(nextVerse)} className={arrowClass}><ChevronRight size={18} aria-hidden="true" /></button>
              </div>
            )}
          </figcaption>
          {reference && (
            <nav aria-label="Navegação da projeção" className="mb-3 space-y-2">
              <label className="flex w-fit items-center gap-2 text-xs text-emerald-100">
                Versão
                <select value={version} disabled={busy} className={`${selectClass} w-[4.5rem]`} onChange={event => void changeVersion(event.target.value as BibleProjectionVersion)}>
                  {BIBLE_PROJECTION_VERSIONS.map(value => <option key={value}>{value}</option>)}
                </select>
                {changingVersion && <span role="status">Carregando…</span>}
              </label>
              <PassageSelectors key={passage.reference} reference={reference} bibleData={bibleData} updating={busy} onProject={project} />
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
              disabled={busy}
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
          onProject={next => void project(next, splitProjectionReference(next.reference).version)}
          projecting={busy}
          passage={passage}
        />
      )}
    </section>
  );
}
