"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { BookOpen, ChevronLeft, ChevronRight, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { BIBLE_PROJECTION_VERSIONS, projectionBibleUrl, splitProjectionReference, withProjectionVersion, readBibleProjection, type BibleProjection, type BibleProjectionVersion } from "@/lib/bible-projection";
import { BIBLE_BOOKS, type BibleBook } from "@/lib/bible-data";
import { parseBibleReference } from "@/lib/public-bible";
import { adjacentVerse, loadProjectionBible, useProjectionBible } from "@/hooks/useProjectionBible";

const arrowClass = "flex min-h-11 min-w-0 items-center justify-center gap-1 rounded-lg border border-emerald-400/25 px-2 text-xs font-semibold text-emerald-100 hover:bg-emerald-400/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300 disabled:opacity-40";
const selectClass = "h-11 w-full min-w-0 rounded-lg border border-emerald-400/25 bg-[#102018] px-2 text-sm text-emerald-50 [color-scheme:dark] focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300 disabled:opacity-50";
const fieldClass = "block min-w-0 space-y-1 text-xs font-medium text-emerald-100/85";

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
    <div className="grid grid-cols-[minmax(0,1fr)_4rem_4rem] gap-2 sm:grid-cols-[minmax(0,1fr)_6rem_6rem]">
      <label className={fieldClass}>
        <span>Livro</span>
        <select value={book.id} disabled={!bibleData || updating} className={selectClass} onChange={event => {
          const selected = BIBLE_BOOKS.find(item => item.id === Number(event.target.value));
          if (selected) { setBook(selected); setChapter(1); }
        }}>
          {BIBLE_BOOKS.filter(item => bibleData?.some(entry => entry.abbrev === item.abbrev)).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <label className={fieldClass}>
        <span>Capítulo</span>
        <select value={chapter} disabled={!chapters?.length || updating} className={selectClass} onChange={event => setChapter(Number(event.target.value))}>
          {chapters?.map((_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
        </select>
      </label>
      <label className={fieldClass}>
        <span>Versículo</span>
        <select value={selectedVerse ?? ""} disabled={!verses?.length || updating} className={selectClass} onChange={event => {
          const number = Number(event.target.value);
          const text = verses?.[number - 1];
          if (text) onProject({ reference: `${book.name} ${chapter}:${number}`, text });
        }}>
          <option value="" disabled>—</option>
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

export async function saveWarRoomBibleProjection(roomId: string, viewerId: string, passage: BibleProjection | null) {
  const { data, error } = await supabase.from("rooms")
    .update({ bible_projection: passage })
    .eq("id", roomId)
    .eq("creator_id", viewerId)
    .eq("status", "active")
    .select("bible_projection, bible_projection_revision")
    .single();
  if (error) throw error;
  return { passage: readBibleProjection(data.bible_projection), revision: data.bible_projection_revision };
}
interface WarRoomBibleProjectionProps {
  roomId: string;
  creatorId: string;
  viewerId: string;
  passage: BibleProjection | null;
  pickerOpen: boolean;
  onClosePicker: () => void;
  activate: (publish: () => Promise<void>) => Promise<void>;
  onProjectionChange: (passage: BibleProjection | null, revision: number) => void;
}

export function WarRoomBibleProjection({
  roomId, creatorId, viewerId, passage: storedPassage, pickerOpen, onClosePicker, activate, onProjectionChange,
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

  async function project(nextPassage: BibleProjection | null, selectedVersion = version): Promise<boolean> {
    if (!canProject || updating) return false;
    if (nextPassage && !readBibleProjection(nextPassage)) {
      toast.error("Não foi possível preparar esta passagem para projeção.");
      return false;
    }

    setUpdating(true);
    try {
      const publish = async () => {
        const result = await saveWarRoomBibleProjection(roomId, viewerId, nextPassage && {
          ...nextPassage,
          reference: withProjectionVersion(splitProjectionReference(nextPassage.reference).citation, selectedVersion),
        });
        onProjectionChange(result.passage, result.revision);
      };
      if (nextPassage) await activate(publish);
      else await publish();
      return true;
    } catch {
      toast.error(nextPassage ? "Não foi possível projetar a passagem. Tente novamente." : "Não foi possível encerrar a projeção. Tente novamente.");
      return false;
    } finally {
      setUpdating(false);
    }
  }

  const isPickerOpen = canProject && pickerOpen;
  if (!passage && !isPickerOpen) return null;

  return (
    <section aria-label="Projeção bíblica" className={passage ? "mb-3 w-full max-w-2xl shrink-0" : "contents"}>
      <div role="status" className="sr-only">
        {busy ? "Atualizando a projeção bíblica." : passage ? `Passagem em projeção: ${passage.reference}.` : "Projeção bíblica encerrada."}
      </div>
      {passage && (
        <div className="overflow-hidden rounded-2xl border border-emerald-400/30 bg-[#101b15]">
          <figure className="px-4 pb-4 pt-3 sm:px-6 sm:pb-5 sm:pt-4">
            <figcaption className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-emerald-400/20 pb-2.5 text-sm font-semibold text-emerald-100 sm:text-base">
              <span className="flex min-w-0 items-center gap-2">
                <BookOpen size={17} className="shrink-0 text-emerald-300" aria-hidden="true" />
                <span className="min-w-0 break-words">{splitProjectionReference(passage.reference).citation} · {version}</span>
              </span>
              {canProject && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void project(null)}
                  className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-emerald-400/25 px-2.5 text-xs font-semibold text-emerald-100 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300 disabled:opacity-60"
                >
                  <X size={16} aria-hidden="true" />
                  Fechar projeção
                </button>
              )}
            </figcaption>
            <blockquote
              key={passage.reference}
              tabIndex={0}
              className="mt-3 max-h-[min(34dvh,18rem)] overflow-y-auto overscroll-contain whitespace-pre-line break-words rounded-sm border-l-2 border-emerald-400/60 pl-3 font-serif text-lg leading-relaxed text-[#f2f6e9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 sm:pl-4 sm:text-2xl"
            >
              {storedReference && <sup className="mr-2 font-sans text-xs font-semibold text-emerald-300">{storedReference.firstVerse ?? 1}</sup>}{passage.text}
            </blockquote>
          </figure>
          {reference && (
            <nav aria-label="Navegação da projeção" aria-busy={busy} className="space-y-3 border-t border-emerald-400/20 bg-[#0d1611] px-4 pb-3 pt-3 sm:px-6">
              <PassageSelectors key={passage.reference} reference={reference} bibleData={bibleData} updating={busy} onProject={project} />
              <div className="grid grid-cols-[minmax(0,1fr)_4.5rem_minmax(0,1fr)] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_6rem_minmax(0,1fr)]">
                <button type="button" aria-label="Versículo anterior" disabled={!previousVerse || busy} onClick={() => previousVerse && void project(previousVerse)} className={arrowClass}>
                  <ChevronLeft size={17} className="shrink-0" aria-hidden="true" /> Anterior
                </button>
                <label className={fieldClass}>
                  <span>Versão</span>
                  <select value={version} disabled={busy} className={selectClass} onChange={event => void changeVersion(event.target.value as BibleProjectionVersion)}>
                    {BIBLE_PROJECTION_VERSIONS.map(value => <option key={value}>{value}</option>)}
                  </select>
                </label>
                <button type="button" aria-label="Próximo versículo" disabled={!nextVerse || busy} onClick={() => nextVerse && void project(nextVerse)} className={arrowClass}>
                  Próximo <ChevronRight size={17} className="shrink-0" aria-hidden="true" />
                </button>
              </div>
              {changingVersion && <p className="text-xs text-emerald-100/85">Carregando a tradução…</p>}
              {bibleError && <button type="button" onClick={() => void reloadBible()} className="min-h-11 text-sm text-emerald-200 underline underline-offset-2">Recarregar versículos</button>}
            </nav>
          )}
        </div>
      )}

      {isPickerOpen && (
        <BibleVersePicker
          onClose={onClosePicker}
          onProject={next => project(next, splitProjectionReference(next.reference).version)}
          projecting={busy}
          passage={passage}
        />
      )}
    </section>
  );
}
