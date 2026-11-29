import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BibleTranslationCredit } from "@/components/bible/PublicBibleShell";
import { bibleChapterPath, parseBibleReference } from "@/lib/public-bible";
import { bibleStudies } from "@/lib/public-bible-studies";
import { readBibleChapter } from "@/lib/public-bible-text";

type Props = { params: { slug: string } };

export function generateStaticParams() {
  return bibleStudies.map(({ slug }) => ({ slug }));
}

export function generateMetadata({ params }: Props): Metadata {
  const study = bibleStudies.find(({ slug }) => slug === params.slug);
  if (!study) return {};
  return {
    title: `${study.title} | Estudo Bíblico | FéConecta`,
    description: study.summary,
    alternates: { canonical: `/biblia/estudos/${study.slug}` },
  };
}

export default async function BibleStudyPage({ params }: Props) {
  const study = bibleStudies.find(({ slug }) => slug === params.slug);
  if (!study) notFound();
  const reading = parseBibleReference(study.reference);
  if (!reading || reading.firstVerse === null || reading.lastVerse === null) notFound();
  const { book, chapter, firstVerse, lastVerse } = reading;
  const verses = (await readBibleChapter(book, chapter))
    .filter(({ number }) => number >= firstVerse && number <= lastVerse);

  return (
    <article className="max-w-3xl">
      <Link href="/biblia/estudos" className="text-sm underline">Todos os estudos</Link>
      <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">{study.title}</h1>
      <p className="mt-3 text-lg text-zinc-600 dark:text-zinc-400">{study.summary}</p>
      <section className="mt-7">
        <h2 className="text-xl font-semibold">{study.reference}</h2>
        <blockquote className="mt-3 space-y-2 border-l-2 border-emerald-600 pl-4 leading-relaxed">
          {verses.map(({ number, text }) => (
            <p key={number}><span className="mr-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">{number}</span>{text}</p>
          ))}
        </blockquote>
        <Link href={`${bibleChapterPath(book, chapter)}#versiculo-${firstVerse}`} className="mt-3 inline-block underline">Ler o capítulo completo</Link>
      </section>
      <section className="mt-7 leading-relaxed">
        <h2 className="text-xl font-semibold">Contexto e reflexão</h2>
        <p className="mt-2">{study.reflection}</p>
      </section>
      <section className="mt-7 leading-relaxed">
        <h2 className="text-xl font-semibold">Para praticar</h2>
        <p className="mt-2">{study.practice}</p>
        <p className="mt-3 font-medium">{study.question}</p>
      </section>
      <BibleTranslationCredit />
    </article>
  );
}
