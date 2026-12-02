import Link from "next/link";
import type { ReactNode } from "react";
import { BackToFeedLink } from "./BackToFeedLink";

export function PublicBibleShell({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto max-w-4xl px-5 pb-16 pt-8 sm:px-8 sm:pt-12">
      <nav aria-label="Leitura bíblica" className="mb-8 flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-zinc-200 pb-4 text-sm font-medium dark:border-zinc-800">
        <BackToFeedLink />
        <Link href="/biblia" className="hover:underline">Bíblia</Link>
        <Link href="/versiculo" className="hover:underline">Versículo do dia</Link>
        <Link href="/biblia/estudos" className="hover:underline">Estudos bíblicos</Link>
        <Link href="/about" className="hover:underline">Sobre a FéConecta</Link>
      </nav>
      {children}
    </main>
  );
}

export function BibleTranslationCredit() {
  return (
    <p className="mt-8 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
      Texto bíblico da <a className="underline" href="https://blivre.org/">Bíblia Livre</a> (edição Textus Receptus, 2018.2.0).
      Copyright © Diego Santos, Mario Sérgio e Marco Teles. Licença{" "}
      <a className="underline" href="https://creativecommons.org/licenses/by/3.0/br/">Creative Commons Atribuição 3.0 Brasil</a>.
    </p>
  );
}
