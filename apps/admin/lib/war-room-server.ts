import { createClient } from "@supabase/supabase-js";
import { RoomServiceClient, TrackSource } from "livekit-server-sdk";

export function warRoomServices() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const host = process.env.NEXT_PUBLIC_LIVEKIT_URL;
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;

  if (!url || !serviceRole || !host || !apiKey || !apiSecret) {
    throw new Error("Serviço da Sala de Guerra indisponível.");
  }

  return {
    db: createClient(url, serviceRole, { auth: { persistSession: false, autoRefreshToken: false } }),
    liveKit: new RoomServiceClient(host, apiKey, apiSecret),
    apiKey,
    apiSecret,
  };
}

export const warRoomMediaName = (id: string) => `war-room-${id}`;

export function warRoomMediaPermissions(canSpeak: boolean, canPresent = false, canUseCamera = false) {
  const canPublishSources: TrackSource[] = [];
  if (canSpeak) canPublishSources.push(TrackSource.MICROPHONE);
  if (canUseCamera) canPublishSources.push(TrackSource.CAMERA);
  if (canPresent) canPublishSources.push(TrackSource.SCREEN_SHARE);
  return { canPublish: canPublishSources.length > 0, canPublishSources, canPublishData: false, canSubscribe: true };
}
