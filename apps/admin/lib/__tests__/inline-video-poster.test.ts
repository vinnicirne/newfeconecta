import { describe, expect, it } from "vitest";
import { inlineVideoPoster } from "@/lib/inline-video-poster";

describe("inline video covers", () => {
  it("gives Android WebView an explicit image even without a saved cover", () => {
    expect(inlineVideoPoster()).toMatch(/^data:image\/png;base64,/);
    expect(inlineVideoPoster(null, "", "android-webview-video-poster:default_video_poster/1")).toBe(inlineVideoPoster());
  });

  it("preserves the original cover and uses the highlighted story cover if needed", () => {
    expect(inlineVideoPoster(" https://cdn.example/video.webp ", "/images/highlight.png")).toBe("https://cdn.example/video.webp");
    expect(inlineVideoPoster(null, "/images/highlight.png")).toBe("/images/highlight.png");
  });
});
