import base from "./playwright.config";
import { defineConfig } from "@playwright/test";

const roomPort = Number(process.env.FECONECTA_WAR_ROOM_PORT ?? 3018);
const mockPort = Number(process.env.FECONECTA_WAR_ROOM_MOCK_PORT ?? 54328);
const url = `http://127.0.0.1:${roomPort}`;
const supabaseUrl = `http://127.0.0.1:${mockPort}`;
const interactivePreview = process.env.FECONECTA_WAR_ROOM_PREVIEW === "1";

export default defineConfig({
  ...base,
  testMatch: "war-room-projection.spec.ts",
  reporter: "list",
  retries: 0,
  workers: 1,
  projects: [{ name: "chromium" }],
  use: {
    ...base.use,
    baseURL: url,
    headless: !interactivePreview,
    viewport: interactivePreview ? null : base.use?.viewport,
    trace: interactivePreview ? "off" : "retain-on-failure",
    screenshot: interactivePreview ? "off" : "only-on-failure",
    launchOptions: interactivePreview ? undefined : {
      args: [
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
        // The automated media fixture runs on this machine's loopback and private addresses.
        "--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets,LocalNetworkAccessChecksWebRTC",
      ],
    },
  },
  webServer: {
    command: `npm exec -- next dev --hostname 127.0.0.1 --port ${roomPort}`,
    url: `${url}/about`,
    timeout: 120_000,
    env: {
      FECONECTA_E2E: "1",
      FECONECTA_WAR_ROOM_VIDEO: "1",
      NEXT_PUBLIC_SUPABASE_URL: supabaseUrl,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "local-war-room-test",
      SUPABASE_SERVICE_ROLE_KEY: "local-war-room-test",
      NEXT_PUBLIC_LIVEKIT_URL: "ws://127.0.0.1:7880",
      LIVEKIT_API_KEY: "video_lab",
      LIVEKIT_API_SECRET: "local-video-lab-only-0123456789abcdef",
    },
  },
});
