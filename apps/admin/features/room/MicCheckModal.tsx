"use client";

import { useEffect, useRef, useState } from "react";
import { Headphones, Mic } from "lucide-react";

interface MicCheckModalProps {
  onClose: () => void;
  microphoneInput?: MediaStreamTrack;
  onRestartWithoutFilters?: () => void;
  restarting: boolean;
}

export const unprocessedMicrophoneConstraints = {
  autoGainControl: false,
  echoCancellation: false,
  noiseSuppression: false,
};

function recordSample(stream: MediaStream, signal: AbortSignal) {
  return new Promise<Blob>((resolve, reject) => {
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    const timer = window.setTimeout(stop, 3000);

    function stop() {
      if (recorder.state !== "inactive") recorder.stop();
    }

    function cleanUp() {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", stop);
    }

    recorder.ondataavailable = event => {
      if (event.data.size) chunks.push(event.data);
    };
    recorder.onstop = () => {
      cleanUp();
      if (signal.aborted) reject(signal.reason);
      else resolve(new Blob(chunks, { type: recorder.mimeType }));
    };
    recorder.onerror = () => {
      cleanUp();
      reject(new Error("recording failed"));
    };
    signal.addEventListener("abort", stop, { once: true });
    try {
      recorder.start();
    } catch (cause) {
      cleanUp();
      reject(cause);
    }
  });
}

