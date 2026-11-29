import type { Metadata } from "next";
import Link from "next/link";
import { bibleStudies } from "@/lib/public-bible-studies";

export const metadata: Metadata = {
  title: "Estudos Bíblicos Gratuitos em Português | FéConecta",
  description: "Estudos bíblicos com contexto, reflexão e perguntas práticas sobre passagens como Salmo 23, João 3:16 e Filipenses 4.",
  alternates: { canonical: "/biblia/estudos" },
};

export default function BibleStudiesPage() {
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Estudos bíblicos</h1>
      <p className="mt-3 text-lg text-zinc-600 dark:text-zinc-400">
        Leia a passagem no contexto, reflita sobre o texto e leve uma pergunta para a oração ou para a conversa em grupo.
      </p>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2">
        {bibleStudies.map((study) => (
          <li key={study.slug} className="rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
            <h2 className="text-xl font-semibold">
              <Link href={`/biblia/estudos/${study.slug}`} className="hover:underline">{study.title}</Link>
            </h2>
            <p className="mt-2 text-sm font-medium text-emerald-700 dark:text-emerald-400">{study.reference}</p>
            <p className="mt-2 leading-relaxed text-zinc-600 dark:text-zinc-400">{study.summary}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
