"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import useSWR from "swr";
import StoryViewer from "@/components/feed/StoryViewer";
import { activityUuid } from "@/lib/notification-activity";
import { supabase } from "@/lib/supabase";
import type { StoryGroup } from "@/types/stories";

async function loadStory(id: string): Promise<StoryGroup[] | null> {
  const { data: story, error } = await supabase.from("stories").select("*").eq("id", id)
    .or(`expires_at.gt.${new Date().toISOString()},is_highlight.eq.true`).maybeSingle();
  if (error) throw error;
  if (!story) return null;

  const { data: profile } = await supabase.from("profiles").select("full_name, username, avatar_url")
    .eq("id", story.author_id).maybeSingle();
  return [{
    author_id: story.author_id,
    author_name: profile?.full_name || profile?.username || "Membro FéConecta",
    author_avatar: profile?.avatar_url ?? null,
    stories: [story],
    allViewed: false,
  }];
}

export default function StoryPermalink({ id }: { id: string }) {
  const router = useRouter();
  const [user, setUser] = useState<{ id: string } | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active) setUser(data.session?.user ?? null);
    }).catch(() => {}).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);
  const valid = activityUuid.test(id);
  const { data, error, mutate } = useSWR(valid && ready ? ['story-permalink', id, user?.id] : null,
    ([, storyId]) => loadStory(storyId), { dedupingInterval: 60_000 });
  if (data) {
    return <StoryViewer key={id} storyGroups={data} currentUser={user} onClose={() => router.replace("/stories")} />;
  }
  return (
    <main className="mx-auto grid min-h-[70dvh] max-w-md content-center justify-items-center gap-4 px-6 text-center">
      {valid && data === undefined && !error ? <p role="status">Carregando story…</p> : (
        <>
          <h1 className="text-xl font-bold">{error ? "Não foi possível carregar o story" : "Story indisponível"}</h1>
          <p className="text-sm text-zinc-500">{error ? "Confira a conexão e tente novamente." : "O story pode ter expirado ou sido removido."}</p>
          {error && <button className="rounded-xl border px-4 py-2" onClick={() => void mutate()}>Tentar novamente</button>}
          <Link href="/stories" className="rounded-xl bg-whatsapp-teal px-4 py-2 font-semibold text-white">Ver Stories</Link>
        </>
      )}
    </main>
  );
}