export function MicCheckModal({ onClose, microphoneInput, onRestartWithoutFilters, restarting }: MicCheckModalProps) {
  const [phase, setPhase] = useState<"idle" | "starting" | "recording" | "ready">("idle");
  const [clip, setClip] = useState("");
  const [error, setError] = useState("");
  const [signalState, setSignalState] = useState<"unknown" | "silent" | "detected">("unknown");
  const run = useRef<AbortController | null>(null);
  const clipUrl = useRef("");
  const audioRef = useRef<HTMLAudioElement>(null);
  const busy = phase === "starting" || phase === "recording";

  useEffect(() => () => {
    run.current?.abort();
    if (clipUrl.current) URL.revokeObjectURL(clipUrl.current);
  }, []);

  async function testMicrophone() {
    if (run.current || restarting) return;
    const controller = new AbortController();
    run.current = controller;
    const { signal } = controller;
    setError("");
    setSignalState("unknown");
    audioRef.current?.pause();
    if (clipUrl.current) URL.revokeObjectURL(clipUrl.current);
    clipUrl.current = "";
    setClip("");
    setPhase("starting");

    let context: AudioContext | undefined;
    let ownedStream: MediaStream | undefined;
    let meter: number | undefined;
    let measured = false;
    let heard = false;
    try {
      if (typeof MediaRecorder !== "function") {
        setError("O teste de gravação precisa de um navegador compatível.");
        return;
      }
      if (microphoneInput && microphoneInput.readyState !== "live") {
        setError("O microfone perdeu o sinal. Reinicie o microfone e tente novamente.");
        return;
      }
      // Unlock the optional analyser while the tap still counts as user activation.
      try {
        if (typeof AudioContext === "function") {
          context = new AudioContext();
          void context.resume().catch(() => {});
        }
      } catch {
        // Recording still works when the browser cannot create an analyser.
      }
      const stream = microphoneInput
        ? new MediaStream([microphoneInput])
        : await navigator.mediaDevices.getUserMedia({ audio: unprocessedMicrophoneConstraints });
      if (!microphoneInput) ownedStream = stream;
      signal.throwIfAborted();

      if (context) {
        const currentContext = context;
        const analyser = currentContext.createAnalyser();
        const silentOutput = currentContext.createGain();
        silentOutput.gain.value = 0;
        currentContext.createMediaStreamSource(stream).connect(analyser).connect(silentOutput).connect(currentContext.destination);
        const samples = new Float32Array(analyser.fftSize);
        meter = window.setInterval(() => {
          if (currentContext.state !== "running") return;
          measured = true;
          analyser.getFloatTimeDomainData(samples);
          const energy = samples.reduce((sum, value) => sum + value * value, 0) / samples.length;
          if (energy > 0.000004) heard = true;
        }, 80);
      }
      setPhase("recording");
      const recording = await recordSample(stream, signal);
      signal.throwIfAborted();
      if (!recording.size) throw new Error("empty recording");
      clipUrl.current = URL.createObjectURL(recording);
      setClip(clipUrl.current);
      setSignalState(heard ? "detected" : measured ? "silent" : "unknown");
      setPhase("ready");
    } catch (cause) {
      if (signal.aborted) return;
      const name = cause instanceof Error ? cause.name : "";
      setError(name === "NotAllowedError"
        ? "Permita o microfone nas configurações do FéConecta ou do navegador e confira se o acesso ao microfone está ligado no aparelho."
        : name === "NotReadableError" || name === "AbortError"
          ? "O aparelho não liberou o microfone. Encerre outras chamadas ou gravações e tente novamente."
          : name === "NotFoundError"
            ? "Nenhum microfone foi encontrado. Confira o dispositivo de entrada."
            : "Não foi possível gravar o teste. Tente novamente.");
    } finally {
      window.clearInterval(meter);
      ownedStream?.getTracks().forEach(track => track.stop());
      void context?.close().catch(() => {});
      run.current = null;
      if (!signal.aborted) setPhase(current => current === "ready" ? current : "idle");
    }
  }

  async function playRecording() {
    try {
      await audioRef.current?.play();
    } catch {
      setError("O aparelho não conseguiu reproduzir a gravação. Confira a saída de áudio e tente ouvir novamente.");
    }
  }

  return (
    <div className="fixed inset-0 z-[2000] grid place-items-center overflow-y-auto bg-black/90 px-5 py-8 backdrop-blur-xl">
      <section role="dialog" aria-modal="true" aria-labelledby="war-room-mic-test-title"
        className="flex w-full max-w-sm flex-col items-center gap-4 rounded-3xl border border-white/10 bg-[#131313] p-6 text-center text-white">
        <span className="grid size-14 place-items-center rounded-full bg-[#3fff8b]/10 text-[#3fff8b]">
          <Mic size={27} aria-hidden="true" />
        </span>
        <h3 id="war-room-mic-test-title" className="text-lg font-bold">Calibrando Voz</h3>
        <p role="status" className="text-sm text-white/75">
          {phase === "recording" ? "Gravando. Fale agora por três segundos."
            : phase === "starting" ? "Aguardando o microfone…"
            : signalState === "detected" ? "Som detectado. Ouça a gravação."
            : signalState === "silent" ? "O teste não detectou som do microfone."
            : phase === "ready" ? "Gravação pronta. Ouça para conferir o som."
            : "Grave um teste curto para conferir o microfone."}
        </p>
        {error && <p role="alert" className="text-sm text-red-200">{error}</p>}
        <button type="button" onClick={() => void testMicrophone()} disabled={busy || restarting}
          className="min-h-11 w-full rounded-full bg-[#3fff8b] px-4 py-2 text-sm font-bold text-black disabled:opacity-50">
          {phase === "ready" ? "Gravar novamente" : "Gravar teste"}
        </button>
        {clip && <button type="button" onClick={() => void playRecording()}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-white/20 px-4 py-2 text-sm font-semibold">
          <Headphones size={17} aria-hidden="true" /> Ouvir gravação
        </button>}
        {onRestartWithoutFilters && (
          <button type="button" disabled={busy || restarting} onClick={onRestartWithoutFilters}
            className="min-h-11 px-3 text-sm font-semibold text-emerald-200 underline underline-offset-4 disabled:opacity-50">
            Reiniciar microfone sem filtros
          </button>
        )}
        <button type="button" onClick={onClose}
          className="min-h-11 px-4 text-sm font-semibold text-white/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
          Fechar teste
        </button>
        <audio ref={audioRef} src={clip || undefined} />
      </section>
    </div>
  );
}
