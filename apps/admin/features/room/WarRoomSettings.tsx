"use client";

import React, { useState } from "react";
import { 
  X, Mic, MicOff, Hand, UserPlus, Search, Link, Check
} from "lucide-react";
import { motion } from "framer-motion";
import * as Dialog from "@radix-ui/react-dialog";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import RoomCoverSettings from "./RoomCoverSettings";

interface WarRoomSettingsProps {
  show: boolean;
  onClose: () => void;
  roomId: string;
  dbParticipants: any[];
  liveParticipants: any[];
  creatorId: string;
  viewerId: string;
  isPrivate: boolean;
  pendingRequests: any[];
  onApprove: (r: any) => void;
  onDeny: (id: string) => void;
  coverSettings?: {
    creatorId: string;
    currentPath: string | null;
    onSaved: (path: string) => void;
  };
}

export function WarRoomSettings({ 
  show, 
  onClose, 
  roomId, 
  dbParticipants, 
  liveParticipants, 
  creatorId,
  viewerId,
  isPrivate,
  pendingRequests, 
  onApprove, 
  onDeny, 
  coverSettings,
}: WarRoomSettingsProps) {
  const [tab, setTab] = useState<'invite' | 'users' | 'requests'>('users');
  const [s, setS] = useState("");
  const [res, setRes] = useState<any[]>([]);
  const canManage = creatorId === viewerId;
  const inviteLink = `${typeof window !== 'undefined' ? window.location.origin : ''}/room/${roomId}`;

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteLink);
      toast.success("Link copiado.");
    } catch {
      toast.error("Não foi possível copiar o link.");
    }
  };

  const handleSearch = async () => {
    if (s.length > 2) {
      const { data, error } = await supabase.from('profiles').select('id, username, avatar_url').ilike('username', `%${s.trim().replace(/^@/, '')}%`).limit(5);
      if (error) toast.error("Não foi possível pesquisar os perfis.");
      setRes(data || []);
    }
  };

  const updateRole = async (userId: string, newRole: string) => {
    const { error } = await supabase.from('participants').update({ role: newRole }).eq('user_id', userId).eq('room_id', roomId);
    if (error) toast.error("Não foi possível atualizar a permissão.");
    else toast.success("Permissão atualizada.");
  };

  const allowSpeakers = async () => {
    const { error } = await supabase.from('participants').update({ role: 'speaker' }).eq('room_id', roomId).eq('role', 'listener');
    if (error) toast.error("Não foi possível liberar a palavra.");
    else toast.success("Os ouvintes agora podem ativar o microfone.");
  };

  const disableSpeakers = async () => {
    const { error } = await supabase.from('participants').update({ role: 'listener' }).eq('room_id', roomId).eq('role', 'speaker');
    if (error) toast.error("Não foi possível retirar a palavra.");
    else toast.info("A palavra foi retirada dos intercessores.");
  };

  if (!show) return null;

  return (
    <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[1000] bg-black/80" />
      <Dialog.Content aria-describedby={undefined}
        className="fixed left-1/2 top-1/2 z-[1001] flex max-h-[85dvh] w-[calc(100%_-_1.5rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0e0e0e] text-white shadow-2xl"
      >
        <div className="px-8 pt-8 pb-4 flex items-center justify-between">
          <Dialog.Title className="text-base font-semibold text-white">Participantes</Dialog.Title>
          <Dialog.Close type="button" aria-label="Fechar participantes" className="size-11 rounded-full bg-white/5 flex items-center justify-center hover:bg-white/10 transition-colors">
            <X size={18} className="text-white" />
          </Dialog.Close>
        </div>

        <div className="flex px-8 gap-6 border-b border-white/5">
          <button onClick={() => setTab('users')} className={cn("pb-4 text-[10px] font-black uppercase tracking-widest transition-all relative", tab === 'users' ? "text-[#3fff8b]" : "text-white/40")}>
            Membros ({dbParticipants.length})
            {tab === 'users' && <motion.div layoutId="tab" className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#3fff8b]" />}
          </button>
          {canManage && (
            <button onClick={() => setTab('requests')} className={cn("pb-4 text-[10px] font-black uppercase tracking-widest transition-all relative", tab === 'requests' ? "text-[#3fff8b]" : "text-white/40")}>
              Pedidos ({pendingRequests.length})
              {tab === 'requests' && <motion.div layoutId="tab" className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#3fff8b]" />}
              {pendingRequests.length > 0 && <div className="absolute top-0 -right-2 size-1.5 bg-red-500 rounded-full animate-pulse" />}
            </button>
          )}
          <button onClick={() => setTab('invite')} className={cn("pb-4 text-[10px] font-black uppercase tracking-widest transition-all relative", tab === 'invite' ? "text-[#3fff8b]" : "text-white/40")}>
            {canManage ? "Convidar" : "Link da sala"}
            {tab === 'invite' && <motion.div layoutId="tab" className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#3fff8b]" />}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4 no-scrollbar">
          {tab === 'users' && (
            <>
              {coverSettings && <RoomCoverSettings roomId={roomId} {...coverSettings} />}
              {canManage && (
                <div className="flex gap-2 mb-6 p-1 bg-white/5 rounded-3xl border border-white/5">
                  <button type="button" onClick={allowSpeakers} className="min-h-11 flex-1 rounded-xl px-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-400/10">
                    Liberar fala dos ouvintes
                  </button>
                  <button type="button" onClick={disableSpeakers} className="min-h-11 flex-1 rounded-xl px-2 text-xs font-semibold text-zinc-200 hover:bg-red-500/10">
                    Retirar fala dos intercessores
                  </button>
                </div>
              )}

              {dbParticipants.map((p) => {
                const profile = Array.isArray(p.profiles) ? p.profiles[0] : p.profiles;
                const isOnline = liveParticipants.some(lp => lp.identity === p.user_id);
                return (
                  <div key={p.id} className="flex items-center justify-between group bg-white/5 p-4 rounded-3xl border border-white/5">
                    <div className="flex items-center gap-3">
                      <div className="relative">
                        <div className="size-10 rounded-full overflow-hidden bg-zinc-800 flex items-center justify-center border border-white/10 shrink-0">
                          {profile?.avatar_url ? (
                            <img src={profile.avatar_url} className="w-full h-full object-cover" alt="" />
                          ) : (
                            <span className="text-white font-bold text-xs uppercase">
                              {(profile?.full_name || "U")[0]}
                            </span>
                          )}
                        </div>
                        {isOnline && <div className="absolute -bottom-0.5 -right-0.5 size-3 bg-[#3fff8b] rounded-full border-2 border-[#131313]" />}
                      </div>
                      <div>
                        <p className="text-[11px] font-bold text-white">{profile?.full_name}</p>
                        <p className="text-xs text-zinc-400">{p.role === "creator" ? "Anfitrião" : p.role === "admin" ? "Moderador" : p.role === "speaker" ? "Intercessor" : "Ouvinte"}</p>
                      </div>
                    </div>

                    {canManage && p.user_id !== creatorId && p.role !== 'admin' && (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => updateRole(p.user_id, p.role === 'speaker' ? 'listener' : 'speaker')}
                          className={cn(
                            "p-2.5 rounded-full transition-all",
                            (p.role === 'admin' || p.role === 'speaker')
                              ? "bg-[#3fff8b]/20 text-[#3fff8b] hover:bg-red-500/20 hover:text-red-500"
                              : "bg-white/5 text-white/30 hover:bg-[#3fff8b]/20 hover:text-[#3fff8b]"
                          )}
                          aria-label={p.role === 'speaker' ? "Retirar permissão de fala" : "Liberar permissão de fala"}
                        >
                          {(p.role === 'admin' || p.role === 'speaker') ? <Mic size={16} /> : <MicOff size={16} />}
                        </button>

                      </div>
                    )}
                  </div>
                );
              })}
            </>
          )}

          {tab === 'requests' && canManage && (
            <div className="space-y-4 py-4">
              {pendingRequests.length === 0 ? (
                <div className="text-center py-20 opacity-20">
                  <Hand size={40} className="mx-auto mb-4" />
                  <p className="text-[10px] font-black uppercase tracking-widest">Ninguém na fila ainda</p>
                </div>
              ) : (
                pendingRequests.map((r) => {
                  const profile = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles;
                  return (
                    <div key={r.id} className="flex items-center justify-between bg-white/5 p-4 rounded-3xl border border-white/5">
                      <div className="flex items-center gap-3">
                        <div className="size-10 rounded-full border border-white/10 overflow-hidden bg-zinc-800 flex items-center justify-center shrink-0">
                          {profile?.avatar_url ? (
                            <img src={profile.avatar_url} className="w-full h-full object-cover" alt="" />
                          ) : (
                            <span className="text-white font-bold text-xs uppercase">
                              {(profile?.full_name || "I")[0]}
                            </span>
                          )}
                        </div>
                        <div>
                          <p className="text-[11px] font-bold text-white">{profile?.full_name}</p>
                          <p className="text-[9px] text-[#3fff8b]/60 font-black uppercase tracking-widest">Pedindo para falar</p>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button type="button" aria-label="Recusar pedido" onClick={() => onDeny(r.id)} className="p-3 rounded-full bg-white/5 text-zinc-200 hover:bg-red-500/10 hover:text-red-300 transition-all">
                          <X size={16} />
                        </button>
                        <button type="button" aria-label="Aprovar pedido" onClick={() => onApprove(r)} className="p-3 rounded-full bg-[#3fff8b]/10 text-[#3fff8b] hover:bg-[#3fff8b] hover:text-black transition-all">
                          <Check size={16} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'invite' && (
            <div className="space-y-6">
              {canManage && (
              <>
              <div className="relative group">
                <input
                  aria-label="Pesquisar usuário"
                  value={s}
                  onChange={e => setS(e.target.value)}
                  onKeyUp={e => e.key === 'Enter' && handleSearch()}
                  placeholder="Pesquisar @username para convidar..."
                  className="w-full bg-white/5 border border-white/5 focus:border-[#3fff8b]/30 rounded-2xl py-4 px-6 text-xs text-white placeholder:text-white/20 outline-none transition-all"
                />
                <button type="button" aria-label="Pesquisar" onClick={handleSearch} className="absolute right-2 top-1.5 p-2.5 bg-[#3fff8b] text-[#0e0e0e] rounded-xl shadow-lg active:scale-90 transition-all">
                  <Search size={18} />
                </button>
              </div>

              <div className="space-y-3">
                {res.map(u => (
                  <div key={u.id} className="flex items-center justify-between p-4 bg-white/5 rounded-3xl border border-white/5 hover:border-[#3fff8b]/20 transition-all group">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-2xl border border-white/10 overflow-hidden bg-zinc-800 flex items-center justify-center shrink-0">
                        {u.avatar_url ? (
                          <img src={u.avatar_url} className="w-full h-full object-cover" alt="" />
                        ) : (
                          <span className="text-white font-bold text-xs uppercase">
                            {(u.username || "U")[0]}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-black uppercase tracking-widest">@{u.username}</p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Autorizar entrada de ${u.username}`}
                      disabled={dbParticipants.some(participant => participant.user_id === u.id)}
                      onClick={async () => {
                        const { error } = await supabase.from('participants').insert({ room_id: roomId, user_id: u.id, role: 'listener' });
                        if (error) toast.error("Não foi possível autorizar a entrada.");
                        else toast.success(`Entrada de ${u.username} autorizada. Compartilhe o link da sala.`);
                      }}
                      className="p-3 bg-white/5 text-[#3fff8b] hover:bg-[#3fff8b] hover:text-[#0e0e0e] rounded-2xl border border-[#3fff8b]/20 transition-colors disabled:opacity-40"
                    >
                      <UserPlus size={18} />
                    </button>
                  </div>
                ))}
              </div>
              </>
              )}

              <div className="flex flex-col items-center justify-center py-6 text-center gap-4 bg-white/5 rounded-3xl p-6 border border-white/5">
                <div className="size-12 rounded-full bg-[#3fff8b]/10 flex items-center justify-center border border-[#3fff8b]/20">
                  <Link size={20} className="text-[#3fff8b]" />
                </div>
                <div className="max-w-[240px]">
                  <p className="mb-1 text-sm font-semibold text-white">Link da sala</p>
                  {isPrivate && <p className="text-xs leading-relaxed text-zinc-300">Somente pessoas autorizadas podem entrar.</p>}
                </div>
                <button
                  onClick={copyInvite}
                  className="w-full py-3.5 bg-[#3fff8b] text-[#0e0e0e] rounded-full font-black text-[10px] uppercase tracking-widest shadow-xl"
                >
                  Copiar Link
                </button>
              </div>
            </div>
          )}
        </div>
      </Dialog.Content>
    </Dialog.Portal>
    </Dialog.Root>
  );
}
