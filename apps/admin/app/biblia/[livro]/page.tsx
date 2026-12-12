import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { bibleChapterPath, findBibleBook, publicBibleBooks } from "@/lib/public-bible";
import { bibleChapterGuides } from "@/lib/public-bible-chapter-guides";

type Props = { params: { livro: string } };

export function generateStaticParams() {
  return publicBibleBooks.map((book) => ({ livro: book.slug }));
}

export function generateMetadata({ params }: Props): Metadata {
  const book = findBibleBook(params.livro);
  if (!book) return {};
  return {
    title: `${book.name} | Capítulos da Bíblia Sagrada | FéConecta`,
    description: `Leia os capítulos de ${book.name} em português na Bíblia Livre. Escolha um capítulo ou compartilhe um versículo.`,
    alternates: { canonical: `/biblia/${book.slug}` },
  };
}

export default function BibleBookPage({ params }: Props) {
  const book = findBibleBook(params.livro);
  if (!book) notFound();
  const guides = bibleChapterGuides[book.slug];

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{book.name}</h1>
      <p className="mt-3 text-zinc-600 dark:text-zinc-400">
        {book.testament === "VT" ? "Antigo Testamento" : "Novo Testamento"} · Bíblia Livre
      </p>
      <h2 className="mt-8 text-xl font-semibold">Capítulos</h2>
      <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-8">
        {Array.from({ length: book.chapters }, (_, index) => index + 1).map((chapter) => (
          <li key={chapter}>
            <Link href={bibleChapterPath(book, chapter)} prefetch={false} aria-label={`${book.name} ${chapter}`} className="block rounded-lg border border-zinc-200 px-2 py-2 text-center hover:border-emerald-600 dark:border-zinc-800 dark:hover:border-emerald-500">{chapter}</Link>
          </li>
        ))}
      </ul>
      {guides && (
        <>
          <h2 className="mt-8 text-xl font-semibold">Capítulos comentados</h2>
          <ul className="mt-3 space-y-2">
            {Object.entries(guides).map(([chapter, guide]) => (
              <li key={chapter}>
                <Link href={bibleChapterPath(book, Number(chapter))} className="underline">{guide?.title}</Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
