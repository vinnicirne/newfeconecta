"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Mic, MicOff, Send, ArrowLeft, Hand, PhoneOff, Headphones, Users, UserRound, Share2, Lock, MessageCircle, Volume2, BookOpen, CalendarClock, Presentation, Ellipsis, Monitor, MonitorOff
} from "lucide-react";
import {
  LiveKitRoom,
  useParticipants,
  RoomAudioRenderer,
  useLocalParticipant,
  useRoomContext,
  useParticipantPermissions,
  useSpeakingParticipants,
  useConnectionState,
  useAudioPlayback,
  useTracks,
} from "@livekit/components-react";
import { ConnectionState, LocalAudioTrack, RoomEvent, Track } from "livekit-client";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useSWRConfig } from "swr";
import Link from "next/link";
import { formatWarRoomDate, warRoomListKey, warRoomPhase, warRoomStart } from "@/lib/war-room-schedule";
import { compressImage } from "@/lib/image-compression";
import { useRoomChat, type IncomingRoomMessage } from "@/hooks/useRoomChat";
import { readBibleProjection, type BibleProjection } from "@/lib/bible-projection";
import { roomShareUrl } from "@/lib/room-share";
import ShareModal from "@/components/feed/ShareModal";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

// --- Types ---
interface WarRoomProps {
  roomId: string;
  user: any;
  onExit: () => void;
}

function parseParticipantMetadata(metadata?: string | null): Record<string, string> {
  if (!metadata) return {};
  try {
    const parsed: unknown = JSON.parse(metadata);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, string> : {};
  } catch {
    return {};
  }
}

import { ChatOverlay } from "./ChatOverlay";
import { MicCheckModal, unprocessedMicrophoneConstraints } from "./MicCheckModal";
import { WarRoomSettings, type RoomModerationAction } from "./WarRoomSettings";
import { WarRoomReactions, useWarRoomReactions } from "./WarRoomReactions";
import { slideTrackName, WarRoomSlides } from "./WarRoomSlides";
import { saveWarRoomBibleProjection, WarRoomBibleProjection } from "./WarRoomBibleProjection";
import { WarRoomCameraControl, WarRoomOrganizerCamera, WarRoomSharedScreen, roomScreenTrack, useWarRoomOrganizerCamera, useWarRoomScreenShare } from "./WarRoomVideo";
import { WarRoomMusicControl } from "./WarRoomMusicControl";
import RoomCoverImage from "./RoomCoverImage";
import { useWarRoomRealtime } from "../../hooks/war-room/useWarRoomRealtime";
import { useWarRoomTimer } from "../../hooks/war-room/useWarRoomTimer";
import { useMicrophoneControl } from "../../hooks/war-room/useMicrophoneControl";
import { VIDEO_LIVE_LAB_SOCKET } from "@/lib/video-live-lab";

const localIntegrationOptions = { autoSubscribe: true, rtcConfig: { iceServers: [] } };
const defaultConnectOptions = { autoSubscribe: true };
const projectionSources = [Track.Source.ScreenShare];

