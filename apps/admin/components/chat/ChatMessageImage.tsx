"use client";

import { useState } from "react";

const chatStoragePath = "/storage/v1/object/public/avatars/chat-media/";
const oldStorageOrigin = "https://dfqgmrhgwgozjqhhbblp.supabase.co";

export function getChatImageSources(content: string): string[] {
  const text = content.trim();
  if (!text || /\s/.test(text)) return [];

  try {
    const url = new URL(text);
    if (!["https:", "http:"].includes(url.protocol)) return [];
    const isChatUpload = url.pathname.startsWith(chatStoragePath);
    if (!isChatUpload && !/\.(jpe?g|gif|png|webp|avif)$/i.test(url.pathname)) return [];

    const storageBase = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (isChatUpload && storageBase && url.origin === oldStorageOrigin) {
      const migrated = new URL(url.pathname + url.search, storageBase).href;
      if (migrated !== url.href) return [migrated, url.href];
    }
    return [url.href];
  } catch {
    return [];
  }
}

export default function ChatMessageImage({ sources }: { sources: string[] }) {
  const [attempt, setAttempt] = useState(0);
  const [retry, setRetry] = useState(0);
  const [loadedSource, setLoadedSource] = useState<string>();
  const source = sources[attempt];

  if (!source) {
    return (
      <div className="space-y-1">
        <div role="status">
          <p className="font-semibold">Imagem indisponível</p>
          <p className="text-xs">Se o problema persistir, peça o reenvio da imagem.</p>
        </div>
        <button type="button" className="font-semibold underline" onClick={() => {
          setRetry(Date.now());
          setLoadedSource(undefined);
          setAttempt(0);
        }}>
          Tentar novamente
        </button>
      </div>
    );
  }

  const imageUrl = new URL(source);
  if (retry && imageUrl.pathname.startsWith(chatStoragePath) && !imageUrl.searchParams.has("token")) {
    imageUrl.searchParams.set("sw", "bypass");
    imageUrl.searchParams.set("retry", String(retry));
  }
  const requestUrl = imageUrl.href;
  const isLoaded = loadedSource === requestUrl;

  return (
    <div className="relative mb-1 overflow-hidden rounded-lg">
      {!isLoaded && <p role="status" className="py-1 text-xs">Carregando imagem…</p>}
      <a href={source} target="_blank" rel="noopener noreferrer"
        className={isLoaded ? "block" : "pointer-events-none absolute inset-0 opacity-0"}
        tabIndex={isLoaded ? undefined : -1}
        aria-hidden={!isLoaded}>
        <img key={requestUrl} src={requestUrl} loading="lazy" decoding="async" alt="Imagem enviada"
        className="h-auto max-h-[300px] max-w-full object-contain"
        onLoad={() => setLoadedSource(requestUrl)}
        onError={() => setAttempt(index => index + 1)}
      />
      </a>
    </div>
  );
}
