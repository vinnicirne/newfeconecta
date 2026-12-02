import type { Metadata } from "next";
import Link from "next/link";
import { unstable_cache, unstable_noStore } from "next/cache";
import { BibleTranslationCredit, PublicBibleShell } from "@/components/bible/PublicBibleShell";
import { bibleChapterPath, bibleVersePath, parseBibleReference } from "@/lib/public-bible";
import { dailyBibleReferences } from "@/lib/public-bible-studies";
import { readBibleChapter } from "@/lib/public-bible-text";
import { supabase } from "@/lib/supabase";

export const metadata: Metadata = {
  title: "Versículo do Dia | Palavra de Hoje | FéConecta",
  description: "Leia o versículo bíblico de hoje em português e encontre o capítulo completo para entender a passagem no contexto.",
  alternates: { canonical: "/versiculo" },
};

const getScheduledReference = unstable_cache(async (dateKey: string): Promise<string | null> => {
  const { data } = await supabase
    .from("daily_verses")
    .select("reference")
    .eq("is_active", true)
    .eq("scheduled_for", dateKey)
    .order("created_at", { ascending: false })
    .limit(1)
    .abortSignal(AbortSignal.timeout(3500))
    .maybeSingle();
  return data?.reference ?? null;
}, ["public-bible-daily-reference"], { revalidate: 300 });

async function getDailyReading() {
  const timeZone = "America/Sao_Paulo";
  const today = new Date();
  const dateKey = new Intl.DateTimeFormat("en-CA", { timeZone, dateStyle: "short" }).format(today);
  const day = Math.floor(Date.parse(dateKey + "T00:00:00Z") / 86_400_000);
  const fallback = dailyBibleReferences[day % dailyBibleReferences.length];
  for (const reference of [await getScheduledReference(dateKey), fallback]) {
    if (typeof reference !== "string") continue;
    const reading = parseBibleReference(reference);
    if (!reading || reading.firstVerse === null || reading.lastVerse === null) continue;
    const { book, chapter, firstVerse, lastVerse } = reading;
    const verses = (await readBibleChapter(book, chapter))
      .filter(({ number }) => number >= firstVerse && number <= lastVerse);
    if (verses.length) return {
      reference,
      verses: verses.map(verse => ({ ...verse, path: bibleVersePath(book, chapter, verse.number) })),
      path: `${bibleChapterPath(book, chapter)}#versiculo-${verses[0].number}`,
    };
  }

  throw new Error("Não foi possível carregar a leitura bíblica do dia.");
}

export default async function DailyVersePage() {
  unstable_noStore();
  const reading = await getDailyReading();
  return (
    <PublicBibleShell>
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Versículo do dia</h1>
      <article className="mt-6 max-w-3xl rounded-xl border border-zinc-200 p-5 sm:p-7 dark:border-zinc-800">
        <h2 className="text-xl font-semibold text-emerald-700 dark:text-emerald-400">{reading.reference}</h2>
        <blockquote className="mt-3 space-y-3 text-lg leading-relaxed">
          {reading.verses.map(({ number, text, path }) => (
            <p key={number}><Link href={path} aria-label={`Abrir versículo ${number}`} className="mr-2 text-sm font-semibold underline">{number}</Link>{text}</p>
          ))}
        </blockquote>
        <Link href={reading.path} className="mt-4 inline-block underline">Ler o capítulo completo</Link>
      </article>
      <BibleTranslationCredit />
    </PublicBibleShell>
  );
}
