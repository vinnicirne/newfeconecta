import { useEffect } from 'react';
import type { LocalParticipant } from 'livekit-client';
import type { WarRoomRole } from './useWarRoomRealtime';

export function useMicrophoneControl(
  localParticipant: LocalParticipant | undefined,
  myRole: WarRoomRole
) {
  useEffect(() => {
    const canSpeak = myRole === 'creator' || myRole === 'admin' || myRole === 'speaker';
    if (!canSpeak && localParticipant?.isMicrophoneEnabled) {
      void localParticipant.setMicrophoneEnabled(false).catch(error => {
        console.error("Erro ao silenciar o microfone:", error);
      });
    }
  }, [myRole, localParticipant]);
}
