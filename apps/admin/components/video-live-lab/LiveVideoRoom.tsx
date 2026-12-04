"use client";

import {
  LiveKitRoom, RoomAudioRenderer, StartAudio, TrackToggle, VideoTrack,
  useConnectionState, useLocalParticipant, useTracks,
} from "@livekit/components-react";
import { ConnectionState, DisconnectReason, Track } from "livekit-client";
import { useState } from "react";
import { VideoOff } from "lucide-react";
import { liveSecondaryButton } from "./styles";

const cameraSource = [Track.Source.Camera];
const localConnectOptions = { rtcConfig: { iceServers: [] } };

function HostControls({ disabled }: { disabled: boolean }) {
  const { isCameraEnabled, isMicrophoneEnabled } = useLocalParticipant();
  const [error, setError] = useState("");

  return (
    <div className="flex flex-wrap gap-2">
      <TrackToggle source={Track.Source.Camera} className={liveSecondaryButton} disabled={disabled} showIcon={false}
        aria-pressed={isCameraEnabled} onClick={() => setError("")}
        onDeviceError={() => setError("Não foi possível acessar a câmera. Verifique a permissão no navegador.")}>
        {isCameraEnabled ? "Desligar câmera" : "Ligar câmera"}
      </TrackToggle>
      <TrackToggle source={Track.Source.Microphone} className={liveSecondaryButton} disabled={disabled} showIcon={false}
        aria-pressed={isMicrophoneEnabled} onClick={() => setError("")}
        onDeviceError={() => setError("Não foi possível acessar o microfone. Verifique a permissão no navegador.")}>
        {isMicrophoneEnabled ? "Silenciar microfone" : "Ligar microfone"}
      </TrackToggle>
      {error && <p role="alert" className="basis-full text-sm text-rose-300">{error}</p>}
    </div>
  );
}

function VideoStage({ isHost }: { isHost: boolean }) {
  const connection = useConnectionState();
  const tracks = useTracks(cameraSource);
  const camera = tracks.find(({ participant }) => participant.identity === "host");
  const connected = connection === ConnectionState.Connected;
  const showVideo = camera && !camera.publication.isMuted;

  return (
    <>
      <div className="mt-5 grid aspect-video place-items-center overflow-hidden rounded-2xl border border-slate-700 bg-slate-900">
        {showVideo ? (
          <VideoTrack trackRef={camera} playsInline muted className="h-full w-full object-contain" />
        ) : (
          <p className="flex flex-col items-center gap-2 px-4 text-center text-sm text-slate-300" role="status">
            <VideoOff aria-hidden="true" />
            {!connected ? "Conectando ao vídeo…" : isHost ? "Câmera desligada" : "Aguardando a câmera do anfitrião"}
          </p>
        )}
      </div>
      <div className="mt-4">
        {isHost ? <HostControls disabled={!connected} /> : <>
          <RoomAudioRenderer />
          <StartAudio label="Ativar som da live" className={liveSecondaryButton} />
        </>}
      </div>
    </>
  );
}

export default function LiveVideoRoom({ url, token, isHost, onClose }: {
  url: string;
  token: string;
  isHost: boolean;
  onClose: (ended: boolean) => void;
}) {
  return (
    <LiveKitRoom serverUrl={url} token={token} connect connectOptions={localConnectOptions}
      onDisconnected={(reason) => {
        if (reason !== DisconnectReason.CLIENT_INITIATED) onClose(reason === DisconnectReason.ROOM_DELETED);
      }}
      onError={() => onClose(false)}>
      <VideoStage isHost={isHost} />
    </LiveKitRoom>
  );
}