export function WarRoom({ roomId, user, onExit }: WarRoomProps) {
  const [mediaAccess, setMediaAccess] = useState<{ token: string; videoEnabled: boolean; projectionEnabled: boolean } | null>(null);
  const { mutate } = useSWRConfig();
  const removeEndedRoom = useCallback(() => {
    void mutate<{ id: string }[]>(warRoomListKey(user.id),
      cached => cached?.filter(listedRoom => listedRoom.id !== roomId), { revalidate: false });
  }, [mutate, roomId, user.id]);
  const exitEndedRoom = useCallback(() => {
    removeEndedRoom();
    onExit();
  }, [removeEndedRoom, onExit]);
  const [roomData, setRoomData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState(false);
  const [connectionAttempt, setConnectionAttempt] = useState(0);
  const retryAudioConnection = useCallback(() => setConnectionAttempt(attempt => attempt + 1), []);
  const [scheduledRoom, setScheduledRoom] = useState<{ name: string; startsAt: string; clockOffset: number } | null>(null);
  const [scheduleClock, setScheduleClock] = useState(Date.now);
  const scheduledStart = scheduledRoom ? Date.parse(scheduledRoom.startsAt) - scheduledRoom.clockOffset : null;
  const canEnterScheduledRoom = scheduledStart !== null && scheduleClock >= scheduledStart;

  useEffect(() => {
    if (scheduledStart === null || canEnterScheduledRoom) return;
    const wait = Math.min(Math.max(0, scheduledStart - Date.now()), 2_147_483_647);
    const timeout = setTimeout(() => setScheduleClock(Date.now()), wait);
    return () => clearTimeout(timeout);
  }, [scheduledStart, canEnterScheduledRoom, scheduleClock]);

  useEffect(() => {
    async function init() {
      setLoading(true);
      setConnectionError(false);
      const { data: room, error: roomError } = await supabase.from('rooms').select('*, profiles:creator_id(full_name, avatar_url)').eq('id', roomId).single();
      if (roomError || !room) { toast.error("Sala não encontrada"); onExit(); return; }
      
      const now = Date.now();
      const phase = warRoomPhase(room, now);
      const isCreator = room.creator_id === user.id;
      if (phase === 'ended') {
        toast.error("Este momento de clamor já foi encerrado. 🙏");
        exitEndedRoom();
        return;
      }

      setRoomData(room);

      const { data: participation, error: participationError } = isCreator
        ? { data: null, error: null }
        : await supabase
          .from('participants')
          .select('id, restriction')
          .eq('room_id', roomId)
          .eq('user_id', user.id)
          .maybeSingle();

      if (participationError) {
        toast.error("Não foi possível verificar seu acesso à sala.");
        setConnectionError(true);
        setLoading(false);
        return;
      }
      if (participation?.restriction === "banned") {
        toast.error("Você foi banido desta sala.");
        onExit();
        return;
      }
      if (!isCreator && room.visibility === 'private' && !participation) {
        await supabase.from('system_errors').insert({
          module: 'ROOM_SECURITY',
          error_message: `Acesso NEGADO: Usuário ${user.id} tentou entrar na Sala Privada ${roomId}`,
          severity: 'high'
        });
        toast.error("Este clamor é privado. Você precisa de um convite para entrar. 🙏");
        onExit();
        return;
      }

      if (phase === 'scheduled') {
        setScheduledRoom({ name: room.name, startsAt: warRoomStart(room), clockOffset: 0 });
        setScheduleClock(now);
        setLoading(false);
        return;
      }
      setScheduledRoom(null);

      if (isCreator) {
        await supabase.from('participants').upsert({ room_id: roomId, user_id: user.id, role: 'creator' }, { onConflict: 'room_id,user_id' });
      } else if (!participation) {
        await supabase.from('participants').upsert({ room_id: roomId, user_id: user.id, role: 'listener' }, { onConflict: 'room_id,user_id', ignoreDuplicates: true });
      }

      try {
        const { data: { session } } = await supabase.auth.getSession();
        const headers: Record<string, string> = {};
        if (session?.access_token) {
          headers['Authorization'] = `Bearer ${session.access_token}`;
        }

        const userName = user.full_name || user.username || "Intercessor";
        const userAvatar = user.avatar_url || "";
        const res = await fetch(`/api/livekit/token?room=${roomId}&name=${encodeURIComponent(userName)}&avatar=${encodeURIComponent(userAvatar)}`, {
          headers
        });

        const { token, videoEnabled, projectionEnabled, error: tokenError, scheduledAt, serverTime } = await res.json();
        if (res.status === 409 && scheduledAt && Number.isFinite(serverTime)) {
          const receivedAt = Date.now();
          setScheduledRoom({ name: room.name, startsAt: scheduledAt, clockOffset: serverTime - receivedAt });
          setScheduleClock(receivedAt);
          return;
        }
        if (res.status === 403 || res.status === 404) {
          toast.error(tokenError || "Não foi possível entrar nesta sala.");
          if (res.status === 404) exitEndedRoom();
          else onExit();
          return;
        }
        if (!res.ok || !token) throw new Error(tokenError || "Falha ao obter token");
        setMediaAccess({ token, videoEnabled: videoEnabled === true, projectionEnabled: projectionEnabled === true });
      } catch (err) {
        console.error("Erro token:", err);
        toast.error("Erro sintonizando clamor. Tente novamente.");
        setConnectionError(true);
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [roomId, user?.id, connectionAttempt, onExit, exitEndedRoom]);

  if (loading) {
    return (
      <div className="fixed inset-0 z-50 bg-[#0e0e0e] flex flex-col items-center justify-center gap-6" role="status" aria-live="polite">
        <div className="w-16 h-16 rounded-full border-4 border-[#3fff8b]/20 animate-spin border-t-[#3fff8b]" />
        <p className="text-[#3fff8b] font-black uppercase tracking-[0.4em] text-[10px] animate-pulse">Sintonizando canal de oração…</p>
      </div>
    );
  }

  if (scheduledRoom) {
    return (
      <main className="fixed inset-0 z-50 grid place-items-center bg-[#0e0e0e] px-5 text-white">
        <div className="w-full max-w-md rounded-2xl border border-[#3fff8b]/25 bg-[#141b16] p-6">
          <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-[#3fff8b]">
            <CalendarClock size={20} aria-hidden="true" />
            {canEnterScheduledRoom ? "Sala disponível" : "Sala agendada"}
          </div>
          <h1 className="break-words text-2xl font-bold">{scheduledRoom.name}</h1>
          <p className="mt-2 text-sm text-zinc-300">
            Início em <time dateTime={scheduledRoom.startsAt}>{formatWarRoomDate(scheduledRoom.startsAt)}</time>
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!canEnterScheduledRoom}
              onClick={() => setConnectionAttempt(attempt => attempt + 1)}
              className="min-h-11 rounded-lg bg-[#3fff8b] px-4 text-sm font-semibold text-zinc-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3fff8b] disabled:opacity-50"
            >
              Entrar na sala
            </button>
            <Link href="/room" className="rounded-lg px-3 py-2 text-sm text-zinc-200 underline underline-offset-4">Voltar às salas</Link>
          </div>
        </div>
      </main>
    );
  }

  if (!mediaAccess) {
    return (
      <main className="fixed inset-0 z-50 bg-[#0e0e0e] flex flex-col items-center justify-center gap-4 px-6 text-center text-white">
        <h1 className="text-lg font-bold">Não foi possível conectar à sala</h1>
        <p className="max-w-sm text-sm text-white/60">Verifique sua conexão e tente novamente.</p>
        <button type="button" onClick={() => setConnectionAttempt((attempt) => attempt + 1)} className="rounded-xl bg-[#3fff8b] px-5 py-3 text-sm font-bold text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">Tentar novamente</button>
        <button type="button" onClick={onExit} className="text-sm text-white/70 underline underline-offset-4">Voltar às salas</button>
        {connectionError && <p className="sr-only" role="alert">A conexão com a sala falhou.</p>}
      </main>
    );
  }

  return (
    <LiveKitRoom
      video={false}
      audio={false}
      token={mediaAccess.token}
      serverUrl={process.env.NEXT_PUBLIC_LIVEKIT_URL}
      options={{
        publishDefaults: {
          stopMicTrackOnMute: true,
        },
        audioCaptureDefaults: {
          autoGainControl: true,
          echoCancellation: true,
          noiseSuppression: true,
        }
      }}
      connectOptions={mediaAccess.videoEnabled && process.env.NEXT_PUBLIC_LIVEKIT_URL === VIDEO_LIVE_LAB_SOCKET
        ? localIntegrationOptions : defaultConnectOptions}
      className="fixed inset-0 z-[200] bg-[#0e0e0e] flex flex-col overflow-hidden"
    >
      <WarRoomInterface roomData={roomData} setRoomData={setRoomData} user={user} onExit={onExit} onRetryAudio={retryAudioConnection}
        videoEnabled={mediaAccess.videoEnabled} projectionEnabled={mediaAccess.projectionEnabled}
        onRoomEnded={removeEndedRoom} onExitEndedRoom={exitEndedRoom} />
      <RoomAudioRenderer />
    </LiveKitRoom>
  );
}

function WarRoomInterface({ roomData, setRoomData, user, onExit, onRetryAudio, videoEnabled, projectionEnabled, onRoomEnded, onExitEndedRoom }: {
  roomData: any;
  setRoomData: React.Dispatch<any>;
  user: any;
  onExit: () => void;
  onRetryAudio: () => void;
  videoEnabled: boolean;
  projectionEnabled: boolean;
  onRoomEnded: () => void;
  onExitEndedRoom: () => void;
}) {
  const { localParticipant, isMicrophoneEnabled, isScreenShareEnabled, microphoneTrack } = useLocalParticipant();
  const mediaPermissions = useParticipantPermissions({ participant: localParticipant });
  const participants = useParticipants();
  const activeSpeakers = useSpeakingParticipants();
  const room = useRoomContext();
  const audioConnection = useConnectionState(room);
  const audioConnected = audioConnection === ConnectionState.Connected;
  const screenShare = useWarRoomScreenShare(localParticipant, audioConnected, isScreenShareEnabled);
  const reduceMotion = useReducedMotion();
  const microphoneInput = microphoneTrack?.track?.mediaStreamTrack;
  const [microphoneInterrupted, setMicrophoneInterrupted] = useState(false);
  useEffect(() => {
    const updateInput = () => setMicrophoneInterrupted(
      Boolean(microphoneInput && (microphoneInput.muted || microphoneInput.readyState !== "live")),
    );
    updateInput();
    for (const event of ["mute", "unmute", "ended"]) microphoneInput?.addEventListener(event, updateInput);
    return () => {
      for (const event of ["mute", "unmute", "ended"]) microphoneInput?.removeEventListener(event, updateInput);
    };
  }, [microphoneInput, isMicrophoneEnabled]);
  const microphoneLive = audioConnected && isMicrophoneEnabled && microphoneInput?.readyState === "live" && !microphoneInterrupted;
  const voiceDetected = microphoneLive && activeSpeakers.some(participant => participant.identity === localParticipant.identity);
  const { canPlayAudio, startAudio } = useAudioPlayback(room);
  useEffect(() => {
    const onSilence = () => toast.warning("O microfone foi ativado, mas não detectou som. Confira o dispositivo de entrada.", { id: "war-room-silent-microphone" });
    room.on(RoomEvent.LocalAudioSilenceDetected, onSilence);
    return () => { room.off(RoomEvent.LocalAudioSilenceDetected, onSilence); };
  }, [room]);
  
  const [chatInput, setChatInput] = useState("");
  const [showChatOverlay, setShowChatOverlay] = useState(false);
  const [chatNotice, setChatNotice] = useState<IncomingRoomMessage | null>(null);
  const { bursts, react, dismiss } = useWarRoomReactions();
  const { messages, sendRoomMessage, chatEndRef } = useRoomChat(roomData.id, user.id, message => {
    if (react(message.content) || showChatOverlay) return;
    if (message.content.trim() || message.hasAttachment) setChatNotice(message);
  });

  useEffect(() => {
    if (!chatNotice) return;
    const timer = window.setTimeout(() => setChatNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [chatNotice]);

  function openChat() {
    setChatNotice(null);
    setShowChatOverlay(true);
  }
  
  // Custom hooks
  const setCoverPath = useCallback((path: string | null) => {
    setRoomData((previous: Record<string, unknown>) => ({ ...previous, cover_path: path }));
  }, [setRoomData]);
  const setBibleProjection = useCallback((passage: BibleProjection | null, revision: number) => {
    setRoomData((previous: { bible_projection_revision?: number }) => {
      if (!Number.isInteger(revision) || revision <= (previous.bible_projection_revision ?? -1)) return previous;
      return { ...previous, bible_projection: passage, bible_projection_revision: revision };
    });
  }, [setRoomData]);
  const endingRoomRef = useRef(false);
  const exitAfterRemoteEnd = useCallback(() => {
    if (!endingRoomRef.current) onExitEndedRoom();
  }, [onExitEndedRoom]);
  const { myRole, dbParticipants, pendingRequests, setPendingRequests, hasPendingRequest, setHasPendingRequest, speechBlocked } = useWarRoomRealtime(roomData, user, onExit, exitAfterRemoteEnd, setCoverPath, setBibleProjection);
  const remainingTime = useWarRoomTimer(roomData, user.id, onExitEndedRoom);
  useMicrophoneControl(localParticipant, speechBlocked ? 'listener' : myRole);

  const [moderationTab, setModerationTab] = useState<'users' | 'requests' | null>(null);
  const [showMicTest, setShowMicTest] = useState(false);
  const [requestSending, setRequestSending] = useState(false);
  const [chatSending, setChatSending] = useState(false);
  const [micUpdating, setMicUpdating] = useState(false);
  const [hasActivatedMicrophone, setHasActivatedMicrophone] = useState(false);
  const [showEndConfirmation, setShowEndConfirmation] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [showLeaveConfirmation, setShowLeaveConfirmation] = useState(false);
  const leavingRoom = useRef(false);
  const roomId = roomData.id;

  useEffect(() => {
    const roomUrl = window.location.href;
    const guardBack = () => {
      if (window.history.state?.warRoomBackGuard !== roomId) {
        window.history.pushState({ ...window.history.state, warRoomBackGuard: roomId }, "", roomUrl);
      }
    };
    const onBack = (event: PopStateEvent) => {
      if (window.location.href !== roomUrl || event.state?.warRoomBackGuard === roomId) return;
      if (leavingRoom.current) {
        onExit();
        return;
      }

      guardBack();
      if (moderationTab) {
        setModerationTab(null);
      } else if (showEndConfirmation) {
        setShowEndConfirmation(false);
      } else {
        setShowLeaveConfirmation(open => !open);
      }
    };

    guardBack();
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, [roomId, onExit, moderationTab, showEndConfirmation]);
  const [projectionPicker, setProjectionPicker] = useState<"bible" | "slides" | null>(null);
  const stopSlides = useRef<(() => Promise<void>) | null>(null);
  const projectionSwitch = useRef(false);
  const [endingRoom, setEndingRoom] = useState(false);
  const [moderating, setModerating] = useState(false);
  const isCreator = roomData.creator_id === user.id;
  const supportsBibleProjection = 'bible_projection' in roomData;
  const bibleProjection = readBibleProjection(roomData.bible_projection);
  const organizerProjections = useTracks(projectionSources, { onlySubscribed: false }).filter(({ participant, publication }) =>
    participant.identity === roomData.creator_id && !publication.isMuted,
  );
  const localProjection = isCreator ? localParticipant.getTrackPublication(Track.Source.ScreenShare) : undefined;

  function findProjection(name: string) {
    if (localProjection?.trackName === name && localProjection.track && !localProjection.isMuted) {
      return { participant: localParticipant, publication: localProjection, source: Track.Source.ScreenShare };
    }
    return organizerProjections.find(({ publication }) => publication.trackName === name);
  }

  const screenProjection = findProjection(roomScreenTrack);
  const slidesProjection = findProjection(slideTrackName);
  const activeProjection = bibleProjection ? "bible"
    : projectionEnabled && (screenProjection || screenShare.sharing) ? "screen"
    : projectionEnabled && (slidesProjection || isScreenShareEnabled) ? "slides" : null;
  const switchingProjection = projectionPicker !== null || screenShare.updating;
  const canSpeak = isCreator || (!speechBlocked && myRole === 'speaker');
  async function activateProjection(kind: "bible" | "slides" | "screen", publish: () => Promise<void>) {
    if (!isCreator || projectionSwitch.current) throw new Error("Aguarde a troca de projeção.");
    projectionSwitch.current = true;
    try {
      if (kind !== "bible" && bibleProjection) {
        const result = await saveWarRoomBibleProjection(roomData.id, user.id, null);
        setBibleProjection(result.passage, result.revision);
      }
      if (kind !== "slides") await stopSlides.current?.();
      if (kind !== "screen" && !await screenShare.stop()) throw new Error("A tela anterior ainda está sendo compartilhada.");
      await publish();
    } finally {
      projectionSwitch.current = false;
    }
  }
  const microphoneUnavailable = !audioConnected || micUpdating || mediaPermissions?.canPublish === false;

  const handleSendMessage = async (content: string, file?: File) => {
    if (!content.trim() && !file) return false;

    try {
    let media_url: string | undefined = undefined;
    if (file) {
      // --- SECURITY-REVIEW: Validação Estrita de Arquivos ---
      const maxSize = 5 * 1024 * 1024; // 5MB limit
      if (file.size > maxSize) {
        toast.error("O arquivo é muito grande (Máximo 5MB).");
        return false;
      }
      
      const allowedExtensions = ['.jpg', '.jpeg', '.png', '.webp', '.pdf'];
      const extension = file.name.toLowerCase().match(/\.[^.]+$/)?.[0];
      if (!extension || !allowedExtensions.includes(extension)) {
        toast.error(`Tipo de arquivo não permitido: ${extension || 'desconhecido'}`);
        return false;
      }
      // ----------------------------------------------------

      const isImage = file.type.startsWith('image/');
      let contentType = file.type;
      let fileExt = extension.replace('.', '');
      
      let finalFile: Blob | File = file;
      if (isImage) {
        finalFile = await compressImage(file, 800, 0.6); // Chat super leve
        contentType = finalFile.type || 'image/webp';
        fileExt = (contentType.split('/')[1] || 'webp').replace('jpeg', 'jpg');
      }

      const fileName = `chat_${Date.now()}_${user.id}.${fileExt}`;
      const { data, error } = await supabase.storage
        .from('chat_media')
        .upload(fileName, finalFile, { cacheControl: '3600', upsert: false });
        
      if (error) {
        toast.error("Erro ao enviar arquivo");
        return false;
      }
      const { data: { publicUrl } } = supabase.storage.from('chat_media').getPublicUrl(data.path);
      media_url = publicUrl;
    }

    const { error } = await sendRoomMessage(content, media_url);
    if (error) {
      toast.error("Não foi possível enviar sua mensagem. Tente novamente.");
      return false;
    }
    return true;
    } catch (error) {
      console.error("Erro ao enviar mensagem da sala:", error);
      toast.error("Não foi possível enviar sua mensagem. Tente novamente.");
      return false;
    }
  };

  const sendChatInput = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const draft = chatInput;
    if (!draft.trim() || chatSending) return;
    setChatSending(true);
    try {
      if (await handleSendMessage(draft.trim())) {
        setChatInput(current => current === draft ? "" : current);
      }
    } finally {
      setChatSending(false);
    }
  };

  const moderate = async (targetId: string, action: RoomModerationAction, requestId?: string) => {
    if (!isCreator || moderating) return false;
    setModerating(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Entre novamente para moderar a sala.");
      const response = await fetch('/api/livekit/moderate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ roomId: roomData.id, userId: targetId, action, requestId }),
      });
      const result = await response.json();
      if (response.status === 502) {
        toast.warning(result.error, {
          duration: 12000,
          action: { label: "Sincronizar", onClick: () => void moderate(targetId, action, requestId) },
        });
        return false;
      }
      if (!response.ok) throw new Error(result.error);
      if (requestId) setPendingRequests(prev => prev.filter(request => request.user_id !== targetId));
      toast.success({
        approve: "Palavra liberada.",
        deny: "Pedido de fala recusado.",
        revoke: "Microfone do participante mutado.",
        block: "Fala bloqueada. O participante continua na sala.",
        unblock: "Fala desbloqueada. O participante pode pedir a palavra novamente.",
        ban: "Participante banido da sala.",
      }[action]);
      return true;
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : "Não foi possível concluir a moderação.");
      return false;
    } finally {
      setModerating(false);
    }
  };

  const requestToSpeak = async () => {
    if (speechBlocked || requestSending || hasPendingRequest) return;
    setRequestSending(true);
    const { error } = await supabase.from('requests').insert({ room_id: roomData.id, user_id: user.id, status: 'pending' });
    setRequestSending(false);
    if (error) {
      toast.error('Não foi possível enviar o pedido. Tente novamente.');
      return;
    }
    setHasPendingRequest(true);
    toast.info("Pedido enviado");
  };

  const changeMicrophone = async (enabled: boolean, restartWithoutFilters = false) => {
    if (!canSpeak || microphoneUnavailable) return;
    setMicUpdating(true);
    try {
      if (enabled) {
        void startAudio().catch(() => {});
        if (restartWithoutFilters && isMicrophoneEnabled && microphoneTrack?.track instanceof LocalAudioTrack) {
          const deviceId = microphoneTrack.track.mediaStreamTrack.getSettings().deviceId;
          await microphoneTrack.track.restartTrack({
            deviceId: { ideal: deviceId || "default" },
            ...unprocessedMicrophoneConstraints,
          });
          return;
        }
        if (isMicrophoneEnabled && microphoneInterrupted) await localParticipant.setMicrophoneEnabled(false);
      }
      const publication = await localParticipant.setMicrophoneEnabled(enabled);
      if (enabled) {
        if (!publication?.track || publication.isMuted) {
          toast.error("O microfone não começou a transmitir. Tente ativá-lo novamente.");
          return;
        }
        setHasActivatedMicrophone(true);
      }
    } catch (error) {
      if (restartWithoutFilters && microphoneInput?.readyState === "ended") setMicrophoneInterrupted(true);
      const name = error instanceof Error ? error.name : "";
      toast.error(name === "NotAllowedError"
        ? "Permita o uso do microfone nas configurações do app ou navegador e tente novamente."
        : name === "NotFoundError"
          ? "Nenhum microfone foi encontrado."
          : name === "NotReadableError"
            ? "O microfone está indisponível. Feche outros apps que possam estar usando o áudio e tente novamente."
            : restartWithoutFilters ? "Não foi possível reiniciar o microfone. Tente ativá-lo novamente."
              : "Não foi possível alternar o microfone. Tente novamente.");
    } finally {
      setMicUpdating(false);
    }
  };

  const speaker = activeSpeakers[0];

  const handleLeaveSilently = () => {
    if (leavingRoom.current) return;
    leavingRoom.current = true;
    void room.disconnect().catch(error => console.error("Erro ao desconectar LiveKit:", error));
    if (window.history.state?.warRoomBackGuard === roomId) {
      // Return to the original history entry before replacing it with the room list.
      window.history.back();
    } else {
      onExit();
    }
  };

  const handleEndRoom = async () => {
    if (!isCreator || endingRoomRef.current) return;
    endingRoomRef.current = true;
    setEndingRoom(true);
    try {
      const { error } = await supabase.from('rooms').update({
        status: 'ended',
        ended_at: new Date().toISOString(),
      }).eq('id', roomData.id).eq('creator_id', user.id).select('id').single();
      if (error) throw error;
      onRoomEnded();
    } catch {
      endingRoomRef.current = false;
      setEndingRoom(false);
      toast.error("Não foi possível encerrar a sala. Tente novamente.");
      return;
    }
      
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }

      // Força o encerramento da sala no servidor LiveKit para não gerar custos se alguém ficar travado
      const response = await fetch('/api/livekit/end-room', {
        method: 'POST',
        headers,
        body: JSON.stringify({ roomId: roomData?.id })
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error("LiveKit não confirmou o encerramento.");
    } catch {
      toast.warning("A sala foi encerrada. A desconexão do áudio pode levar alguns segundos.");
    }
    
    toast.success("Sala de Guerra encerrada com sucesso! 🙏");
    handleLeaveSilently();
  };

  const onlineParticipants = audioConnected ? participants.filter(participant => participant.identity) : [];
  const onlineGuests = onlineParticipants.filter(participant => participant.identity !== roomData.creator_id);
  const onlineCount = onlineParticipants.length;
  const organizerCamera = useWarRoomOrganizerCamera(roomData.creator_id, videoEnabled);
  const organizerProfile = Array.isArray(roomData.profiles) ? roomData.profiles[0] : roomData.profiles;
  const organizerAvatar = videoEnabled ? organizerProfile?.avatar_url || (isCreator ? user.avatar_url : null) : null;
  const roomImage = "/icons/icon-192.png";
  const organizerPhoto = (
    <img src={organizerAvatar || roomImage} alt={videoEnabled ? "Foto do anfitrião" : "FéConecta"}
      width={112} height={112} className="size-full object-cover"
      onError={event => {
        if (event.currentTarget.getAttribute("src") !== roomImage) event.currentTarget.src = roomImage;
      }} />
  );
  const sendReaction = (message: string) => {
    react(message);
    void handleSendMessage(message);
  };
  const audioLabel = isMicrophoneEnabled
    ? microphoneInterrupted ? "Reativar microfone" : "Silenciar"
    : "Ativar microfone";
  const controlClass = "relative flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-center text-xs font-semibold leading-tight text-emerald-100 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300 disabled:opacity-60";
  const controlIconClass = "grid size-6 shrink-0 place-items-center text-[#3fff8b]";
  const menuClass = "z-[200] min-w-48 rounded-xl border-emerald-400/25 bg-[#111b15] p-1.5 text-emerald-50 shadow-xl dark:bg-[#111b15]";
  const itemClass = "min-h-11 gap-2.5 px-3 text-emerald-50 hover:bg-emerald-400/15 focus:bg-emerald-400/15 focus:text-white dark:hover:bg-emerald-400/15";

  return (
    <div className="fixed inset-0 z-50 w-full flex flex-col overflow-hidden bg-[#0a0a0a] text-white font-body antialiased">
      <WarRoomReactions bursts={bursts} dismiss={dismiss} />
      <header className="relative isolate z-20 grid w-full shrink-0 grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-2 overflow-hidden px-4 pb-3 pt-[calc(env(safe-area-inset-top,0px)+0.75rem)]">
        <RoomCoverImage path={roomData.cover_path} viewerId={user.id} className="absolute inset-0 -z-10 h-full w-full object-cover opacity-30" />
        <button type="button" onClick={() => setShowLeaveConfirmation(true)} aria-label="Sair da sala" className="flex items-center justify-center w-10 h-10 rounded-full hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3fff8b]">
          <ArrowLeft size={20} aria-hidden="true" />
        </button>
        <div className="flex min-w-0 flex-col items-center">
          <h1 className="text-center text-sm font-bold leading-tight text-white [overflow-wrap:anywhere] sm:text-base">
            {roomData?.name || "Intercessão Sagrada"}
          </h1>
          <div className="mt-0.5 flex items-center gap-1.5 whitespace-nowrap">
            <div className="w-1.5 h-1.5 rounded-full bg-[#3fff8b] animate-pulse" />
            <p className="text-[#3fff8b] text-[10px] font-bold tracking-widest uppercase">Ao Vivo</p>
            <div className="w-px h-2 bg-white/20 mx-0.5" />
            {roomData?.visibility === 'private' ? (
              <div className="flex items-center gap-1 text-orange-500">
                <Lock size={10} aria-hidden="true" />
                <span className="text-[9px] font-black uppercase">Privada</span>
              </div>
            ) : (
              <div className="flex items-center gap-1 text-gray-500">
                <Users size={10} aria-hidden="true" />
                <span className="text-[9px] font-black uppercase">Pública</span>
              </div>
            )}
            <span aria-hidden="true" className="mx-0.5 h-2 w-px bg-white/20" />
            <button type="button" aria-label={`${onlineCount} online`} onClick={() => setModerationTab('users')} className="inline-flex min-h-6 items-center gap-1 rounded px-1 text-[10px] font-bold tabular-nums text-[#a5ffc7] hover:bg-[#3fff8b]/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3fff8b]">
              <UserRound size={12} aria-hidden="true" />
              {onlineCount}
            </button>
          </div>
        </div>
        {isCreator && (
          <button type="button" onClick={() => setShowEndConfirmation(true)} aria-label="Encerrar sala" className="grid size-11 place-items-center rounded-xl bg-red-500/10 text-red-300 hover:bg-red-500/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-300">
            <PhoneOff size={20} aria-hidden="true" />
          </button>
        )}
      </header>
      <div role="status" className="sr-only">
        {chatNotice && `Mensagem de ${chatNotice.author}: ${chatNotice.content.trim() || "Enviou um anexo."}`}
      </div>
      {isCreator && screenShare.sharing && (
        <div className="mx-auto flex w-full max-w-lg shrink-0 flex-wrap items-center justify-between gap-2 border-y border-emerald-400/25 bg-[#102218] px-4 py-1.5">
          <p role="status" className="flex items-center gap-2 text-sm font-semibold text-emerald-100">
            <Monitor size={17} aria-hidden="true" /> Tela compartilhada
          </p>
          <button type="button" disabled={screenShare.updating} onClick={() => void screenShare.stop()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-red-300/40 px-2.5 text-xs font-semibold text-red-200 hover:bg-red-400/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-200 disabled:opacity-60">
            <MonitorOff size={15} aria-hidden="true" /> Parar compartilhamento
          </button>
        </div>
      )}
      {isCreator && pendingRequests.length > 0 && (
        <div className="mx-auto flex w-full max-w-lg shrink-0 items-center justify-between gap-2 border-y border-[#3fff8b]/25 bg-[#102218] px-4 py-2 text-[#cbffdf]">
          <p role="status" className="flex items-center gap-2 text-sm">
            <Hand size={17} className="shrink-0 text-[#3fff8b]" aria-hidden="true" />
            {pendingRequests.length === 1 ? "1 pedido de fala pendente" : `${pendingRequests.length} pedidos de fala pendentes`}
          </p>
          <button type="button" onClick={() => setModerationTab('requests')} className="min-h-11 shrink-0 rounded-lg bg-[#3fff8b] px-3 text-sm font-semibold text-zinc-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3fff8b]">
            Ver pedidos
          </button>
        </div>
      )}

      <div className="flex-1 flex flex-col items-center pt-2 px-6 overflow-x-hidden overflow-y-auto relative">
        {!audioConnected && (
          <div className="mb-3 flex w-full max-w-lg shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-white/15 px-3 py-2">
            <p role="status" className="text-sm text-zinc-200">
              {audioConnection === ConnectionState.Disconnected ? "Áudio desconectado." : "Conectando ao áudio da sala…"}
            </p>
            {audioConnection === ConnectionState.Disconnected && (
              <button type="button" onClick={onRetryAudio} className="min-h-10 rounded-lg px-2 text-sm font-semibold text-[#a5ffc7] underline underline-offset-4">
                Reconectar áudio
              </button>
            )}
          </div>
        )}
        {isCreator && !hasActivatedMicrophone && !isMicrophoneEnabled && (
          <section aria-label="Aviso do microfone do anfitrião" className="mb-3 flex w-full max-w-lg shrink-0 flex-wrap items-center gap-2 rounded-xl border border-[#3fff8b]/40 bg-[#102218] p-3">
            <p role="status" className="flex min-w-[9rem] flex-1 items-center gap-2 text-sm font-medium text-[#cbffdf]">
              <MicOff size={18} className="shrink-0 text-[#3fff8b]" aria-hidden="true" />
              Seu microfone está desligado.
            </p>
            <button
              type="button"
              onClick={() => void changeMicrophone(true)}
              disabled={microphoneUnavailable}
              className="min-h-11 rounded-lg bg-[#3fff8b] px-3 text-sm font-semibold text-zinc-950 hover:bg-[#9dffc3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3fff8b] disabled:opacity-60"
            >
              {micUpdating ? "Ativando…" : "Ligar microfone"}
            </button>
          </section>
        )}
        {audioConnected && !canPlayAudio && (
          <button
            type="button"
            onClick={() => void startAudio().catch(() => toast.error("Não foi possível ativar o áudio da sala."))}
            className="mb-3 inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-400/10 px-4 text-sm font-semibold text-emerald-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
          >
            <Volume2 size={18} aria-hidden="true" /> Ouvir a sala
          </button>
        )}
        <div className="mb-3 flex w-full max-w-lg shrink-0 flex-col items-center gap-2">
          <div className="flex flex-col items-center">
            <span className="font-headline text-3xl font-extrabold tabular-nums tracking-tight text-white">
              {remainingTime || "00:00"}
            </span>
            <p className="text-xs font-medium text-zinc-400">
              Tempo de Clamor
            </p>
          </div>

          <div role="group" aria-label="Imagem do anfitrião" className={cn("relative", organizerCamera && "w-full")}>
            {organizerCamera ? <WarRoomOrganizerCamera track={organizerCamera} /> : (
              <div className="avatar-glow relative z-10 size-28 overflow-hidden rounded-full border-[3px] border-[#3fff8b] bg-emerald-900">
                {organizerPhoto}
              </div>
            )}
            {speaker && !organizerCamera && (
              <div aria-hidden="true" className="absolute -inset-3 rounded-full border border-[#3fff8b]/20 opacity-20 motion-safe:animate-ping" />
            )}
          </div>
          <div role="img" aria-label={speaker ? "Pessoa falando" : "Sem fala no momento"} className="my-2 flex h-5 items-center gap-1.5">
            {[11, 8, 9, 7, 9, 8, 10, 8, 11].map((height, index) => (
              <span key={index} aria-hidden="true" style={{ height: speaker ? height + 6 : height, animationDelay: `${index * 90}ms` }}
                className={cn("w-1.5 rounded-full bg-[#3fff8b] shadow-[0_0_8px_#3fff8b80] transition-[height]", speaker && "motion-safe:animate-pulse")} />
            ))}
          </div>
          {onlineGuests.length > 0 && (
            <ul aria-label="Participantes online" className="flex items-center justify-center -space-x-3">
              {onlineGuests.slice(0, 4).map(participant => {
                const participantProfiles = dbParticipants.find(row => row.user_id === participant.identity)?.profiles;
                const profile = Array.isArray(participantProfiles) ? participantProfiles[0] : participantProfiles;
                const avatar = profile?.avatar_url || parseParticipantMetadata(participant.metadata).avatar
                  || (participant.identity === user.id ? user.avatar_url : null);
                const name = profile?.full_name?.trim() || participant.name?.trim()
                  || (participant.identity === user.id ? user.full_name?.trim() : undefined) || "Participante";
                return (
                  <li key={participant.identity} title={name} className={cn("avatar-glow relative grid size-11 place-items-center overflow-hidden rounded-full border-2 border-[#3fff8b] bg-zinc-800", speaker?.identity === participant.identity && "z-10 ring-2 ring-emerald-200")}>
                    <span className="sr-only">{name}</span>
                    <span aria-hidden="true" className="text-xs font-bold uppercase text-white">{name[0]}</span>
                    {avatar && <img src={avatar} onError={event => { event.currentTarget.hidden = true; }} alt="" className="absolute inset-0 h-full w-full object-cover" />}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex w-full min-w-0 flex-col items-center empty:hidden">
          {projectionEnabled && (
            <>
              {activeProjection === "screen" && screenProjection?.publication.track && <WarRoomSharedScreen track={screenProjection} />}
              <WarRoomSlides visible={!activeProjection || activeProjection === "slides"} projected={activeProjection === "slides" && slidesProjection?.publication.track ? slidesProjection : undefined}
                canPresent={isCreator} connected={audioConnected} stopRef={stopSlides}
                activate={publish => activateProjection("slides", publish)}
                pickerOpen={projectionPicker === "slides"} onClosePicker={() => setProjectionPicker(null)} />
            </>
          )}
          {supportsBibleProjection && (
            <WarRoomBibleProjection
              roomId={roomData.id}
              creatorId={roomData.creator_id}
              viewerId={user.id}
              passage={activeProjection === "bible" ? bibleProjection : null}
              pickerOpen={projectionPicker === "bible"}
              activate={publish => activateProjection("bible", publish)}
              onClosePicker={() => setProjectionPicker(null)}
              onProjectionChange={setBibleProjection}
            />
          )}
        </div>

        <div className="w-full max-w-[320px] flex flex-col gap-1.5 mb-1 shrink-0">
          <div className="flex gap-3">
            <button type="button" aria-label="Enviar Amém no chat" onClick={() => sendReaction("Amém! 🙏")} className="primary-gradient flex-1 h-12 rounded-full flex items-center justify-center shadow-xl active:scale-95 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
              <span className="font-headline font-extrabold text-[#0e0e0e] text-xs tracking-widest uppercase italic">Amém</span>
            </button>
            <button type="button" aria-label="Enviar Glória no chat" onClick={() => sendReaction("Glória! 🙌")} className="primary-gradient flex-1 h-12 rounded-full flex items-center justify-center shadow-xl active:scale-95 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
              <span className="font-headline font-extrabold text-[#0e0e0e] text-xs tracking-widest uppercase italic">Glória</span>
            </button>
          </div>
          <div className="flex justify-center gap-3 py-1">
            {([["🙏", "Oração"], ["👏", "Aplausos"], ["🔥", "Fogo"], ["❤️", "Coração"]] as const).map(([emoji, label]) => (
              <button key={label} type="button" aria-label={label} onClick={() => sendReaction(emoji)}
                className="grid size-11 place-items-center rounded-full border border-emerald-400/25 bg-[#102218] text-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3fff8b]">
                {emoji}
              </button>
            ))}
          </div>
        </div>

        <div role="log" aria-label="Mensagens recentes" className="w-full max-w-2xl flex-1 overflow-y-auto overscroll-contain space-y-4 pb-4 px-2 no-scrollbar">
          {messages.slice(-8).map((m) => (
            <div key={m.id} className="flex items-start gap-3">
              <div className="w-7 h-7 rounded-full overflow-hidden flex-shrink-0 border border-white/10 bg-zinc-800 flex items-center justify-center">
                {m.avatar_url ? (
                  <img src={m.avatar_url} className="w-full h-full object-cover" alt="" />
                ) : (
                  <span className="text-white font-bold text-[10px] uppercase">
                    {(m.user_name || "I")[0]}
                  </span>
                )}
              </div>
              <div className="flex-1 group/msg relative">
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <p className="text-[11px] font-bold text-[#3fff8b]/80">{m.user_name}</p>
                </div>
                <p className="text-xs text-white font-medium leading-relaxed bg-[#0f0f0f] p-3 rounded-r-2xl rounded-bl-2xl border border-white/5">
                  {m.content}
                </p>
              </div>
            </div>
          ))}
          <div ref={chatEndRef} className="h-4" />
        </div>
      </div>

      <footer className="relative z-[110] shrink-0 border-t border-white/10 bg-[#111] px-4 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)]">
        <div className="pointer-events-none absolute inset-x-4 bottom-full mx-auto mb-2 max-w-md">
          <AnimatePresence initial={false} mode="wait">
            {chatNotice && (
              <motion.div key={chatNotice.id} initial={{ opacity: 0, y: reduceMotion ? 0 : 24 }} animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: reduceMotion ? 0 : -20 }} transition={{ duration: 0.2 }}>
                <button type="button" onClick={openChat} aria-label="Abrir nova mensagem do chat"
                  className="pointer-events-auto flex w-full items-center gap-3 rounded-2xl border border-emerald-400/30 bg-[#14221a] p-3 text-left shadow-xl hover:bg-[#1b3022] focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-emerald-400/15 text-emerald-300">
                    <MessageCircle size={19} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-emerald-200">{chatNotice.author}</span>
                    <span className="block truncate text-sm text-white">{chatNotice.content.trim() || "Enviou um anexo."}</span>
                  </span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <div className="mx-auto w-full max-w-2xl">
          <WarRoomMusicControl />
          <div role="group" aria-label="Controles da sala" className="mb-2 flex items-stretch gap-1 rounded-xl border border-white/10 bg-[#141b17] p-1">
            {canSpeak ? (
              <button type="button" onClick={() => void changeMicrophone(!isMicrophoneEnabled || microphoneInterrupted)}
                disabled={microphoneUnavailable} aria-label={audioLabel}
                className={cn(controlClass, microphoneLive && "bg-emerald-400/15")}>
                <span className={controlIconClass}>
                  {isMicrophoneEnabled ? <Mic size={19} aria-hidden="true" /> : <MicOff size={19} aria-hidden="true" />}
                </span>
                {voiceDetected ? "Transmitindo" : microphoneLive ? "Microfone ligado"
                  : audioConnected && isMicrophoneEnabled && microphoneInterrupted ? "Sem sinal" : "Microfone"}
              </button>
            ) : (
              <button type="button" disabled={speechBlocked || requestSending || hasPendingRequest} onClick={requestToSpeak} className={controlClass}>
                <span className={controlIconClass}><Hand size={19} aria-hidden="true" /></span>
                {speechBlocked ? "Fala bloqueada" : hasPendingRequest ? "Pedido enviado" : requestSending ? "Enviando…" : "Pedir a palavra"}
              </button>
            )}
            {videoEnabled && isCreator && (
              <WarRoomCameraControl roomId={roomData.id} connected={audioConnected} buttonClass={controlClass} iconClass={controlIconClass} />
            )}
            {isCreator && (supportsBibleProjection || projectionEnabled) && (
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <button type="button" className={cn(controlClass, activeProjection && "bg-emerald-400/15")}>
                    <span className={controlIconClass}><Presentation size={19} aria-hidden="true" /></span>
                    Projetar
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="top" sideOffset={10} aria-label="Projetar" className={menuClass}>
                  {projectionEnabled && !audioConnected && (
                    <DropdownMenuLabel className="max-w-56 whitespace-normal text-xs text-emerald-100/80">
                      Reconecte a sala para projetar slides ou compartilhar a tela.
                    </DropdownMenuLabel>
                  )}
                  {supportsBibleProjection && (
                    <DropdownMenuItem onSelect={() => setProjectionPicker("bible")} className={itemClass}
                      disabled={switchingProjection}
                      aria-label={bibleProjection ? "Trocar passagem" : "Projetar Bíblia"}>
                      <BookOpen size={17} aria-hidden="true" /> {bibleProjection ? "Trocar passagem bíblica" : "Bíblia"}
                    </DropdownMenuItem>
                  )}
                  {projectionEnabled && (
                    <>
                      <DropdownMenuItem onSelect={() => setProjectionPicker("slides")}
                        disabled={!audioConnected || activeProjection === "slides" || switchingProjection}
                        aria-label="Abrir apresentações" className={itemClass}>
                        <Presentation size={17} aria-hidden="true" /> Slides
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void screenShare.start(publish => activateProjection("screen", publish))}
                        disabled={!audioConnected || !screenShare.supported || activeProjection === "screen" || switchingProjection}
                        aria-label="Compartilhar tela"
                        aria-description={!screenShare.supported ? "A captura de tela não está disponível neste dispositivo." : undefined}
                        className={itemClass}>
                        <Monitor size={17} aria-hidden="true" />
                        <span>
                          Compartilhar tela
                          {!screenShare.supported && <span className="block text-xs text-zinc-300">Disponível em computadores compatíveis</span>}
                        </span>
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {!isCreator && (
              <button type="button" onClick={openChat} aria-label="Abrir conversa da sala" className={controlClass}>
                <span className={controlIconClass}><MessageCircle size={19} aria-hidden="true" /></span>
                Chat
              </button>
            )}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <button type="button" aria-label="Mais"
                  aria-description={pendingRequests.length > 0 ? `${pendingRequests.length} pedidos de fala pendentes` : undefined} className={controlClass}>
                  <span className={controlIconClass}><Ellipsis size={20} aria-hidden="true" /></span>
                  Mais
                  {pendingRequests.length > 0 && (
                    <span aria-hidden="true" className="absolute right-1.5 top-0.5 rounded-full bg-emerald-400 px-1.5 text-[10px] text-zinc-950">
                      {pendingRequests.length}
                    </span>
                  )}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="end" sideOffset={10} aria-label="Mais" className={menuClass}>
                <DropdownMenuItem onSelect={() => setModerationTab("users")} className={itemClass}>
                  <Users size={17} aria-hidden="true" /> Participantes
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setShowShare(true)} className={itemClass}>
                  <Share2 size={17} aria-hidden="true" /> Compartilhar convite
                </DropdownMenuItem>
                {canSpeak && (
                  <DropdownMenuItem onSelect={() => setShowMicTest(true)} className={itemClass}>
                    <Headphones size={17} aria-hidden="true" /> Testar áudio
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <form onSubmit={sendChatInput} className="flex items-center gap-2">
            {isCreator && (
              <button type="button" onClick={openChat} aria-label="Abrir conversa da sala" className="grid size-11 shrink-0 place-items-center rounded-xl border border-white/10 bg-zinc-900 text-emerald-300 hover:bg-zinc-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
                <MessageCircle size={20} aria-hidden="true" />
              </button>
            )}
            <input
              aria-label="Mensagem para a sala"
              name="room_message"
              autoComplete="off"
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Escreva sua intercessão…"
              className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/15 bg-zinc-900 px-3 py-2 text-base text-white placeholder:text-zinc-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
            />
            <button type="submit" disabled={!chatInput.trim() || chatSending} aria-label={chatSending ? "Enviando mensagem" : "Enviar mensagem"} className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#3fff8b] text-zinc-950 hover:bg-[#9dffc3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3fff8b] disabled:bg-[#3fff8b]/10 disabled:text-[#3fff8b]/75"><Send size={18} aria-hidden="true" /></button>
          </form>
        </div>
      </footer>

      {showShare && (
        <ShareModal
          isOpen={showShare}
          onClose={() => setShowShare(false)}
          url={roomShareUrl(roomId)}
          title={roomData.name}
          room={{ id: roomId, isPublic: roomData.visibility === "public" }}
        />
      )}
      {showMicTest && <MicCheckModal onClose={() => setShowMicTest(false)}
        microphoneInput={isMicrophoneEnabled ? microphoneInput : undefined}
        onRestartWithoutFilters={canSpeak && audioConnected && isMicrophoneEnabled ? () => void changeMicrophone(true, true) : undefined}
        restarting={micUpdating} />}
      <ChatOverlay show={showChatOverlay} onClose={() => setShowChatOverlay(false)} messages={messages} onSendMessage={handleSendMessage} />
      {moderationTab && <WarRoomSettings
        show
        initialTab={moderationTab}
        onClose={() => setModerationTab(null)}
        roomId={roomData.id}
        dbParticipants={dbParticipants}
        liveParticipants={onlineParticipants}
        pendingRequests={pendingRequests}
        onModerate={moderate}
        moderating={moderating}
        viewerId={user.id}
        creatorId={roomData.creator_id}
        isPrivate={roomData.visibility === 'private'}
        coverSettings={roomData.creator_id === user.id ? {
          creatorId: roomData.creator_id,
          currentPath: roomData.cover_path ?? null,
          onSaved: setCoverPath,
        } : undefined}
      />}

      <Dialog.Root open={showLeaveConfirmation} onOpenChange={setShowLeaveConfirmation}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[3000] bg-black/85 backdrop-blur-sm" />
          <Dialog.Content role="alertdialog" className="fixed left-1/2 top-1/2 z-[3001] w-[calc(100%_-_2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/10 bg-[#131313] p-6 text-white shadow-2xl">
            <Dialog.Title className="text-base font-bold">Sair da sala?</Dialog.Title>
            <Dialog.Description className="mt-2 text-sm text-zinc-300">Você será desconectado desta sala de oração.</Dialog.Description>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Dialog.Close type="button" className="min-h-11 rounded-lg border border-white/15 px-3 text-sm font-semibold text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3fff8b]">
                Continuar na sala
              </Dialog.Close>
              <button type="button" onClick={handleLeaveSilently} className="min-h-11 rounded-lg bg-red-500 px-3 text-sm font-semibold text-zinc-950 hover:bg-red-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400">
                Confirmar saída
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {showEndConfirmation && (
        <div className="fixed inset-0 z-[3000] bg-black/90 backdrop-blur-xl flex items-center justify-center p-6">
          <div className="w-full max-w-sm bg-[#131313] rounded-[2rem] p-8 flex flex-col items-center gap-6 border border-white/5 text-center shadow-2xl">
            <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center border border-red-500/20">
              <PhoneOff size={28} className="text-red-500" />
            </div>
            <div>
              <h3 className="text-white font-black text-lg mb-2 uppercase tracking-widest">Encerrar Sala?</h3>
              <p className="text-white/60 text-xs font-medium">Você é o criador desta sala. O que deseja fazer?</p>
            </div>
            <div className="flex flex-col gap-3 w-full mt-2">
              <button 
                onClick={handleEndRoom} 
                disabled={endingRoom}
                className="w-full py-4 bg-red-500 text-white rounded-full font-black text-[12px] uppercase tracking-widest shadow-[0_0_20px_rgba(239,68,68,0.3)] active:scale-95 transition-all"
              >
                {endingRoom ? "Encerrando…" : "Encerrar para Todos"}
              </button>
              <button 
                onClick={handleLeaveSilently} 
                disabled={endingRoom}
                className="w-full py-4 bg-[#3fff8b]/10 text-[#3fff8b] border border-[#3fff8b]/30 rounded-full font-black text-[12px] uppercase tracking-widest hover:bg-[#3fff8b]/20 active:scale-95 transition-all"
              >
                Sair (Manter Aberta)
              </button>
              <button 
                onClick={() => setShowEndConfirmation(false)} 
                disabled={endingRoom}
                className="w-full py-4 bg-transparent text-white/40 rounded-full font-bold text-[12px] uppercase tracking-widest hover:text-white transition-all mt-2"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
