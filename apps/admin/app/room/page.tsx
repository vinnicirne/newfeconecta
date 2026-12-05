"use client";

import React, { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Mic, Plus, Users, Clock, ArrowRight, RefreshCw, X, Lock, Check, Search, Loader2, CalendarClock } from "lucide-react";
import { motion } from "framer-motion";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { VerificationModal } from "@/components/profile/VerificationModal";
import useSWR from 'swr';
import { NotificationService } from "@/lib/notifications";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import RoomCoverInput from "@/features/room/RoomCoverInput";
import RoomCoverImage from "@/features/room/RoomCoverImage";
import { removeRoomCover, uploadRoomCover } from "@/features/room/roomCoverStorage";
import { formatWarRoomDate, warRoomEndTime, warRoomListKey, warRoomPhase, warRoomStart, type WarRoomTiming } from "@/lib/war-room-schedule";

const DURATIONS = [
  { label: "15 min", value: 15 },
  { label: "30 min", value: 30 },
  { label: "1 hora", value: 60 },
  { label: "3 horas", value: 180 },
  { label: "6 horas", value: 360 },
  { label: "24 horas", value: 1440 },
];

const ROOM_VISIBILITIES = [
  { value: "public", label: "Pública", description: "Qualquer pessoa da comunidade pode entrar.", icon: Users },
  { value: "private", label: "Privada", description: "Só você e as pessoas que convidar podem entrar.", icon: Lock },
] as const;

