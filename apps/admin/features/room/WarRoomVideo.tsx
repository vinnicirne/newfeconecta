"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocalParticipant, useTracks, VideoTrack, type TrackReference } from "@livekit/components-react";
import { createLocalVideoTrack, ParticipantEvent, Track, type LocalParticipant, type LocalVideoTrack } from "livekit-client";
import { Monitor, Video, VideoOff } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";

const cameraSource = [Track.Source.Camera];

function waitForCameraPermission(participant: LocalParticipant) {
  const allowed = () => participant.permissions?.canPublishSources.includes(Track.sourceToProto(Track.Source.Camera));
  if (allowed()) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const finish = (error?: Error) => {
      window.clearTimeout(timeout);
      participant.off(ParticipantEvent.ParticipantPermissionsChanged, onChange);
      if (error) reject(error);
      else resolve();
    };
    const onChange = () => { if (allowed()) finish(); };
    const timeout = window.setTimeout(() => finish(new Error("O servidor ainda não liberou a câmera.")), 4000);
    participant.on(ParticipantEvent.ParticipantPermissionsChanged, onChange);
    onChange();
  });
}

type CameraState = { decision: string; remainingMs: number; leaseMs: number; canExtend: boolean };
const videoMinute = 60_000;

export function WarRoomCameraControl({ roomId, connected, buttonClass, iconClass }: {
  roomId: string;
  connected: boolean;
  buttonClass: string;
  iconClass: string;
}) {
  const { localParticipant, isCameraEnabled } = useLocalParticipant();
  const [updating, setUpdating] = useState(false);
  const [budget, setBudget] = useState<CameraState>();
  const [seconds, setSeconds] = useState(900);
  const lease = useRef<string | null>(null);
  const accessToken = useRef<string | undefined>();
  const cameraActive = useRef(false);
  const inFlight = useRef(false);
  const warned = useRef(false);
  const loadedRoom = useRef<string | null>(null);

  const request = useCallback(async (action: string) => {
    lease.current ??= crypto.randomUUID();
    const { data: { session } } = await supabase.auth.getSession();
    accessToken.current = session?.access_token;
    const response = await fetch("/api/livekit/camera", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
      },
      body: JSON.stringify({ roomId, leaseId: lease.current, action }),
      keepalive: action === "stop",
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "O tempo de câmera precisa ser confirmado novamente.");
    if (action === "start" || action === "extend" || action === "stop") {
      cameraActive.current = result.decision === "active";
    }
    setBudget(result);
    setSeconds(Math.ceil(result.remainingMs / 1000));
    return result as CameraState;
  }, [roomId]);

  async function toggleCamera() {
    if (inFlight.current || !connected) return;
    inFlight.current = true;
    setUpdating(true);
    let track: LocalVideoTrack | undefined;
    let askedToStart = false;
    try {
      const current = localParticipant.getTrackPublication(Track.Source.Camera)?.track;
      if (isCameraEnabled && current) {
        current.stop();
        try {
          await localParticipant.unpublishTrack(current, true);
        } finally {
          await request("stop");
        }
        return;
      }
      track = await createLocalVideoTrack();
      askedToStart = true;
      const result = await request(budget?.remainingMs === 0 ? "extend" : "start");
      if (result.decision !== "active") {
        const reason = result.decision === "capacity" ? "Limite de câmeras simultâneas atingido. Tente novamente quando houver vaga."
          : result.decision === "busy" ? "A câmera ainda está em uso ou sendo desligada em outro dispositivo."
          : "O tempo de câmera disponível nesta sala terminou.";
        throw new Error(reason);
      }
      if (result.leaseMs < 1000) throw new Error("O tempo de câmera está terminando.");
      warned.current = false;
      await waitForCameraPermission(localParticipant);
      await localParticipant.publishTrack(track, { source: Track.Source.Camera });
      track = undefined;
    } catch (error) {
      track?.stop();
      if (askedToStart && track) await request("stop").catch(() => {});
      toast.error(error instanceof Error ? error.message : "Não foi possível alterar a câmera.");
    } finally {
      setUpdating(false);
      inFlight.current = false;
    }
  }

  useEffect(() => {
    if (!connected || loadedRoom.current === roomId) return;
    loadedRoom.current = roomId;
    void request("status").catch(() => { loadedRoom.current = null; });
  }, [connected, request, roomId]);

  useEffect(() => {
    const stopOnExit = () => {
      if (!cameraActive.current || !lease.current) return;
      cameraActive.current = false;
      localParticipant.getTrackPublication(Track.Source.Camera)?.track?.stop();
      void fetch("/api/livekit/camera", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken.current ? { Authorization: `Bearer ${accessToken.current}` } : {}),
        },
        body: JSON.stringify({ roomId, leaseId: lease.current, action: "stop" }),
        keepalive: true,
      }).catch(() => {});
    };
    window.addEventListener("pagehide", stopOnExit);
    return () => {
      window.removeEventListener("pagehide", stopOnExit);
      stopOnExit();
    };
  }, [localParticipant, roomId]);

  useEffect(() => {
    if (!isCameraEnabled || budget?.decision !== "active") return;
    const start = performance.now();
    const tick = () => {
      const elapsed = performance.now() - start;
      const left = Math.max(0, budget.remainingMs - elapsed);
      setSeconds(Math.ceil(left / 1000));
      if (left > 0 && left <= 120_000 && !warned.current) {
        warned.current = true;
        toast.warning("Faltam até 2 minutos de câmera. A sala poderá continuar com voz e slides.", { id: "war-room-camera-warning" });
      }
    };
    const shutdown = (exhausted: boolean) => {
      const track = localParticipant.getTrackPublication(Track.Source.Camera)?.track;
      track?.stop();
      void (async () => {
        try {
          if (track) await localParticipant.unpublishTrack(track, true);
        } finally {
          await request("stop");
        }
      })().catch(() => {});
      toast.info(exhausted ? "Tempo de câmera encerrado. A sala continua aberta." : "A câmera foi pausada. Você pode ligar novamente.", { id: "war-room-camera-ended" });
    };
    const clock = window.setInterval(tick, 1000);
    const expiry = window.setTimeout(() => shutdown(budget.remainingMs <= budget.leaseMs + 100),
      Math.min(budget.remainingMs, budget.leaseMs));
    const heartbeat = budget.leaseMs > videoMinute
      ? window.setTimeout(() => {
        void request("renew").then(next => {
          if (next.decision !== "active") shutdown(false);
        }).catch(() => shutdown(false));
      }, videoMinute)
      : undefined;
    tick();
    return () => {
      window.clearInterval(clock);
      window.clearTimeout(expiry);
      window.clearTimeout(heartbeat);
    };
  }, [budget, isCameraEnabled, localParticipant, request]);

  const exhausted = budget?.remainingMs === 0 && !isCameraEnabled;
  const label = isCameraEnabled ? "Desligar câmera" : exhausted ? budget?.canExtend ? "Estender tempo de câmera" : "Tempo de câmera esgotado" : "Ligar câmera";
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <button type="button" className={buttonClass} onClick={() => void toggleCamera()}
      disabled={!connected || updating || (exhausted && !budget?.canExtend)}
      aria-label={label} aria-busy={updating}>
      <span className={iconClass}>{isCameraEnabled ? <Video size={19} aria-hidden="true" /> : <VideoOff size={19} aria-hidden="true" />}</span>
      <span className="flex max-w-full items-center justify-center gap-1">
        <span className="min-w-0 truncate">{updating ? "Aguarde…" : exhausted ? budget?.canExtend ? "Estender" : "Tempo esgotado" : "Câmera"}</span>
        {(isCameraEnabled || budget) && <span className="shrink-0 text-[10px] tabular-nums" role="timer" aria-label="Tempo de câmera restante">{clock}</span>}
      </span>
    </button>
  );
}

