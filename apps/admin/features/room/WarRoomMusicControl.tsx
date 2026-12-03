"use client";

import { Music, Pause, Play } from "lucide-react";
import { usePlayerStore } from "@/modules/femusic/infrastructure/state/usePlayerStore";

export function WarRoomMusicControl() {
  const title = usePlayerStore(state => state.currentTrack?.title);
  const playing = usePlayerStore(state => state.isPlaying);
  const loading = usePlayerStore(state => state.isLoading);

  if (!title) return null;
  const label = playing ? "Pausar louvor" : "Retomar louvor";

  return (
    <button
      type="button"
      aria-label={label}
      disabled={loading}
      onClick={() => {
        const { pause, resume } = usePlayerStore.getState();
        void (playing ? pause() : resume());
      }}
      className="mb-2 flex min-h-10 w-full items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 text-left text-sm text-zinc-200 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300 disabled:opacity-60"
    >
      <Music size={16} className="shrink-0 text-emerald-300" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{title}</span>
      {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
    </button>
  );
}
