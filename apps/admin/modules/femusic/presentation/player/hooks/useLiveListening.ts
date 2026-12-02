import { useEffect, useRef } from "react";
import { useSessionUserId } from "@/components/auth-guard";
import { supabase } from "@/lib/supabase";
import { usePlayerStore } from "../../../infrastructure/state/usePlayerStore";

const signalIntervalMs = 5_000;

interface Playback {
  id: string;
  key: string;
  observedPosition: number;
  lastSentAt: number;
  announced: boolean;
}

export function useLiveListening(getActiveAudio: () => HTMLAudioElement | null) {
  const userId = useSessionUserId();
  const playback = useRef<Playback>();
  const requests = useRef(Promise.resolve());

  function send(name: "signal_femusic_playback" | "stop_femusic_playback", parameters: Record<string, string | number>) {
    requests.current = requests.current.then(async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!userId || session?.user.id !== userId) return;
      await supabase.rpc(name, parameters).abortSignal(AbortSignal.timeout(4_000));
    }).catch(() => {});
  }

  function stop(audio?: HTMLAudioElement, finished = false) {
    if (audio && audio !== getActiveAudio()) return;
    const current = playback.current;
    if (!current) return;
    if (current.announced) send("stop_femusic_playback", { p_playback: current.id });
    if (finished) playback.current = undefined;
    else {
      current.observedPosition = -1;
      current.announced = false;
    }
  }

  function observe(audio: HTMLAudioElement) {
    if (!userId || !globalThis.crypto?.randomUUID || audio !== getActiveAudio()) return;
    const { isLoading, currentTrack } = usePlayerStore.getState();
    const track = currentTrack?.providerTrackId || currentTrack?.id;
    if (!currentTrack || !track || isLoading || audio.paused || audio.ended || audio.seeking || audio.readyState < 2) return;
    if (audio.muted || audio.volume === 0) {
      stop(audio);
      return;
    }
    const position = Math.round(audio.currentTime * 1000);
    if (!Number.isFinite(position) || position < 0) return;

    const key = `${currentTrack.provider}:${track}:${audio.currentSrc}`;
    if (!playback.current || playback.current.key !== key) {
      stop(audio, true);
      playback.current = { id: globalThis.crypto.randomUUID(), key, observedPosition: position, lastSentAt: 0, announced: false };
      return;
    }
    const current = playback.current;
    const advanced = current.observedPosition >= 0 && position > current.observedPosition;
    current.observedPosition = position;
    if (!advanced) return;
    const now = performance.now();
    if (current.announced && now - current.lastSentAt < signalIntervalMs) return;

    current.announced = true;
    current.lastSentAt = now;
    send("signal_femusic_playback", {
      p_playback: current.id, p_provider: currentTrack.provider || "youtube", p_track: track,
      p_title: currentTrack.title, p_artist: currentTrack.artist, p_position_ms: position,
    });
  }

  useEffect(() => {
    if (!userId) return;
    const unsubscribe = usePlayerStore.subscribe((state, previous) => {
      if (state.currentTrack !== previous.currentTrack || (state.isLoading && !previous.isLoading)) stop(undefined, true);
      else if (!state.isPlaying && previous.isPlaying) stop();
    });
    return () => { unsubscribe(); stop(undefined, true); };
  }, [userId]);

  return { observe, stop };
}
