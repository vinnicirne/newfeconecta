"use client";

import { useEffect, useState } from "react";
import { PlayCircle } from "lucide-react";

type VideoState = "idle" | "loading" | "ready" | "unavailable";

export default function SavedVideo({ source, poster }: { source: string; poster?: string }) {
  const [state, setState] = useState<VideoState>("idle");

  useEffect(() => {
    if (state !== "loading") return;
    const timeout = setTimeout(() => {
      setState(current => current === "loading" ? "unavailable" : current);
    }, 10_000);
    return () => clearTimeout(timeout);
  }, [state]);

  return (
    <div className="mx-4 my-3 overflow-hidden rounded-xl border border-border">
      {(state === "loading" || state === "ready") && (
        <video
          src={source}
          poster={poster}
          className={state === "ready" ? "block max-h-[65vh] w-full bg-black" : "absolute size-px opacity-0 pointer-events-none"}
          aria-label="Vídeo salvo"
          aria-hidden={state === "loading"}
          preload="auto"
          controls={state === "ready"}
          playsInline
          onLoadedData={() => setState("ready")}
          onError={() => setState("unavailable")}
        />
      )}
      {state !== "ready" && (
        <div className="flex items-center gap-3 bg-muted/30 p-4 text-foreground">
          {poster && state === "idle" && (
            <img src={poster} alt="" loading="lazy" decoding="async" className="size-12 rounded-md object-cover" />
          )}
          <div className="flex-1">
            <p className="text-sm font-semibold">Vídeo salvo</p>
            {state === "loading" && <p role="status" className="text-sm text-muted-foreground">Carregando vídeo…</p>}
            {state === "unavailable" && <p role="status" className="text-sm text-muted-foreground">Vídeo indisponível.</p>}
          </div>
          {state !== "loading" && (
            <button type="button" className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold"
              onClick={() => setState("loading")}>
              <PlayCircle className="size-4" aria-hidden="true" />
              {state === "idle" ? "Abrir vídeo" : "Tentar novamente"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
