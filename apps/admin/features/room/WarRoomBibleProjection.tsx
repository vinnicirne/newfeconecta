"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { BookOpen } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { readBibleProjection, type BibleProjection } from "@/lib/bible-projection";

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
  roomId, creatorId, viewerId, passage, pickerOpen, onClosePicker, onProjectionChange,
}: WarRoomBibleProjectionProps) {
  const canProject = creatorId === viewerId;
  const [updating, setUpdating] = useState(false);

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
      onClosePicker();
    } catch {
      toast.error(nextPassage ? "Não foi possível projetar a passagem. Tente novamente." : "Não foi possível encerrar a projeção. Tente novamente.");
    } finally {
      setUpdating(false);
    }
  }

  if (!passage && !(canProject && pickerOpen)) return null;

  return (
    <section aria-label="Projeção bíblica" className={passage ? "mb-3 w-full max-w-2xl shrink-0" : "contents"}>
      <div role="status" className="sr-only">
        {passage ? `Passagem em projeção: ${passage.reference}.` : "Projeção bíblica encerrada."}
      </div>
      {passage && (
        <figure className="rounded-2xl border border-emerald-400/30 bg-[#14221a] px-4 py-3">
          <figcaption className="mb-2 flex items-center gap-2 font-semibold text-emerald-200">
            <BookOpen size={17} className="shrink-0" aria-hidden="true" />
            {passage.reference} · NVI
          </figcaption>
          <blockquote
            key={passage.reference}
            tabIndex={0}
            className="max-h-[25dvh] overflow-y-auto overscroll-contain whitespace-pre-line break-words text-base leading-relaxed text-white focus-visible:rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300 sm:text-lg"
          >
            {passage.text}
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
              {updating && !pickerOpen ? "Encerrando…" : "Encerrar projeção"}
            </button>
        </div>
      )}

      {pickerOpen && canProject && (
        <BibleVersePicker onClose={onClosePicker} onProject={project} projecting={updating} />
      )}
    </section>
  );
}
