"use client";

import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useRoomContext, VideoTrack, type TrackReference } from "@livekit/components-react";
import { ConnectionState, LocalVideoTrack, RoomEvent, Track, type LocalTrackPublication } from "livekit-client";
import { ChevronLeft, ChevronRight, Maximize, Presentation, X } from "lucide-react";
import { toast } from "sonner";
import { drawSlide, openSlideDeck, slideFileAccept, slideHeight, slideWidth, validateSlideFiles, type SlideDeck } from "./slideFiles";


export const slideTrackName = "war-room-slides";
const buttonClass = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-emerald-400/30 px-3 text-sm font-semibold text-emerald-100 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300 disabled:opacity-50";

type SlideSession = {
  deck: SlideDeck;
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  track: LocalVideoTrack;
  refresh: ReturnType<typeof setInterval>;
};

export function WarRoomSlides({ projected, visible, canPresent, connected, pickerOpen, onClosePicker, activate, stopRef }: {
  projected?: TrackReference;
  visible: boolean;
  canPresent: boolean;
  activate: (publish: () => Promise<void>) => Promise<void>;
  stopRef: MutableRefObject<(() => Promise<void>) | null>;
  connected: boolean;
  pickerOpen: boolean;
  onClosePicker: () => void;
}) {
  const room = useRoomContext();
  const panel = useRef<HTMLElement>(null);
  const session = useRef<SlideSession | null>(null);
  const operation = useRef<AbortController | null>(null);
  const [current, setCurrent] = useState<{ title: string; index: number; count: number; publication: LocalTrackPublication } | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const release = useCallback(() => {
    operation.current?.abort();
    operation.current = null;
    const presentation = session.current;
    session.current = null;
    if (!presentation) return;
    clearInterval(presentation.refresh);
    presentation.track.stop();
    const unpublished = room.localParticipant.unpublishTrack(presentation.track, true);
    presentation.deck.dispose();
    presentation.canvas.width = presentation.canvas.height = 0;
    return unpublished;
  }, [room]);

  const dismiss = useCallback(async () => {
    const unpublished = release();
    setCurrent(null);
    setFiles([]);
    setError("");
    setBusy(false);
    await unpublished;
  }, [release]);

  useEffect(() => {
    const disconnect = () => { void dismiss().catch(() => {}); };
    stopRef.current = dismiss;
    room.on(RoomEvent.Disconnected, disconnect);
    return () => {
      stopRef.current = null;
      room.off(RoomEvent.Disconnected, disconnect);
      void release()?.catch(() => {});
    };
  }, [room, dismiss, release, stopRef]);
  function closePicker() {
    setFiles([]);
    setError("");
    onClosePicker();
  }

  async function start() {
    if (!canPresent || !connected || operation.current || session.current) return;
    const invalid = validateSlideFiles(files);
    if (invalid) {
      setError(invalid);
      return;
    }
    const canvas = document.createElement("canvas");
    if (!canvas.captureStream) {
      setError("Este navegador não consegue projetar slides. Abra a sala no Chrome atualizado.");
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    operation.current = controller;
    setBusy(true);
    setError("");
    let deck: SlideDeck | undefined;
    try {
      deck = await openSlideDeck(files);
      signal.throwIfAborted();
      if (!deck.count || deck.count > 500) throw new Error("A apresentação precisa ter entre 1 e 500 slides.");
      canvas.width = slideWidth;
      canvas.height = slideHeight;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Não foi possível criar a projeção.");
      await drawSlide(deck, 0, context, signal);
      if (room.state !== ConnectionState.Connected) throw new Error("Aguarde a reconexão da sala para projetar.");
      const { title, count } = deck;
      await activate(async () => {
        signal.throwIfAborted();
        if (!deck) return;
        const [mediaTrack] = canvas.captureStream(5).getVideoTracks();
        mediaTrack.contentHint = "detail";
        const track = new LocalVideoTrack(mediaTrack);
        const refresh = setInterval(() => context.drawImage(canvas, 0, 0), 1000);
        session.current = { deck, canvas, context, track, refresh };
        deck = undefined;
        const publication = await room.localParticipant.publishTrack(track, {
          name: slideTrackName,
          source: Track.Source.ScreenShare,
          simulcast: false,
          screenShareEncoding: { maxBitrate: 1_200_000, maxFramerate: 5 },
        });
        signal.throwIfAborted();
        setCurrent({ title, count, index: 0, publication });
      });
      closePicker();
    } catch (cause) {
      if (!signal.aborted) {
        await release()?.catch(() => {});
        setBusy(false);
        setError(cause instanceof Error && cause.message === "A apresentação precisa ter entre 1 e 500 slides."
          ? cause.message : "Não foi possível projetar. Confira se o arquivo é válido e não exige senha.");
      }
    } finally {
      deck?.dispose();
      if (operation.current === controller) {
        operation.current = null;
        setBusy(false);
      }
    }
  }

  async function changePage(index: number) {
    const presentation = session.current;
    if (!current || !presentation || operation.current || index < 0 || index >= current.count) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    try {
      await drawSlide(presentation.deck, index, presentation.context, controller.signal);
      setCurrent({ ...current, index });
    } catch {
      if (!controller.signal.aborted) toast.error("Não foi possível exibir este slide.");
    } finally {
      if (operation.current === controller) {
        operation.current = null;
        setBusy(false);
      }
    }
  }

  const localPreview: TrackReference | undefined = current?.publication?.track
    ? { participant: room.localParticipant, publication: current.publication, source: Track.Source.ScreenShare }
    : undefined;
  const preview = visible ? localPreview ?? projected : undefined;

  function toggleFullscreen() {
    const action = document.fullscreenElement === panel.current
      ? document.exitFullscreen() : panel.current?.requestFullscreen();
    void action?.catch(() => toast.error("Não foi possível alternar a tela cheia."));
  }

  return (
    <>
      {preview && (
        <section ref={panel} aria-label="Projeção de slides"
          className="mb-3 w-full max-w-4xl shrink-0 overflow-hidden rounded-2xl border border-emerald-400/30 bg-[#101b15] fullscreen:mb-0 fullscreen:flex fullscreen:max-w-none fullscreen:flex-col">
          <header className="flex flex-wrap items-center gap-2 px-3 py-2">
            <h2 className="flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold text-emerald-100">
              <Presentation size={18} className="shrink-0" aria-hidden="true" />
              <span className="truncate" title={current?.title}>{current?.title ?? "Slides"}</span>
            </h2>
            {document.fullscreenEnabled && (
              <button type="button" aria-label="Alternar tela cheia dos slides" onClick={toggleFullscreen} className={buttonClass}>
                <Maximize size={16} aria-hidden="true" />
              </button>
            )}
            {current && (
              <button type="button" onClick={() => void dismiss().catch(() => toast.error("Não foi possível confirmar o fechamento dos slides."))} className={buttonClass}>
                <X size={16} aria-hidden="true" /> Fechar slides
              </button>
            )}
          </header>
          <div className="flex flex-1 items-center justify-center bg-black">
            <div className="relative aspect-video w-full max-w-[124dvh]">
              <VideoTrack trackRef={preview} autoPlay playsInline muted aria-label="Slide em exibição"
                className="absolute inset-0 block size-full object-contain" />
            </div>
          </div>
          {current && (
            <nav aria-label="Controles da projeção de slides" className="flex items-center justify-center gap-3 px-3 py-2">
              <button type="button" aria-label="Slide anterior" className={buttonClass} disabled={busy || current.index === 0}
                onClick={() => void changePage(current.index - 1)}>
                <ChevronLeft size={19} aria-hidden="true" />
              </button>
              <p role="status" className="text-sm tabular-nums text-emerald-100">Slide {current.index + 1} de {current.count}</p>
              <button type="button" aria-label="Próximo slide" className={buttonClass} disabled={busy || current.index + 1 === current.count}
                onClick={() => void changePage(current.index + 1)}>
                <ChevronRight size={19} aria-hidden="true" />
              </button>
            </nav>
          )}
        </section>
      )}
      {canPresent && pickerOpen && (
        <Dialog.Root open onOpenChange={open => { if (!open && !busy) closePicker(); }}>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-[350] bg-black/70" />
            <Dialog.Content className="fixed left-1/2 top-1/2 z-[351] max-h-[85dvh] w-[calc(100%_-_1.5rem)] max-w-md -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-y-auto rounded-2xl border border-emerald-400/30 bg-[#101b15] p-5 text-white shadow-xl">
              <Dialog.Close type="button" disabled={busy} aria-label="Fechar apresentações" className={`absolute right-3 top-3 ${buttonClass}`}>
                <X size={18} aria-hidden="true" />
              </Dialog.Close>
              <div className="space-y-1 pr-12">
                <Dialog.Title className="text-lg font-semibold">Apresentações</Dialog.Title>
                <Dialog.Description className="text-sm text-zinc-300">
                  Escolha um PDF, PowerPoint (.ppt ou .pptx) ou imagens JPG, PNG e WebP. Limite de 25 MB.
                </Dialog.Description>
              </div>
              <p className="rounded-lg border border-emerald-400/30 bg-emerald-400/5 px-3 py-2 text-sm text-emerald-100">
                A projeção é sempre em paisagem. Use <strong>1920 × 1080 px (16:9)</strong> como referência.
                Páginas verticais terão margens.
              </p>
              <p className="text-sm text-zinc-300">A apresentação fica neste dispositivo. A cópia temporária é descartada ao fechar a projeção.</p>
              <form className="space-y-2" onSubmit={event => { event.preventDefault(); void start(); }}>
                <label className="block text-sm font-semibold" htmlFor="war-room-presentation-file">Arquivos da apresentação</label>
                <input id="war-room-presentation-file" type="file" accept={slideFileAccept} multiple disabled={busy}
                  className="block min-h-11 w-full rounded-lg border border-emerald-400/30 p-2 text-sm file:mr-2 file:rounded file:border-0 file:bg-emerald-300 file:px-2 file:py-1 file:text-black"
                  onChange={event => { setFiles(Array.from(event.target.files ?? [])); setError(""); }} />
                {error && <p role="alert" className="text-sm text-red-200">{error}</p>}
                <button type="submit" disabled={busy || !files.length || !connected} className={buttonClass}>
                  {busy ? "Preparando slides…" : "Projetar"}
                </button>
              </form>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      )}
    </>
  );
}
