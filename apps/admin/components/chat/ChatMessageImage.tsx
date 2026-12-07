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
  const source = sources[attempt];

  if (!source) {
    return (
      <div className="flex items-center gap-3">
        <span role="status">Imagem indisponível</span>
        <button type="button" className="font-semibold underline" onClick={() => setAttempt(0)}>
          Tentar novamente
        </button>
      </div>
    );
  }

  return (
    <a href={source} target="_blank" rel="noopener noreferrer" className="mb-1 block overflow-hidden rounded-lg">
      <img key={source} src={source} loading="lazy" decoding="async" alt="Imagem enviada"
        className="h-auto max-h-[300px] max-w-full object-contain"
        onError={() => setAttempt(index => index + 1)}
      />
    </a>
  );
}