export function useWarRoomOrganizerCamera(organizerId: string, enabled: boolean) {
  const camera = useTracks(cameraSource).find(({ participant }) => participant.identity === organizerId);
  return enabled && camera?.publication.track && !camera.publication.isMuted ? camera : undefined;
}

export function WarRoomOrganizerCamera({ track }: { track: TrackReference }) {
  return (
    <div role="region" aria-label="Vídeo do organizador" className="aspect-video w-full overflow-hidden rounded-2xl border border-[#3fff8b]/60 bg-black">
      <VideoTrack trackRef={track} autoPlay playsInline muted className="block size-full object-contain" />
    </div>
  );
}


export const roomScreenTrack = "war-room-screen";

export function useWarRoomScreenShare(participant: LocalParticipant, connected: boolean, isScreenShareEnabled: boolean) {
  const [updating, setUpdating] = useState(false);
  const supported = typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getDisplayMedia === "function";
  const sharing = isScreenShareEnabled && participant.getTrackPublication(Track.Source.ScreenShare)?.trackName === roomScreenTrack;

  async function start(activate: (publish: () => Promise<void>) => Promise<void>) {
    if (updating || !supported || !connected || sharing) return;
    setUpdating(true);
    let captured: Awaited<ReturnType<LocalParticipant["createScreenTracks"]>> = [];
    try {
      const CaptureController = (globalThis as typeof globalThis & {
        CaptureController?: new () => { setFocusBehavior?: (behavior: "no-focus-change") => void };
      }).CaptureController;
      const controller = CaptureController ? new CaptureController() : undefined;
      controller?.setFocusBehavior?.("no-focus-change");
      captured = await participant.createScreenTracks({
        audio: false,
        controller,
        contentHint: "detail",
        video: { displaySurface: "window" },
        selfBrowserSurface: "exclude",
        surfaceSwitching: "exclude",
      });
      const [track] = captured;
      if (!track) return;
      await activate(async () => {
        if (track.mediaStreamTrack.readyState === "ended") throw new Error("Captura encerrada");
        await participant.publishTrack(track, { name: roomScreenTrack, source: Track.Source.ScreenShare });
      });
      captured = [];
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "NotAllowedError")) {
        toast.error("Não foi possível compartilhar a tela. Escolha uma aba ou janela e tente novamente.");
      }
    } finally {
      captured.forEach(track => track.stop());
      setUpdating(false);
    }
  }

  async function stop() {
    const publication = participant.getTrackPublication(Track.Source.ScreenShare);
    if (publication?.trackName !== roomScreenTrack || !publication.track) return true;
    if (updating) return false;
    setUpdating(true);
    try {
      publication.track.stop();
      await participant.unpublishTrack(publication.track, true);
      return true;
    } catch {
      toast.error("Não foi possível fechar o compartilhamento de tela. Tente novamente.");
      return false;
    } finally {
      setUpdating(false);
    }
  }
  return { sharing, supported, updating, start, stop };
}

export function WarRoomSharedScreen({ track }: { track: TrackReference }) {
  return (
    <section aria-label="Tela compartilhada" className="mb-3 w-full max-w-4xl shrink-0 overflow-hidden rounded-2xl border border-emerald-400/30 bg-[#101b15]">
      <h2 className="flex items-center gap-2 px-3 py-2 text-sm font-semibold text-emerald-100">
        <Monitor size={17} aria-hidden="true" /> Tela compartilhada
      </h2>
      <div className="relative mx-auto aspect-video w-full max-w-[124dvh] bg-black">
        <VideoTrack trackRef={track} autoPlay playsInline muted className="absolute inset-0 size-full object-contain" />
      </div>
    </section>
  );
}
