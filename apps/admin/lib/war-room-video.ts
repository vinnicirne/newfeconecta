export function warRoomProjectionEnabled() {
  if (process.env.NODE_ENV === "development") return process.env.FECONECTA_WAR_ROOM_VIDEO === "1";
  return process.env.NEXT_PUBLIC_LIVEKIT_URL?.startsWith("wss://") === true;
}

export function warRoomVideoEnabled() {
  if (process.env.FECONECTA_WAR_ROOM_VIDEO !== "1") return false;
  if (process.env.NODE_ENV === "development") return true;
  return process.env.FECONECTA_WAR_ROOM_VIDEO_PRODUCTION === "1"
    && Boolean(process.env.WAR_ROOM_CAMERA_CRON_SECRET)
    && process.env.NEXT_PUBLIC_LIVEKIT_URL?.startsWith("wss://") === true;
}
