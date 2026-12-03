"use client";

import React, { useState, useEffect, useRef } from "react";
import { X, Send, Paperclip, FileIcon } from "lucide-react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import moment from "moment";

interface ChatOverlayProps {
  show: boolean;
  onClose: () => void;
  messages: any[];
  onSendMessage: (content: string, file?: File) => Promise<boolean>;
}

export function ChatOverlay({ show, onClose, messages, onSendMessage }: ChatOverlayProps) {
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (endRef.current) endRef.current.scrollIntoView({ behavior: 'smooth' });
  }, [messages, show]);

  const send = async (content: string, file?: File) => {
    if (sending || (!content.trim() && !file)) return;
    setSending(true);
    try {
      if (await onSendMessage(content.trim(), file) && !file) {
        setInput(current => current === content ? "" : current);
      }
    } finally {
      setSending(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void send("", file);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <DialogPrimitive.Root open={show} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPrimitive.Portal>
    <DialogPrimitive.Overlay className="fixed inset-0 z-[1000] bg-black/90 backdrop-blur-xl" />
    <DialogPrimitive.Content aria-describedby={undefined} className="fixed inset-0 z-[1001] flex min-h-0 flex-col pt-[max(env(safe-area-inset-top),1rem)] text-white focus:outline-none">
      <div className="flex items-center justify-between px-8 py-4 border-b border-white/5">
        <DialogPrimitive.Title className="font-black uppercase text-[10px] tracking-[0.3em]">Mensagens da sala</DialogPrimitive.Title>
        <DialogPrimitive.Close asChild>
          <button type="button" aria-label="Fechar mensagens" className="size-10 rounded-full bg-white/5 flex items-center justify-center hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3fff8b]">
            <X size={20} aria-hidden="true" />
          </button>
        </DialogPrimitive.Close>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-6 no-scrollbar">
        {messages.map(m => (
          <div key={m.id} className="flex items-start gap-4">
            <div className="size-9 rounded-full border border-white/10 overflow-hidden bg-zinc-800 flex items-center justify-center shrink-0">
              {m.avatar_url ? (
                <img src={m.avatar_url} className="w-full h-full object-cover" alt="" />
              ) : (
                <span className="text-white font-bold text-xs uppercase">
                  {(m.user_name || "I")[0]}
                </span>
              )}
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between mb-1">
                <p className="text-[11px] font-bold text-[#3fff8b]/80">{m.user_name}</p>
                <p className="text-[9px] text-white/30 uppercase font-bold">{moment(m.created_at).format('HH:mm')}</p>
              </div>
              <div className="space-y-2">
                {m.content && (
                  <p className="text-sm text-white leading-relaxed bg-white/5 p-4 rounded-2xl rounded-tl-none border border-white/5">
                    {m.content}
                  </p>
                )}
                {m.media_url && (
                    <div className="max-w-[80%] rounded-2xl overflow-hidden border border-white/10 shadow-2xl">
                        {m.media_url.match(/\.(jpg|jpeg|png|gif|webp)$/i) ? (
                            <img src={m.media_url} width={640} height={480} className="w-full h-auto object-cover" alt="Imagem enviada na conversa" loading="lazy" />
                        ) : (
                            <a href={m.media_url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 p-4 bg-white/5 hover:bg-white/10 text-white text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3fff8b]">
                                <FileIcon size={16} className="text-primary" aria-hidden="true" /> Ver Arquivo Anexo
                            </a>
                        )}
                    </div>
                )}
              </div>
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <div className="shrink-0 border-t border-white/10 bg-[#111] px-4 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)]">
        <form onSubmit={event => { event.preventDefault(); void send(input); }} className="mx-auto flex max-w-2xl items-center gap-2">
          <input 
            type="file" 
            aria-label="Anexar imagem ou arquivo"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            ref={fileInputRef} 
            onChange={handleFileChange} 
            className="hidden" 
          />
          <button 
            type="button"
            aria-label="Anexar imagem ou arquivo"
            onClick={() => fileInputRef.current?.click()}
            disabled={sending}
            className="grid size-11 shrink-0 place-items-center rounded-xl border border-white/10 bg-zinc-900 text-emerald-300 hover:bg-zinc-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300 disabled:opacity-50"
          >
            <Paperclip size={20} />
          </button>
            <input
              aria-label="Mensagem para a sala"
              autoComplete="off"
              name="room_message"
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Escreva sua intercessão…"
                className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/15 bg-zinc-900 px-3 py-2 text-base text-white placeholder:text-zinc-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
            />
            <button
                type="submit"
                aria-label={sending ? "Enviando mensagem" : "Enviar mensagem"}
                disabled={sending || !input.trim()}
                className="grid size-11 shrink-0 place-items-center rounded-xl bg-emerald-300 text-zinc-950 hover:bg-emerald-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 disabled:bg-zinc-800 disabled:text-zinc-400"
            >
                <Send size={16} aria-hidden="true" />
            </button>
        </form>
      </div>
    </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
