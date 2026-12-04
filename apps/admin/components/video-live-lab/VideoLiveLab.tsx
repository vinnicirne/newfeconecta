"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Video } from "lucide-react";
import { VIDEO_LIVE_LAB_PATH } from "@/lib/video-live-lab";
import { liveButton, liveSecondaryButton } from "./styles";

const LiveVideoRoom = dynamic(() => import("./LiveVideoRoom"), {
  ssr: false,
  loading: () => <p role="status">Carregando vídeo…</p>,
});

type Session = { id: string; title: string; url: string; token: string };

const primaryButton = `${liveButton} border-emerald-300 bg-emerald-300 text-slate-950 hover:bg-emerald-200`;

async function liveRequest<T>(body: object): Promise<T> {
  const response = await fetch("/api/video-live-lab", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "A live está indisponível.");
  return result;
}

export function VideoLiveLab({ inviteId }: { inviteId?: string }) {
  const isHost = inviteId === undefined;
  const [title, setTitle] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [disconnected, setDisconnected] = useState(false);
  const [pending, setPending] = useState<"join" | "end" | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const inviteUrl = session ? `${window.location.origin}${VIDEO_LIVE_LAB_PATH}?live=${session.id}` : "";

  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending("join");
    setStatus("");
    setError("");
    try {
      const next = await liveRequest<Session>(isHost ? { action: "create", title } : { action: "watch", id: inviteId });
      setDisconnected(false);
      setSession(next);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Não foi possível entrar na live.");
    } finally {
      setPending(null);
    }
  }

  async function end() {
    if (!session) return;
    setPending("end");
    setError("");
    try {
      await liveRequest({ action: "end", id: session.id });
      setSession(null);
      setError("");
      setStatus("Live encerrada.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Não foi possível encerrar a live.");
    } finally {
      setPending(null);
    }
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setStatus("Link copiado.");
      setError("");
    } catch {
      setError("Selecione o endereço no campo Link do espectador para copiá-lo.");
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-8 sm:py-14">
        <div className="mb-6 flex items-center gap-2 text-sm text-emerald-300">
          <Video size={20} aria-hidden="true" /> FéConecta · Laboratório local
        </div>
        <h1 className="break-words text-3xl font-bold sm:text-4xl">{session?.title || "Lives de vídeo"}</h1>
        {!session && (
          <form onSubmit={join} className="mt-6 max-w-md space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-5">
            {isHost ? (
              <label className="block space-y-2 text-sm font-medium">
                <span>Título da live</span>
                <input required value={title} onChange={(event) => setTitle(event.target.value)} maxLength={100}
                  className="w-full rounded-lg border border-slate-500 bg-slate-950 px-3 py-2 text-white" />
              </label>
            ) : <p className="text-sm text-slate-200">Você recebeu um convite para assistir à transmissão de teste.</p>}
            <button type="submit" disabled={pending !== null} className={primaryButton}>
              {pending === "join" ? "Conectando…" : isHost ? "Criar live de teste" : "Assistir à live"}
            </button>
          </form>
        )}
        {session && !disconnected && (
          <LiveVideoRoom url={session.url} token={session.token} isHost={isHost} onClose={(closed) => {
            setDisconnected(true);
            setStatus(closed ? "Live encerrada." : "Conexão com a live interrompida.");
          }} />
        )}
        {session && isHost && (
          <section className="mt-5 space-y-3">
            {!disconnected && (
              <div className="flex flex-wrap items-end gap-2">
                <label className="min-w-0 flex-1 basis-56 text-sm">
                  Link do espectador
                  <input readOnly value={inviteUrl} onFocus={(event) => event.target.select()}
                    className="mt-1 w-full rounded-lg border border-slate-500 bg-slate-900 px-3 py-2" />
                </label>
                <button type="button" onClick={copyInvite} className={liveSecondaryButton}>Copiar link</button>
              </div>
            )}
            <button type="button" onClick={end} disabled={pending !== null} className={liveSecondaryButton}>
              {pending === "end" ? "Encerrando…" : "Encerrar live"}
            </button>
          </section>
        )}
        {session && !isHost && (!disconnected ? (
          <button type="button" className={`${liveSecondaryButton} mt-5`} onClick={() => { setSession(null); setStatus(""); }}>
            Sair da live
          </button>
        ) : <Link href={VIDEO_LIVE_LAB_PATH} className="mt-5 inline-block text-emerald-300 underline">Voltar ao laboratório</Link>)}
        {status && <p className="mt-4 text-slate-200" role="status">{status}</p>}
        {error && <p className="mt-4 text-rose-300" role="alert">{error}</p>}
      </div>
    </main>
  );
}
