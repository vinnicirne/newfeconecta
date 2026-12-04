"use client";

import { useState } from "react";
import { useLocalParticipant, useTracks, VideoTrack, type TrackReference } from "@livekit/components-react";
import { Track } from "livekit-client";
import { Video, VideoOff } from "lucide-react";
import { toast } from "sonner";

const cameraSource = [Track.Source.Camera];

export function WarRoomCameraControl({ connected, buttonClass, iconClass }: {
  connected: boolean;
  buttonClass: string;
  iconClass: string;
}) {
  const { localParticipant, isCameraEnabled } = useLocalParticipant();
  const [updating, setUpdating] = useState(false);

  async function toggleCamera() {
    if (updating || !connected) return;
    setUpdating(true);
    try {
      const track = localParticipant.getTrackPublication(Track.Source.Camera)?.track;
      if (isCameraEnabled && track) await localParticipant.unpublishTrack(track, true);
      else await localParticipant.setCameraEnabled(!isCameraEnabled);
    } catch {
      toast.error(isCameraEnabled ? "Não foi possível desligar a câmera." : "Não foi possível ligar a câmera. Confira a permissão e o dispositivo.");
    } finally {
      setUpdating(false);
    }
  }

  return (
    <button type="button" className={buttonClass} onClick={() => void toggleCamera()} disabled={!connected || updating}
      aria-label={isCameraEnabled ? "Desligar câmera" : "Ligar câmera"} aria-busy={updating}>
      <span className={iconClass}>{isCameraEnabled ? <Video size={19} aria-hidden="true" /> : <VideoOff size={19} aria-hidden="true" />}</span>
      {updating ? "Aguarde…" : "Câmera"}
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
