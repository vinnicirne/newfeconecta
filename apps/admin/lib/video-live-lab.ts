export const VIDEO_LIVE_LAB_PATH = "/laboratorio/lives";
export const VIDEO_LIVE_LAB_SOCKET = "ws://127.0.0.1:7880";

export function videoLiveLabEnabled(host: string | null) {
  return process.env.NODE_ENV === "development" && process.env.FECONECTA_VIDEO_LIVES === "1"
    && /^127\.0\.0\.1:\d{1,5}$/.test(host ?? "");
}
