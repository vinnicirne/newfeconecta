"use client";

import React, { useState, useEffect, useRef } from "react";
import { Mic, Headphones } from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

interface MicCheckModalProps {
  show: boolean;
  onClose: () => void;
  microphoneInput?: MediaStreamTrack;
  onRestart?: () => void;
  restarting: boolean;
}

export function MicCheckModal({ show, onClose, microphoneInput, onRestart, restarting }: MicCheckModalProps) {
  const [level, setLevel] = useState(0);
  const [isLoopback, setIsLoopback] = useState(false);
  const [error, setError] = useState("");
  const [detected, setDetected] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const contextRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    if (!show) return;
    const audio = audioRef.current;
    let cancelled = false;
    let frame = 0;
    let ownedStream: MediaStream | undefined;
    let context: AudioContext | undefined;
    setError("");
    setLevel(0);
    setDetected(false);
    setIsLoopback(false);

    async function start() {
      try {
        if (microphoneInput && microphoneInput.readyState !== "live") {
          setError("O microfone perdeu o sinal. Reinicie a captura para testar novamente.");
          return;
        }
        const stream = microphoneInput
          ? new MediaStream([microphoneInput])
          : await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!microphoneInput) ownedStream = stream;
        if (cancelled) {
          ownedStream?.getTracks().forEach(track => track.stop());
          return;
        }
        streamRef.current = stream;
        context = new AudioContext();
        contextRef.current = context;
        const analyser = context.createAnalyser();
        context.createMediaStreamSource(stream).connect(analyser);
        await context.resume();
        if (cancelled) return;
        const samples = new Uint8Array(analyser.frequencyBinCount);
        const update = () => {
          analyser.getByteFrequencyData(samples);
          const average = samples.reduce((sum, value) => sum + value, 0) / samples.length;
          setLevel(average);
          if (average > 2) setDetected(true);
          frame = requestAnimationFrame(update);
        };
        update();
      } catch {
        if (!cancelled) setError("Não foi possível testar o microfone. Confira a permissão de áudio.");
      }
    }
    void start();

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      streamRef.current = null;
      contextRef.current = null;
      if (audio) audio.srcObject = null;
      ownedStream?.getTracks().forEach(track => track.stop());
      void context?.close().catch(() => {});
    };
  }, [show, microphoneInput]);

  function toggleLoopback() {
    const audio = audioRef.current;
    if (!audio || !streamRef.current) return;
    if (isLoopback) {
      audio.srcObject = null;
      setIsLoopback(false);
      return;
    }
    void contextRef.current?.resume().catch(() => {});
    audio.srcObject = streamRef.current;
    setIsLoopback(true);
    void audio.play().catch(() => {
      audio.srcObject = null;
      setIsLoopback(false);
    });
  }

  if (!show) return null;

  return (
    <div className="fixed inset-0 z-[2000] bg-black/90 backdrop-blur-xl flex items-center justify-center p-6">
      <div className="w-full max-w-sm bg-[#131313] rounded-[3rem] p-10 flex flex-col items-center gap-6 border border-white/5">
        <div className="w-20 h-20 rounded-full bg-[#3fff8b]/10 flex items-center justify-center border border-[#3fff8b]/20 shadow-[0_0_20px_#3fff8b33]">
          <Mic size={32} className="text-[#3fff8b]" />
        </div>
        <h3 className="text-white font-black uppercase text-[10px] tracking-[0.3em]">Calibrando Voz</h3>
        <div className="w-full h-1 bg-white/5 rounded-full overflow-hidden">
          <motion.div 
            animate={{ width: `${level * 3}%` }} 
            className="h-full bg-[#3fff8b] shadow-[0_0_10px_#3fff8b]" 
          />
        </div>
        {error ? <p role="alert" className="text-center text-sm text-red-200">{error}</p> : (
          <p role="status" className="text-center text-sm text-white/70">
            {detected ? "Som detectado no microfone." : "Fale perto do microfone para testar o som."}
          </p>
        )}
        {onRestart && (
          <button type="button" disabled={restarting} onClick={onRestart}
            className="min-h-11 px-3 text-sm font-semibold text-emerald-200 underline underline-offset-4 disabled:opacity-50">
            Reiniciar microfone
          </button>
        )}
        <button 
          onClick={toggleLoopback}
          disabled={Boolean(error)}
          className={cn(
            "w-full py-4 rounded-full text-[9px] font-black uppercase tracking-widest border transition-all flex items-center justify-center gap-2",
            isLoopback ? "bg-[#3fff8b] border-[#3fff8b] text-black" : "bg-white/5 border-white/10 text-white/50"
          )}
        >
          {isLoopback ? "Escutando Retorno" : "Testar Retorno"} <Headphones size={14} />
        </button>
        <button 
          onClick={onClose} 
          className="w-full py-4.5 bg-[#3fff8b] text-black rounded-full font-black text-[10px] uppercase shadow-2xl"
        >
          Está ok!
        </button>
        <audio ref={audioRef} autoPlay className="hidden" />
      </div>
    </div>
  );
}
