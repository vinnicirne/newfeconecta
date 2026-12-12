import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BibleTranslationCredit } from "@/components/bible/PublicBibleShell";
import { bibleChapterFromParams, bibleChapterPath, bibleVersePath } from "@/lib/public-bible";
import { bibleChapterGuides } from "@/lib/public-bible-chapter-guides";
import { readBibleChapter } from "@/lib/public-bible-text";

type Props = { params: { livro: string; capitulo: string } };

function getChapter(params: Props["params"]) {
  const reading = bibleChapterFromParams(params.livro, params.capitulo);
  if (!reading) notFound();
  const guide = bibleChapterGuides[reading.book.slug]?.[reading.chapter];
  return { ...reading, guide };
}

export function generateStaticParams(): { livro: string; capitulo: string }[] {
  return [];
}

export function generateMetadata({ params }: Props): Metadata {
  const { book, chapter, guide } = getChapter(params);
  return {
    title: guide ? `${guide.title} | FéConecta` : `${book.name} ${chapter} | Bíblia Sagrada Online | FéConecta`,
    description: guide?.description ?? `Leia ${book.name} ${chapter} completo, com versículos numerados em português na tradução Bíblia Livre.`,
    alternates: { canonical: bibleChapterPath(book, chapter) },
  };
}

export default async function BibleChapterPage({ params }: Props) {
  const { book, chapter, guide } = getChapter(params);
  const verses = await readBibleChapter(book, chapter);
  if (!verses.length) notFound();
  const reference = guide?.reference ?? `${book.name} ${chapter}`;

  return (
    <>
      <Link href={`/biblia/${book.slug}`} className="text-sm underline">Capítulos de {book.name}</Link>
      <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">{reference}</h1>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">Bíblia Livre</p>
      {guide && (
        <div className="mt-5 max-w-3xl space-y-2 leading-relaxed">
          <p>{guide.summary}</p>
          <a href="#explicacao" className="underline">Ir para a explicação de {reference}</a>
        </div>
      )}
      <article aria-label={reference} className="mt-7 max-w-3xl space-y-3 border-y border-zinc-200 py-6 text-lg leading-relaxed dark:border-zinc-800">
        {verses.map(({ number, text }) => (
          <p key={number} id={`versiculo-${number}`} className="scroll-mt-6 rounded target:bg-emerald-100 dark:target:bg-emerald-950">
            <Link href={bibleVersePath(book, chapter, number)} prefetch={false} aria-label={`Ler ${book.name} ${chapter}:${number}`} className="mr-2 align-baseline text-sm font-semibold text-emerald-700 hover:underline dark:text-emerald-400">{number}</Link>
            {text}
          </p>
        ))}
      </article>
      {guide && (
        <section aria-labelledby="explicacao" className="mt-8 max-w-3xl space-y-5 leading-relaxed">
          <h2 id="explicacao" className="scroll-mt-6 text-2xl font-semibold">Explicação de {reference}</h2>
          {guide.sections.map(({ verse, heading, explanation }) => (
            <div key={verse}>
              <h3 className="font-semibold">{heading}</h3>
              <p className="mt-1">{explanation}</p>
              <a href={`#versiculo-${verse}`} className="mt-1 inline-block text-sm underline">Ler {reference}:{verse}</a>
            </div>
          ))}
          {guide.relatedStudy && (
            <Link href={`/biblia/estudos/${guide.relatedStudy.slug}`} className="inline-block underline">
              Estudo bíblico sobre {guide.relatedStudy.title}
            </Link>
          )}
        </section>
      )}
      <nav aria-label="Navegação entre capítulos" className="mt-5 flex flex-wrap gap-x-6 gap-y-2">
        {chapter > 1 && <Link href={bibleChapterPath(book, chapter - 1)} className="underline">Capítulo anterior</Link>}
        {chapter < book.chapters && <Link href={bibleChapterPath(book, chapter + 1)} className="underline">Próximo capítulo</Link>}
      </nav>
      <BibleTranslationCredit />
    </>
  );
}
