export function warRoomVideoEnabled() {
  return process.env.NODE_ENV === "development" && process.env.FECONECTA_WAR_ROOM_VIDEO === "1";
}
