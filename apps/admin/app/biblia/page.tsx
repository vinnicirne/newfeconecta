import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BibleTranslationCredit } from "@/components/bible/PublicBibleShell";
import { bibleChapterPath, bibleVersePath, parseBibleReference, publicBibleBooks } from "@/lib/public-bible";
import { bibleStudies } from "@/lib/public-bible-studies";

export const metadata: Metadata = {
  title: "Bíblia Sagrada Online em Português | FéConecta",
  description: "Leia os 66 livros da Bíblia Sagrada em português. Encontre capítulos, versículos e estudos bíblicos gratuitos e sem cadastro.",
  alternates: { canonical: "/biblia" },
};

export default function BibliaPage({ searchParams }: { searchParams: { verse?: string | string[] } }) {
  if (typeof searchParams.verse === "string") {
    const reading = parseBibleReference(searchParams.verse);
    if (reading) {
      if (reading.firstVerse !== null && reading.firstVerse === reading.lastVerse) {
        redirect(bibleVersePath(reading.book, reading.chapter, reading.firstVerse));
      }
      const anchor = reading.firstVerse ? `#versiculo-${reading.firstVerse}` : "";
      redirect(bibleChapterPath(reading.book, reading.chapter) + anchor);
    }
  }

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Bíblia Sagrada online</h1>
      <p className="mt-3 max-w-2xl text-lg text-zinc-600 dark:text-zinc-400">
        Leia a Bíblia em português, escolha um versículo ou explore um estudo. A leitura é gratuita e aberta a todos.
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Link href="/versiculo" className="rounded-lg bg-emerald-700 px-4 py-2 font-medium text-white hover:bg-emerald-800">Versículo do dia</Link>
        <Link href="/biblia/estudos" className="rounded-lg border border-zinc-300 px-4 py-2 font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900">Estudos bíblicos</Link>
      </div>
      <section className="mt-9" aria-labelledby="popular-readings">
        <h2 id="popular-readings" className="text-xl font-semibold">Leituras para começar</h2>
        <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
          <li><Link href="/biblia/salmos/23" className="underline">Salmo 23</Link></li>
          <li><Link href="/biblia/salmos/23/1" className="underline">Salmos 23:1</Link></li>
          <li><Link href="/biblia/joao/3/16" className="underline">João 3:16</Link></li>
          <li><Link href="/biblia/filipenses/4#versiculo-6" className="underline">Filipenses 4:6–7</Link></li>
        </ul>
      </section>
      {([{ name: "Antigo Testamento", id: "VT" }, { name: "Novo Testamento", id: "NT" }] as const).map(({ name, id }) => (
        <section key={id} className="mt-9" aria-labelledby={id}>
          <h2 id={id} className="text-xl font-semibold">{name}</h2>
          <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {publicBibleBooks.filter((book) => book.testament === id).map((book) => (
              <li key={book.slug}>
                <Link href={`/biblia/${book.slug}`} prefetch={false} className="block rounded-lg border border-zinc-200 px-3 py-2 hover:border-emerald-600 dark:border-zinc-800 dark:hover:border-emerald-500">{book.name}</Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section className="mt-9" aria-labelledby="study-topics">
        <h2 id="study-topics" className="text-xl font-semibold">Estudos para ler hoje</h2>
        <ul className="mt-3 space-y-2">
          {bibleStudies.map((study) => (
            <li key={study.slug}><Link href={`/biblia/estudos/${study.slug}`} className="underline">{study.title}</Link></li>
          ))}
        </ul>
      </section>
      <p className="mt-8 text-sm"><Link href="/bible" className="underline">Abrir o leitor com anotações e favoritos</Link></p>
      <BibleTranslationCredit />
    </>
  );
}
