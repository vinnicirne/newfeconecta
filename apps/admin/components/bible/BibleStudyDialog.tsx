"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { BookOpen, Loader2, X } from "lucide-react";

type BibleStudyDialogProps = {
  reference: string;
  version: string;
  verse: string;
  study: string | null;
  isStudying: boolean;
  isSaving: boolean;
  onClose: () => void;
  onSave: () => void;
};

function splitStudy(study: string) {
  const headings = Array.from(study.matchAll(/^[1-6]\.[ \t]+([^:\r\n]+)(?::[ \t]*|(?=\r?$))/gm));

  return {
    introduction: study.slice(0, headings[0]?.index ?? study.length).trim(),
    sections: headings.map((heading, index) => ({
      title: heading[1].trim(),
      body: study.slice(heading.index + heading[0].length, headings[index + 1]?.index).trim(),
    })),
  };
}

export default function BibleStudyDialog({
  reference, version, verse, study, isStudying, isSaving, onClose, onSave,
}: BibleStudyDialogProps) {
  const { introduction, sections } = splitStudy(study ?? "");

  return (
    <Dialog.Root open={isStudying || Boolean(study)} onOpenChange={(open) => { if (!open && !isSaving) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[200] bg-slate-950/70" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[201] flex max-h-[90dvh] w-[calc(100%_-_1.5rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">
          <header className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800 sm:px-8">
            <div>
              <Dialog.Title className="text-xl font-bold tracking-tight sm:text-2xl">Análise bíblica</Dialog.Title>
              <Dialog.Description className="mt-1 flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300">
                <BookOpen size={16} aria-hidden="true" />
                {reference} · {version}
              </Dialog.Description>
            </div>
            <Dialog.Close
              type="button"
              aria-label="Fechar estudo"
              disabled={isSaving}
              className="grid size-10 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:opacity-50 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-emerald-300"
            >
              <X size={20} aria-hidden="true" />
            </Dialog.Close>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-8 sm:py-6" aria-busy={isStudying}>
            <blockquote className="mb-6 rounded-r-xl border-l-4 border-emerald-700 bg-emerald-50 px-4 py-3 text-base font-medium leading-relaxed text-slate-900 dark:border-emerald-400 dark:bg-slate-900 dark:text-slate-100">
              {verse}
            </blockquote>
            {isStudying ? (
              <p role="status" className="flex items-center gap-3 py-6 text-sm text-slate-700 dark:text-slate-200">
                <Loader2 size={20} className="animate-spin text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
                Preparando a análise bíblica…
              </p>
            ) : (
              <div className="space-y-6 break-words text-base leading-relaxed text-slate-700 dark:text-slate-200">
                {introduction && <p className="whitespace-pre-line">{introduction}</p>}
                {sections.map(({ title, body }, index) => (
                  <section key={index} className="border-b border-slate-200 pb-6 last:border-b-0 last:pb-0 dark:border-slate-800">
                    <h3 className="mb-2 text-lg font-semibold text-emerald-900 dark:text-emerald-300">{title}</h3>
                    <p className="whitespace-pre-line">{body}</p>
                  </section>
                ))}
              </div>
            )}
          </div>

          {!isStudying && study && (
            <footer className="flex shrink-0 justify-end border-t border-slate-200 px-5 py-4 dark:border-slate-800 sm:px-8">
              <button
                type="button"
                onClick={onSave}
                disabled={isSaving}
                className="min-h-11 w-full rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-60 dark:bg-emerald-300 dark:text-slate-950 dark:hover:bg-emerald-200 dark:focus-visible:outline-emerald-300 sm:w-auto"
              >
                {isSaving ? "Salvando…" : "Salvar no Diário"}
              </button>
            </footer>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
