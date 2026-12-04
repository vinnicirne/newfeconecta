import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "video-live-lab.spec.ts",
  reporter: "list",
  timeout: 90_000,
  use: {
    baseURL: "http://127.0.0.1:3015",
    viewport: { width: 375, height: 812 },
    launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
  },
});
