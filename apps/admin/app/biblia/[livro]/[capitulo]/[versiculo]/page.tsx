import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { BibleTranslationCredit } from "@/components/bible/PublicBibleShell";
import { bibleChapterFromParams, bibleChapterPath, bibleVersePath } from "@/lib/public-bible";
import { readBibleChapter } from "@/lib/public-bible-text";

type Props = { params: { livro: string; capitulo: string; versiculo: string } };

export function generateStaticParams() {
  return [];
}

const getVerse = cache(async (livro: string, capitulo: string, versiculo: string) => {
  const reading = bibleChapterFromParams(livro, capitulo);
  if (!reading || !/^[1-9]\d{0,2}$/.test(versiculo)) notFound();

  const { book, chapter } = reading;
  const verses = await readBibleChapter(book, chapter);
  const index = verses.findIndex(verse => verse.number === Number(versiculo));
  if (index === -1) notFound();

  const verse = verses[index];
  return {
    book, chapter, verse,
    reference: `${book.name} ${chapter}:${verse.number}`,
    context: verses.slice(Math.max(0, index - 1), index + 2).filter(item => item.number !== verse.number),
  };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { book, chapter, verse, reference } = await getVerse(params.livro, params.capitulo, params.versiculo);
  return {
    title: `${reference} | Bíblia Sagrada Online | FéConecta`,
    description: `${reference} na Bíblia Livre. ${verse.text}`,
    alternates: { canonical: bibleVersePath(book, chapter, verse.number) },
  };
}

export default async function BibleVersePage({ params }: Props) {
  const { book, chapter, verse, reference, context } = await getVerse(params.livro, params.capitulo, params.versiculo);
  const chapterPath = bibleChapterPath(book, chapter);

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{reference}</h1>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">Bíblia Livre</p>
      <blockquote className="mt-6 max-w-3xl border-l-4 border-emerald-600 py-1 pl-4 text-xl leading-relaxed">
        <p>{verse.text}</p>
      </blockquote>
      <Link href={`${chapterPath}#versiculo-${verse.number}`} className="mt-5 inline-block underline">
        Ler {book.name} {chapter} completo
      </Link>
      {context.length > 0 && (
        <section className="mt-8 max-w-3xl" aria-labelledby="verse-context">
          <h2 id="verse-context" className="text-xl font-semibold">Versículos próximos</h2>
          <ul className="mt-3 space-y-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
            {context.map(({ number, text }) => (
              <li key={number}>
                <Link href={bibleVersePath(book, chapter, number)} className="mr-2 font-semibold underline">{chapter}:{number}</Link>
                {text}
              </li>
            ))}
          </ul>
        </section>
      )}
      <BibleTranslationCredit />
    </>
  );
}
