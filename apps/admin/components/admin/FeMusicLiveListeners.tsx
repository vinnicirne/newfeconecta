"use client";

import useSWR from "swr";
import { supabase } from "@/lib/supabase";

type Listener = {
  userId: string;
  name: string | null;
  username: string | null;
  title: string;
  artist: string;
  positionMs: number;
};

async function readListeners() {
  const { data, error } = await supabase.rpc("admin_femusic_listeners");
  if (error) throw error;
  return data as Listener[];
}

function position(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function FeMusicLiveListeners() {
  const { data, error } = useSWR("admin-femusic-listeners", readListeners, {
    refreshInterval: 4_000, shouldRetryOnError: false,
  });

  return (
    <section aria-labelledby="femusic-live-listeners" className="space-y-3 rounded-xl border border-border bg-card p-4 sm:p-5">
      <div>
        <h2 id="femusic-live-listeners" className="text-base font-bold">Ouvindo agora</h2>
        <p className="mt-1 text-xs text-muted-foreground">Usuários conectados com reprodução ativa. Atualização a cada 4 segundos.</p>
      </div>
      {error ? <p role="status" className="text-sm text-muted-foreground">O monitor de ouvintes está indisponível.</p>
        : !data ? <p className="text-sm text-muted-foreground">Carregando ouvintes…</p>
        : data.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum usuário ouvindo agora.</p>
        : (
          <>
            <p className="text-sm font-semibold">{data.length} {data.length === 1 ? "ouvinte" : "ouvintes"}</p>
            <ul className="max-h-72 divide-y divide-border overflow-y-auto">
              {data.map(listener => (
                <li key={listener.userId} className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 py-2 text-sm sm:grid-cols-[1fr_2fr_auto]">
                  <span className="min-w-0 break-words font-medium">{listener.name || listener.username || "Usuário"}</span>
                  <span className="col-start-1 min-w-0 break-words text-muted-foreground sm:col-auto">{listener.title} · {listener.artist}</span>
                  <span className="col-start-2 row-start-1 tabular-nums text-muted-foreground sm:col-auto sm:row-auto">{position(listener.positionMs)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
    </section>
  );
}
