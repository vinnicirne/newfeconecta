import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BibleTranslationCredit } from "@/components/bible/PublicBibleShell";
import { bibleChapterPath, findBibleBook } from "@/lib/public-bible";
import { readBibleChapter } from "@/lib/public-bible-text";

type Props = { params: { livro: string; capitulo: string } };

function getChapter(params: Props["params"]) {
  const book = findBibleBook(params.livro);
  const chapter = Number(params.capitulo);
  if (!book || !/^[1-9]\d{0,2}$/.test(params.capitulo) || chapter > book.chapters) notFound();
  return { book, chapter };
}

export function generateStaticParams(): { livro: string; capitulo: string }[] {
  return [];
}

export function generateMetadata({ params }: Props): Metadata {
  const { book, chapter } = getChapter(params);
  return {
    title: `${book.name} ${chapter} | Bíblia Sagrada Online | FéConecta`,
    description: `Leia ${book.name} ${chapter} completo, com versículos numerados em português na tradução Bíblia Livre.`,
    alternates: { canonical: bibleChapterPath(book, chapter) },
  };
}

export default async function BibleChapterPage({ params }: Props) {
  const { book, chapter } = getChapter(params);
  const verses = await readBibleChapter(book, chapter);
  if (!verses.length) notFound();

  return (
    <>
      <Link href={`/biblia/${book.slug}`} className="text-sm underline">Capítulos de {book.name}</Link>
      <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">{book.name} {chapter}</h1>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">Bíblia Livre</p>
      <article aria-label={`${book.name} ${chapter}`} className="mt-7 max-w-3xl space-y-3 border-y border-zinc-200 py-6 text-lg leading-relaxed dark:border-zinc-800">
        {verses.map(({ number, text }) => (
          <p key={number} id={`versiculo-${number}`} className="scroll-mt-6 rounded target:bg-emerald-100 dark:target:bg-emerald-950">
            <a href={`#versiculo-${number}`} aria-label={`Link para o versículo ${number}`} className="mr-2 align-baseline text-sm font-semibold text-emerald-700 hover:underline dark:text-emerald-400">{number}</a>
            {text}
          </p>
        ))}
      </article>
      <nav aria-label="Navegação entre capítulos" className="mt-5 flex flex-wrap gap-x-6 gap-y-2">
        {chapter > 1 && <Link href={bibleChapterPath(book, chapter - 1)} className="underline">Capítulo anterior</Link>}
        {chapter < book.chapters && <Link href={bibleChapterPath(book, chapter + 1)} className="underline">Próximo capítulo</Link>}
      </nav>
      <BibleTranslationCredit />
    </>
  );
}
