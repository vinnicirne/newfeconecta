"use client";

import { useState, type ReactNode } from "react";
import { useLocalParticipant, useTracks, VideoTrack } from "@livekit/components-react";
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

export function WarRoomOrganizerCamera({ organizerId, fallback }: { organizerId: string; fallback: ReactNode }) {
  const camera = useTracks(cameraSource).find(({ participant }) => participant.identity === organizerId);
  if (!camera?.publication.track || camera.publication.isMuted) return fallback;

  return (
    <div role="region" aria-label="Vídeo do organizador" className="size-full bg-black">
      <VideoTrack trackRef={camera} autoPlay playsInline muted className="size-full object-cover" />
    </div>
  );
}