const roomControlFocus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 dark:focus-visible:ring-emerald-400 dark:focus-visible:ring-offset-[#111111]";
const roomPrimaryButton = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 dark:bg-emerald-400 dark:text-emerald-950 dark:hover:bg-emerald-300";
const roomInput = "w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-3 text-base text-zinc-950 placeholder:text-zinc-500 disabled:opacity-60 dark:border-white/20 dark:bg-white/5 dark:text-white dark:placeholder:text-zinc-400";

function normalizeInviteSearch(term: string) {
  return term.trim().replace(/^@/, "").replace(/[^\w\u00C0-\u024F.@ -]/g, "").trim();
}

type RoomCapacityError = { availableAt: number | null };

function readRoomCapacityError(error: unknown): RoomCapacityError | null {
  if (!error || typeof error !== "object" || !("message" in error) || error.message !== "WAR_ROOM_CAPACITY_REACHED") {
    return null;
  }

  if ("details" in error && typeof error.details === "string") {
    try {
      const { available_at } = JSON.parse(error.details) ?? {};
      const availableAt = typeof available_at === "string" ? Date.parse(available_at) : NaN;
      if (Number.isFinite(availableAt)) return { availableAt };
    } catch {
      // The availability message can still be shown without an estimate.
    }
  }

  return { availableAt: null };
}

function RoomCapacityNotice({ availableAt, now }: RoomCapacityError & { now: number }) {
  const remainingMinutes = availableAt === null ? null : Math.max(0, Math.ceil((availableAt - now) / 60_000));
  const wait = remainingMinutes === null
    ? null
    : remainingMinutes >= 60 ? `${Math.floor(remainingMinutes / 60)}h ${remainingMinutes % 60}min` : `${remainingMinutes} min`;

  return (
    <div className="mb-3 flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-950 dark:border-amber-600/50 dark:bg-amber-950/40 dark:text-amber-100">
      <Clock size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div>
        <p role="alert" className="font-semibold">Limite de salas simultâneas atingido.</p>
        <p className="mt-0.5">
          {availableAt === null ? "Aguarde o encerramento de uma sala e tente novamente." : (
            <>
              Próxima vaga prevista para <time dateTime={new Date(availableAt).toISOString()}>{formatWarRoomDate(new Date(availableAt).toISOString())}</time>.
              {remainingMinutes === 0 ? " Tente abrir a sala novamente." : ` Falta aproximadamente ${wait}.`}
            </>
          )}
        </p>
      </div>
    </div>
  );
}

function RoomTimer({ room }: { room: WarRoomTiming }) {
  const [timeLeft, setTimeLeft] = useState("");
  const endTime = warRoomEndTime(room);

  useEffect(() => {
    const tick = () => {
      const diff = Math.max(0, endTime - Date.now());
      if (diff <= 0) {
        setTimeLeft("00:00");
        return;
      }
      const totalSeconds = Math.floor(diff / 1000);
      const hours = Math.floor(totalSeconds / 3600);
      const mins = Math.floor((totalSeconds % 3600) / 60);
      const secs = totalSeconds % 60;
      const twoDigits = (value: number) => String(value).padStart(2, '0');
      setTimeLeft(hours > 0 ? `${twoDigits(hours)}:${twoDigits(mins)}:${twoDigits(secs)}` : `${twoDigits(mins)}:${twoDigits(secs)}`);
    };

    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [endTime]);

  return (
    <div className="flex items-center gap-1 text-[10px] text-orange-500 font-black uppercase ml-2" aria-label={`Tempo restante ${timeLeft}`}>
      <Clock size={12} aria-hidden="true" />
      <span aria-hidden="true">{timeLeft}</span>
    </div>
  );
}

export default function RoomsListPage() {
  const [now, setNow] = useState(Date.now);
  const [viewerId, setViewerId] = useState<string | null | undefined>(undefined);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [newRoomName, setNewRoomName] = useState("");
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [selectedDuration, setSelectedDuration] = useState(15);
  const [isScheduling, setIsScheduling] = useState(false);
  const [scheduledStart, setScheduledStart] = useState("");
  const [visibility, setVisibility] = useState("public");
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);
  const [searchUser, setSearchUser] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [invitedUsers, setInvitedUsers] = useState<any[]>([]);
  const [isCreatingRoom, setIsCreatingRoom] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [createError, setCreateError] = useState<string | RoomCapacityError>("");
  const textCreateError = typeof createError === "string" ? createError : "";
  const creatingRoomRef = useRef(false);
  const createRoomTitleRef = useRef<HTMLHeadingElement>(null);
  const roomNameRef = useRef<HTMLInputElement>(null);
  const scheduleInputRef = useRef<HTMLInputElement>(null);
  const inviteSearchRef = useRef<HTMLInputElement>(null);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchSequenceRef = useRef(0);
  const router = useRouter();

  useEffect(() => {
    init();
  }, []);

  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(clock);
  }, []);

  // 1. Motor de Salas Unificado via SWR (Cache & Realtime)
  const fetcher = async () => {
    let query = supabase
      .from('rooms')
      .select('id, name, created_at, scheduled_at, duration_minutes, status, cover_path, profiles:creator_id(full_name, avatar_url)')
      .eq('status', 'active');
    if (!viewerId) query = query.eq('visibility', 'public');

    const { data, error } = await query.order('created_at', { ascending: false });
    if (error) throw error;

    return (data || []).filter(room => warRoomPhase(room) !== "ended");
  };

  const { data: swrRooms, error: roomsError, mutate } = useSWR(viewerId === undefined ? null : warRoomListKey(viewerId), fetcher, {
    revalidateOnFocus: true,
    refreshInterval: 30000 // Revalidação leve a cada 30s (backup do realtime)
  });

  const loading = viewerId === undefined || (!swrRooms && !roomsError);
  const listedRooms = (swrRooms ?? []).filter(room => warRoomPhase(room, now) !== "ended");
  const rooms = [
    ...listedRooms.filter(room => warRoomPhase(room, now) === "live"),
    ...listedRooms.filter(room => warRoomPhase(room, now) === "scheduled")
      .sort((first, second) => Date.parse(warRoomStart(first)) - Date.parse(warRoomStart(second))),
  ];

  useEffect(() => {
    if (viewerId === undefined) return;
    // 2. Realtime Cirúrgico: Ouve apenas mudanças vitais
    const channel = supabase
      .channel('war-room-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms' }, () => { void mutate(); })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [mutate, viewerId]);

  const init = async () => {
    try {
      const { data: { user: authUser }, error } = await supabase.auth.getUser();
      if (error) throw error;
      setViewerId(authUser?.id ?? null);
      if (authUser) {
        const { data: profile, error: profileError } = await supabase.from('profiles').select('*').eq('id', authUser.id).single();
        if (profileError) throw profileError;
        setCurrentUser(profile);
      }
    } catch {
      setViewerId(null);
      toast.error('Não foi possível carregar sua conta. Tente atualizar a página.');
    }
  };

  const searchProfiles = (term: string) => {
    const searchSequence = ++searchSequenceRef.current;
    setSearchUser(term);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    const safeTerm = normalizeInviteSearch(term);
    setSearchResults([]);
    setSearchError(false);
    setIsSearching(safeTerm.length >= 2);
    if (safeTerm.length < 2) return;

    searchTimeoutRef.current = setTimeout(async () => {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('id, full_name, username, avatar_url')
          .or(`username.ilike.%${safeTerm}%,full_name.ilike.%${safeTerm}%`)
          .limit(5);
        if (error) throw error;
        if (searchSequence === searchSequenceRef.current) setSearchResults(data || []);
      } catch {
        if (searchSequence === searchSequenceRef.current) {
          setSearchError(true);
          toast.error('Não foi possível buscar pessoas. Tente novamente.');
        }
      } finally {
        if (searchSequence === searchSequenceRef.current) setIsSearching(false);
      }
    }, 250);
  };

  useEffect(() => () => {
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
  }, []);

  const toggleInvite = (user: any) => {
    searchSequenceRef.current += 1;
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    setIsSearching(false);
    setSearchError(false);
    if (invitedUsers.find(u => u.id === user.id)) {
      setInvitedUsers(prev => prev.filter(u => u.id !== user.id));
    } else {
      setInvitedUsers(prev => [...prev, user]);
    }
    setSearchUser("");
    setSearchResults([]);
    inviteSearchRef.current?.focus();
  };

  const maxDuration = !currentUser?.is_verified ? 15 : currentUser.verification_label === "Membro" ? 30 : 1440;
  const selectedDurationLocked = selectedDuration > maxDuration;
  const inviteSearchMessage = isSearching
    ? "Buscando pessoas…"
    : searchError
      ? "Falha na busca. Edite o termo para tentar novamente."
      : searchResults.length === 0 && searchUser.trim()
        ? normalizeInviteSearch(searchUser).length < 2 ? "Digite pelo menos dois caracteres." : "Nenhuma pessoa encontrada."
        : "";

  const handleCreateRoom = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (creatingRoomRef.current || selectedDurationLocked) return;

    const roomName = newRoomName.trim();
    if (!roomName) {
      setCreateError("Informe o assunto da oração para criar a sala.");
      roomNameRef.current?.focus();
      return;
    }

    if (!currentUser) {
      setCreateError("Entre na sua conta para criar uma sala.");
      return;
    }

    const scheduledAt = isScheduling ? new Date(scheduledStart) : null;
    if (scheduledAt && !(scheduledAt.getTime() > Date.now())) {
      setCreateError("Escolha uma data e um horário futuros para a reunião.");
      scheduleInputRef.current?.focus();
      return;
    }

    setCreateError("");
    creatingRoomRef.current = true;
    setIsCreatingRoom(true);
    let coverPath: string | undefined;
    let roomCreated = false;
    try {
      if (coverFile) coverPath = await uploadRoomCover(coverFile, currentUser.id);
      let invitationWarning = '';
      const { data, error } = await supabase
        .from('rooms')
        .insert({
          name: roomName,
          creator_id: currentUser.id,
          status: 'active',
          duration_minutes: selectedDuration,
          visibility,
          ...(scheduledAt && { scheduled_at: scheduledAt.toISOString() }),
          ...(coverPath && { cover_path: coverPath }),
        })
        .select()
        .single();
      
      if (error) throw error;
      roomCreated = true;

      if (visibility === 'private' && invitedUsers.length > 0) {
        const { error: inviteError } = await supabase.rpc('invite_war_room_participants', {
          p_room_id: data.id,
          p_user_ids: invitedUsers.map(user => user.id),
        });
        if (inviteError) invitationWarning = 'A sala foi criada, mas não foi possível enviar os convites.';
      }
      
      // Notificação global inteligente
      if (visibility === 'public' && !scheduledAt) {
        // Dispara de forma assíncrona para não travar a UI
        const authorName = currentUser?.user_metadata?.full_name || currentUser?.full_name || currentUser?.username || 'Um membro';
        NotificationService.notifyNetwork(
          currentUser.id, 
          'new_room', 
          data.id, 
          `${authorName} abriu uma nova Sala de Guerra: ${roomName}`,
          true // FORCE BROADCAST: Salas públicas devem notificar toda a rede independentemente do número de usuários
        ).catch(console.error);
      }

      toast.success(scheduledAt ? "Sala de Guerra agendada!" : "Sala de Guerra criada!");
      if (invitationWarning) toast.warning(invitationWarning);
      setCoverFile(null);
      setIsCreating(false);
      setIsScheduling(false);
      setScheduledStart("");
      if (scheduledAt) {
        setNewRoomName("");
        setInvitedUsers([]);
        const scheduledRoom = { ...data, profiles: { full_name: currentUser.full_name, avatar_url: currentUser.avatar_url } };
        void mutate(rooms => [scheduledRoom, ...(rooms ?? []).filter(room => room.id !== data.id)]);
      } else {
        router.push(`/room/${data.id}`);
      }
    } catch (error) {
      if (coverPath && !roomCreated) await removeRoomCover(coverPath);
      const capacityError = readRoomCapacityError(error);
      if (capacityError) {
        setNow(Date.now());
        setCreateError(capacityError);
        return;
      }
      const message = error instanceof Error && coverFile && !coverPath
        ? error.message
        : "Não foi possível criar a sala. Tente novamente.";
      setCreateError(message);
      toast.error(message);
    } finally {
      creatingRoomRef.current = false;
      setIsCreatingRoom(false);
    }
  };

  return (
    <DialogPrimitive.Root
      open={isCreating && !isVerifyModalOpen}
      onOpenChange={(open) => {
        if (isCreatingRoom) return;
        setCreateError("");
        if (!open) setCoverFile(null);
        setIsCreating(open);
      }}
    >
      <main className="mx-auto min-h-screen max-w-3xl bg-white px-4 pt-[calc(env(safe-area-inset-top)+24px)] pb-[calc(env(safe-area-inset-bottom)+96px)] sm:px-6 dark:bg-[#0c0c0c]">
        <header className="rounded-3xl border border-emerald-900/10 bg-gradient-to-b from-emerald-50 to-white px-5 py-7 text-center sm:px-9 sm:py-9 dark:border-emerald-300/15 dark:from-emerald-950/50 dark:to-[#111111]">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300">
            <Mic size={23} aria-hidden="true" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-zinc-950 dark:text-white">Salas de Guerra</h1>
          <div className="mx-auto mt-5 max-w-md">
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">Como criar uma sala</h2>
            <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
              Informe o assunto da oração, escolha a duração e defina quem pode entrar.
            </p>
          </div>

          <DialogPrimitive.Trigger asChild>
            <button type="button" className={cn(roomPrimaryButton, roomControlFocus, "mt-6")}>
              <Plus size={19} aria-hidden="true" />
              Criar sala de guerra
            </button>
          </DialogPrimitive.Trigger>
        </header>

        <section className="mt-8" aria-labelledby="active-rooms-title">
          <h2 id="active-rooms-title" className="mb-4 text-lg font-semibold text-zinc-950 dark:text-white">Salas ao vivo e agendadas</h2>
          {loading ? (
            <div className="flex justify-center py-20" role="status" aria-live="polite">
              <RefreshCw className="animate-spin text-whatsapp-teal" />
              <span className="sr-only">Carregando salas…</span>
            </div>
          ) : roomsError && !swrRooms ? (
            <div className="rounded-3xl border border-red-500/20 bg-red-500/5 p-6 text-center" role="alert">
              <p className="text-sm font-semibold text-gray-800 dark:text-white">Não foi possível carregar as salas.</p>
              <button type="button" onClick={() => void mutate()} className="mt-4 rounded-xl bg-whatsapp-teal px-4 py-2 text-xs font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-whatsapp-teal focus-visible:ring-offset-2">Tentar novamente</button>
            </div>
          ) : (
            <div className="space-y-4">
              {rooms.length === 0 && (
                <div className="rounded-2xl border border-dashed border-zinc-300 px-5 py-9 text-center dark:border-white/20">
                  <Mic size={24} className="mx-auto mb-3 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                  <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Nenhuma sala ao vivo ou agendada.</p>
                </div>
              )}

              {rooms.map(room => {
                const scheduled = warRoomPhase(room, now) === "scheduled";
                const profile = Array.isArray(room.profiles) ? room.profiles[0] : room.profiles;
                return (
                  <motion.button
                    type="button"
                    key={room.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    onClick={() => router.push(`/room/${room.id}`)}
                    aria-label={scheduled ? `Ver agendamento de ${room.name}` : `Entrar na sala ${room.name}, liderada por ${profile?.full_name || 'membro'}`}
                    className="group w-full overflow-hidden rounded-3xl border border-gray-100 bg-gray-50 text-left transition-colors hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-whatsapp-teal dark:border-white/5 dark:bg-white/5 dark:hover:bg-white/10"
                  >
                    <RoomCoverImage path={room.cover_path} viewerId={viewerId ?? null} className="aspect-[3/1] max-h-52 w-full object-cover" />
                    <div className="flex items-center gap-4 p-4">
                      <div className="relative shrink-0">
                        <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl overflow-hidden bg-zinc-800 flex items-center justify-center">
                          {profile?.avatar_url ? (
                            <img src={profile.avatar_url} className="w-full h-full object-cover" alt="" />
                          ) : (
                            <span className="text-white font-bold text-lg uppercase">
                              {(profile?.full_name || room.name || "R")[0]}
                            </span>
                          )}
                        </div>
                        {!scheduled && <div className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 rounded-full border-2 border-white dark:border-[#0c0c0c] animate-pulse" />}
                      </div>

                      <div className="min-w-0 flex-1">
                        <h3 className="font-bold text-gray-900 dark:text-white truncate">{room.name}</h3>
                        <p className="text-[10px] text-gray-500 font-bold uppercase tracking-tighter mt-0.5">Liderado por {profile?.full_name || 'membro FéConecta'}</p>
                        {scheduled ? (
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900 dark:bg-amber-400/15 dark:text-amber-200">
                              <CalendarClock size={14} aria-hidden="true" /> Agendada
                            </span>
                            <time dateTime={warRoomStart(room)} className="text-xs font-medium text-zinc-700 dark:text-zinc-200">
                              {formatWarRoomDate(warRoomStart(room))}
                            </time>
                          </div>
                        ) : (
                          <div className="flex items-center gap-3 mt-2">
                            <div className="flex items-center gap-1 text-[10px] text-whatsapp-teal font-black uppercase">
                              <Users size={12} aria-hidden="true" />
                              <span>Entrar na Sala</span>
                            </div>
                            <RoomTimer room={room} />
                          </div>
                        )}
                      </div>

                      <div className="w-10 h-10 shrink-0 rounded-xl bg-whatsapp-teal/10 flex items-center justify-center group-hover:bg-whatsapp-teal transition-colors">
                        <ArrowRight size={20} className="text-whatsapp-teal group-hover:text-white" aria-hidden="true" />
                      </div>
                    </div>
                  </motion.button>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[150] bg-black/65 backdrop-blur-sm" />
        <DialogPrimitive.Content
          className="fixed left-1/2 top-1/2 z-[151] flex max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-3xl border border-zinc-200 bg-white text-zinc-950 shadow-2xl dark:border-white/15 dark:bg-[#111111] dark:text-white"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            createRoomTitleRef.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            if (isVerifyModalOpen) event.preventDefault();
          }}
        >
          <div className="flex shrink-0 items-start gap-3 border-b border-zinc-200 px-4 py-4 sm:px-6 dark:border-white/10">
            <div className="hidden size-11 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800 min-[380px]:flex dark:bg-emerald-400/15 dark:text-emerald-300">
              <Mic size={21} aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title ref={createRoomTitleRef} tabIndex={-1} className="text-xl font-bold tracking-tight focus:outline-none">
                Nova Sala de Guerra
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="mt-1 text-sm leading-snug text-zinc-600 dark:text-zinc-300">
                Prepare seu encontro de oração ao vivo.
              </DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close asChild>
              <button
                type="button"
                disabled={isCreatingRoom}
                aria-label="Fechar criação da sala"
                className={cn(roomControlFocus, "-mr-1 flex size-10 shrink-0 items-center justify-center rounded-xl text-zinc-600 hover:bg-zinc-100 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-white/10")}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </DialogPrimitive.Close>
          </div>

          <form onSubmit={handleCreateRoom} noValidate className="flex min-h-0 flex-col">
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
              <fieldset disabled={isCreatingRoom} className="min-w-0 space-y-5">
                <div>
                  <div className="mb-2 flex items-baseline justify-between gap-2">
                    <label htmlFor="room-name" className="text-sm font-semibold">Assunto da Oração</label>
                    <span className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400" aria-hidden="true">{newRoomName.length}/80</span>
                  </div>
                  <input
                    ref={roomNameRef}
                    id="room-name"
                    name="room_name"
                    type="text"
                    value={newRoomName}
                    onChange={(event) => {
                      setNewRoomName(event.target.value);
                      setCreateError("");
                    }}
                    required
                    maxLength={80}
                    autoComplete="off"
                    placeholder="Ex. Oração pelas famílias"
                    aria-invalid={Boolean(textCreateError && !newRoomName.trim())}
                    aria-describedby={textCreateError && !newRoomName.trim() ? "room-name-error" : undefined}
                    className={cn(roomInput, roomControlFocus)}
                  />
                  {textCreateError && !newRoomName.trim() && (
                    <p id="room-name-error" role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{textCreateError}</p>
                  )}
                </div>

                <RoomCoverInput file={coverFile} onChange={setCoverFile} />

                <div className="space-y-3">
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold">
                    <input
                      type="checkbox"
                      checked={isScheduling}
                      onChange={event => {
                        setIsScheduling(event.target.checked);
                        setCreateError("");
                      }}
                      className={cn("size-5 accent-emerald-700 dark:accent-emerald-400", roomControlFocus)}
                    />
                    Agendar para mais tarde
                  </label>
                  {isScheduling && (
                    <div>
                      <label htmlFor="room-scheduled-start" className="mb-1 block text-sm font-semibold">Data e hora de início</label>
                      <input
                        ref={scheduleInputRef}
                        id="room-scheduled-start"
                        name="scheduled_start"
                        type="datetime-local"
                        required
                        value={scheduledStart}
                        onChange={event => {
                          setScheduledStart(event.target.value);
                          setCreateError("");
                        }}
                        aria-describedby="room-schedule-timezone"
                        className={cn(roomInput, roomControlFocus)}
                      />
                      <p id="room-schedule-timezone" className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">Horário do seu dispositivo.</p>
                    </div>
                  )}
                </div>

                <fieldset className="min-w-0" aria-describedby="room-duration-help">
                  <legend className="text-sm font-semibold">Duração da sala</legend>
                  <p id="room-duration-help" className="mb-3 mt-1 text-sm text-zinc-600 dark:text-zinc-300">A sala encerra quando o tempo terminar.</p>
                  <div className="grid grid-cols-3 gap-2">
                    {DURATIONS.map((duration) => {
                      const isLocked = duration.value > maxDuration;
                      const isSelected = selectedDuration === duration.value;

                      return (
                        <button
                          type="button"
                          key={duration.value}
                          onClick={() => {
                            setSelectedDuration(duration.value);
                            if (typeof createError !== "string") setCreateError("");
                          }}
                          aria-pressed={isSelected}
                          className={cn(
                            roomControlFocus,
                            "flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-2 text-sm font-semibold transition-colors",
                            isSelected
                              ? "border-emerald-700 bg-emerald-50 text-emerald-900 dark:border-emerald-400 dark:bg-emerald-400/15 dark:text-emerald-200"
                              : "border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/10",
                          )}
                        >
                          {isLocked ? <Lock size={13} aria-hidden="true" /> : isSelected && <Check size={14} aria-hidden="true" />}
                          {duration.label}
                          {isLocked && <span className="sr-only">, requer verificação</span>}
                        </button>
                      );
                    })}
                  </div>
                  {selectedDurationLocked && (
                    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-100">
                      <p role="status">
                        {maxDuration === 30
                          ? "O selo Membro permite salas de até 30 minutos. Escolha uma duração menor ou solicite outro cargo verificado."
                          : "Salas com mais de 15 minutos exigem um perfil verificado. Escolha 15 minutos ou solicite a verificação."}
                      </p>
                      {currentUser && (
                        <button
                          type="button"
                          onClick={() => setIsVerifyModalOpen(true)}
                          className={cn(roomControlFocus, "mt-1 min-h-10 rounded-sm font-semibold underline underline-offset-4")}
                        >
                          {currentUser.verification_label === "Membro" ? "Solicitar outro cargo" : "Verificar perfil"}
                        </button>
                      )}
                    </div>
                  )}
                </fieldset>

                <fieldset className="min-w-0">
                  <legend className="mb-2 text-sm font-semibold">Quem pode entrar?</legend>
                  <div className="grid grid-cols-2 gap-2.5">
                    {ROOM_VISIBILITIES.map(({ value, label, description, icon: Icon }) => (
                      <button
                        key={value}
                        type="button"
                        aria-label={label}
                        aria-describedby={`room-visibility-${value}`}
                        aria-pressed={visibility === value}
                        onClick={() => setVisibility(value)}
                        className={cn(
                          roomControlFocus,
                          "rounded-xl border p-3 text-left transition-colors",
                          visibility === value
                            ? "border-emerald-700 bg-emerald-50 dark:border-emerald-400 dark:bg-emerald-400/15"
                            : "border-zinc-200 hover:bg-zinc-50 dark:border-white/15 dark:hover:bg-white/10",
                        )}
                      >
                        <span className="flex items-center gap-1.5 text-sm font-semibold">
                          <Icon size={15} className="shrink-0" aria-hidden="true" />
                          {label}
                          {visibility === value && <Check size={15} className="ml-auto shrink-0 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />}
                        </span>
                        <span id={`room-visibility-${value}`} className="mt-1 block text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">{description}</span>
                      </button>
                    ))}
                  </div>
                </fieldset>

                {visibility === "private" && (
                  <div className="rounded-xl border border-zinc-200 p-3 dark:border-white/15">
                    <label htmlFor="invite-search" className="text-sm font-semibold">Convidar pessoas <span className="font-normal text-zinc-500 dark:text-zinc-400">(opcional)</span></label>
                    <div className="relative mt-2">
                      <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                      <input
                        ref={inviteSearchRef}
                        id="invite-search"
                        name="invite_search"
                        type="search"
                        value={searchUser}
                        onChange={(event) => searchProfiles(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") event.preventDefault();
                        }}
                        autoComplete="off"
                        placeholder="Buscar por nome ou @usuário"
                        className={cn(roomInput, roomControlFocus, "pl-9")}
                      />
                    </div>
                    <p className="mt-2 text-sm text-zinc-600 empty:mt-0 dark:text-zinc-300" role="status">{inviteSearchMessage}</p>
                    {searchResults.length > 0 && (
                      <ul aria-label="Resultados da busca" className="mt-2 divide-y divide-zinc-200 dark:divide-white/10">
                        {searchResults.map((user) => {
                          const isInvited = invitedUsers.some((invitee) => invitee.id === user.id);
                          return (
                            <li key={user.id}>
                              <button
                                type="button"
                                onClick={() => toggleInvite(user)}
                                className={cn(roomControlFocus, "flex min-h-12 w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-zinc-100 dark:hover:bg-white/10")}
                              >
                                <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-emerald-100 text-xs font-bold text-emerald-900 dark:bg-emerald-400/15 dark:text-emerald-200">
                                  {user.avatar_url ? <img src={user.avatar_url} className="size-full object-cover" alt="" /> : (user.full_name || user.username || "U")[0].toUpperCase()}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-sm font-medium">{user.full_name || user.username}</span>
                                  {user.username && <span className="block truncate text-xs text-zinc-600 dark:text-zinc-300">@{user.username}</span>}
                                </span>
                                {isInvited ? <Check size={17} aria-hidden="true" /> : <Plus size={17} aria-hidden="true" />}
                                <span className="sr-only">{isInvited ? "Remover convite" : "Adicionar aos convidados"}</span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    {invitedUsers.length > 0 && (
                      <ul aria-label="Pessoas convidadas" className="mt-3 flex flex-wrap gap-2">
                        {invitedUsers.map((user) => (
                          <li key={user.id} className="flex max-w-full items-center gap-1 rounded-xl bg-emerald-50 pl-3 text-sm font-medium text-emerald-950 dark:bg-emerald-400/15 dark:text-emerald-100">
                            <span className="truncate">{user.full_name || user.username}</span>
                            <button
                              type="button"
                              onClick={() => toggleInvite(user)}
                              aria-label={`Remover convite de ${user.full_name || user.username}`}
                              className={cn(roomControlFocus, "flex size-10 shrink-0 items-center justify-center rounded-xl hover:bg-emerald-100 dark:hover:bg-emerald-400/20")}
                            >
                              <X size={16} aria-hidden="true" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </fieldset>
            </div>

            <div className="shrink-0 border-t border-zinc-200 px-4 py-3 sm:px-6 dark:border-white/10">
              {textCreateError && newRoomName.trim() && (
                <p className="mb-3 text-sm text-red-700 dark:text-red-300" role="alert">{textCreateError}</p>
              )}
              {typeof createError !== "string" && <RoomCapacityNotice {...createError} now={now} />}
              <button
                type="submit"
                disabled={isCreatingRoom || selectedDurationLocked}
                className={cn(roomPrimaryButton, roomControlFocus, "w-full disabled:cursor-not-allowed disabled:opacity-60")}
              >
                {isCreatingRoom && <Loader2 size={17} className="animate-spin" aria-hidden="true" />}
                {isCreatingRoom ? (isScheduling ? "Agendando…" : "Criando sala…") : (isScheduling ? "Agendar sala" : "Abrir sala agora")}
              </button>
            </div>
          </form>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
      <VerificationModal 
        isOpen={isVerifyModalOpen}
        onClose={() => setIsVerifyModalOpen(false)}
        user={currentUser}
        onRequested={() => {
          setIsVerifyModalOpen(false);
          toast.success("Solicitação enviada!");
        }}
      />
    </DialogPrimitive.Root>
  );
}
