import React from 'react';
import { usePlayerStore } from '@/modules/femusic/infrastructure/state/usePlayerStore';
import { AudioPlayerRefs } from '../types';
import { useLiveListening } from '../hooks/useLiveListening';

interface Props extends AudioPlayerRefs {
  handleTimeUpdate: (e: React.SyntheticEvent<HTMLAudioElement>) => void;
  handleLoadedMetadata: (e: React.SyntheticEvent<HTMLAudioElement>) => void;
  handleEnded: () => void;
  onError: (e: React.SyntheticEvent<HTMLAudioElement>) => void;
}

export function HiddenAudioElements({
  audioARef,
  audioBRef,
  isCrossfading,
  getActiveAudio,
  handleTimeUpdate,
  handleLoadedMetadata,
  handleEnded,
  onError,
}: Props) {
  const listening = useLiveListening(getActiveAudio);
  const onTimeUpdate = (e: React.SyntheticEvent<HTMLAudioElement>) => {
    listening.observe(e.currentTarget);
    handleTimeUpdate(e);
  };
  const onMediaEnd = (e: React.SyntheticEvent<HTMLAudioElement>) => {
    listening.stop(e.currentTarget, true);
    handleEnded();
  };
  const onMediaError = (e: React.SyntheticEvent<HTMLAudioElement>) => {
    listening.stop(e.currentTarget, true);
    onError(e);
  };
  const onMediaInterrupted = (e: React.SyntheticEvent<HTMLAudioElement>) => listening.stop(e.currentTarget);

  const onPlay = (e: React.SyntheticEvent<HTMLAudioElement>) => {
    const active = getActiveAudio();
    if (active && e.currentTarget !== active) return;
    usePlayerStore.setState({ isPlaying: true });
  };

  const onPlaying = (e: React.SyntheticEvent<HTMLAudioElement>) => {
    const active = getActiveAudio();
    if (active && e.currentTarget !== active) return;
    usePlayerStore.setState({ isPlaying: true });

    if (typeof window !== 'undefined') {
      import('@jofr/capacitor-media-session').then(({ MediaSession }) => {
        import('@capacitor/core').then(({ Capacitor }) => {
          if (Capacitor.getPlatform() !== 'web') {
            MediaSession.setPlaybackState({ playbackState: 'playing' })
              .catch(e => console.warn('[MediaSession] Erro onPlaying:', e));
          }
        });
      });
    }
  };

  const onPause = (e: React.SyntheticEvent<HTMLAudioElement>) => {
    onMediaInterrupted(e);
    const active = getActiveAudio();
    // Se o elemento pausado não for o áudio ativo, ignora completamente
    if (!active || e.currentTarget !== active) {
      return;
    }
    const { isLoading, currentTrack } = usePlayerStore.getState();
    if (isCrossfading.current || isLoading || !currentTrack) {
      return;
    }
    usePlayerStore.setState({ isPlaying: false });
  };


  return (
    <>
      <audio
        ref={audioARef}
        onTimeUpdate={onTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onDurationChange={handleLoadedMetadata}
        onLoadedData={handleLoadedMetadata}
        onCanPlay={handleLoadedMetadata}
        onEnded={onMediaEnd}
        onError={onMediaError}
        onWaiting={onMediaInterrupted}
        onSeeking={onMediaInterrupted}
        onPlay={onPlay}
        onPlaying={onPlaying}
        onPause={onPause}
        className="hidden"
        preload="none"
        playsInline
        {...({ disableRemotePlayback: true } as any)}
      />
      <audio
        ref={audioBRef}
        onTimeUpdate={onTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onDurationChange={handleLoadedMetadata}
        onLoadedData={handleLoadedMetadata}
        onCanPlay={handleLoadedMetadata}
        onEnded={onMediaEnd}
        onError={onMediaError}
        onWaiting={onMediaInterrupted}
        onSeeking={onMediaInterrupted}
        onPlay={onPlay}
        onPlaying={onPlaying}
        onPause={onPause}
        className="hidden"
        preload="none"
        playsInline
        {...({ disableRemotePlayback: true } as any)}
      />
    </>
  );
}
