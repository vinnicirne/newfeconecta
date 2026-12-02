"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useSessionUserId } from "@/components/auth-guard";
import { activityPage } from "@/lib/user-activity";
import { supabase } from "@/lib/supabase";
import { usePlayerStore } from "@/modules/femusic/infrastructure/state/usePlayerStore";

const heartbeatMs = 60_000;
const navigationThrottleMs = 1_250;

export function PresenceTracker() {
  const userId = useSessionUserId();
  const pathname = usePathname();
  const musicFullscreen = usePlayerStore(state => state.isFullScreen);
  const page = activityPage(pathname, musicFullscreen);
  const lastSignal = useRef({ userId: "", sentAt: 0 });

  useEffect(() => {
    if (!userId || !page || !globalThis.crypto?.randomUUID) return;
    const id = userId;
    const visit = globalThis.crypto.randomUUID();

    async function sendSignal() {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      const now = Date.now();
      if (lastSignal.current.userId === id && now - lastSignal.current.sentAt < navigationThrottleMs) return;
      lastSignal.current = { userId: id, sentAt: now };
      await supabase.rpc("record_user_activity", { p_page: page, p_visit: visit });
    }

    const wait = lastSignal.current.userId === userId
      ? Math.max(0, navigationThrottleMs - (Date.now() - lastSignal.current.sentAt))
      : 0;
    const navigationTimer = window.setTimeout(sendSignal, wait);
    const heartbeatTimer = window.setInterval(sendSignal, heartbeatMs);
    document.addEventListener("visibilitychange", sendSignal);
    window.addEventListener("online", sendSignal);

    return () => {
      window.clearTimeout(navigationTimer);
      window.clearInterval(heartbeatTimer);
      document.removeEventListener("visibilitychange", sendSignal);
      window.removeEventListener("online", sendSignal);
    };
  }, [userId, pathname, page]);

  return null;
}
