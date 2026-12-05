export type WarRoomTiming = {
  created_at: string;
  scheduled_at?: string | null;
  duration_minutes?: number | null;
  status: string;
};

export const warRoomListKey = (viewerId: string | null) => ["war-room-list", viewerId] as const;

export const warRoomStart = (room: WarRoomTiming) => room.scheduled_at ?? room.created_at;

export const warRoomEndTime = (room: WarRoomTiming) =>
  Date.parse(warRoomStart(room)) + (room.duration_minutes || 60) * 60_000;

export function warRoomPhase(room: WarRoomTiming, now = Date.now()) {
  if (room.status !== "active" || !(now < warRoomEndTime(room))) return "ended";
  return now < Date.parse(warRoomStart(room)) ? "scheduled" : "live";
}

const roomDateFormat = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short",
});

export function formatWarRoomDate(value: string) {
  return roomDateFormat.format(new Date(value));
}
