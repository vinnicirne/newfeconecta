"use client";

import Link from "next/link";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { analyticsMeasurementId as measurementId, analyticsPage, analyticsReferrer } from "@/lib/google-analytics";

const storageKey = "fc-analytics-consent";
const validId = /^G-[A-Z0-9]{5,20}$/.test(measurementId);
type Choice = "granted" | "denied";
type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
};

function setTrackingDisabled(disabled: boolean) {
  Reflect.set(window, `ga-disable-${measurementId}`, disabled);
}

export function GoogleAnalytics() {
  const pathname = usePathname();
  const [host, setHost] = useState("");
  const [choice, setChoice] = useState<Choice | null>(null);
  const initialized = useRef(false);
  const lastPath = useRef<string | null>(null);
  const page = pathname ? analyticsPage(host, pathname) : null;

  useEffect(() => {
    if (!validId) return;
    setHost(window.location.hostname);
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved === "granted" || saved === "denied") setChoice(saved);
    } catch {}
  }, []);

  useEffect(() => {
    if (!page || choice !== "granted") {
      lastPath.current = null;
      if (initialized.current) setTrackingDisabled(true);
      return;
    }
    const browser = window as AnalyticsWindow;
    const referrer = analyticsReferrer(document.referrer);
    setTrackingDisabled(false);
    if (!initialized.current) {
      browser.dataLayer ||= [];
      browser.gtag = function () { browser.dataLayer?.push(arguments); };
      browser.gtag("consent", "default", {
        analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied",
      });
      browser.gtag("consent", "update", { analytics_storage: "granted" });
      browser.gtag("js", new Date());
      browser.gtag("config", measurementId, {
        send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false,
        page_location: window.location.origin + "/", page_referrer: referrer, page_title: "FéConecta",
      });
      initialized.current = true;
    }
    if (lastPath.current !== pathname) {
      lastPath.current = pathname;
      browser.gtag?.("event", "page_view", {
        page_location: window.location.origin + page, page_referrer: referrer, page_title: "FéConecta",
      });
    }
  }, [choice, page, pathname]);

  function save(next: Choice) {
    if (next === "denied") setTrackingDisabled(true);
    try { localStorage.setItem(storageKey, next); } catch {}
    setChoice(next);
  }

  if (!validId || !page) return null;
  const preferences = pathname === "/privacy";
  return (
    <>
      {choice === "granted" && (
        <Script src={`https://www.googletagmanager.com/gtag/js?id=${measurementId}`} strategy="afterInteractive" referrerPolicy="no-referrer" />
      )}
      {(choice === null || preferences) && (
        <aside aria-label="Preferências de medição" className="fixed inset-x-3 bottom-[max(5rem,env(safe-area-inset-bottom))] z-[95] mx-auto max-w-xl rounded-xl border border-border bg-card p-4 text-sm text-foreground shadow-xl">
          <p>
            Podemos usar o Google Analytics para medir visitas às páginas públicas? Você pode mudar sua escolha na{" "}
            <Link href="/privacy" className="underline">página de privacidade</Link>.
          </p>
          {preferences && choice && <p className="mt-1 text-muted-foreground">{choice === "granted" ? "Medição permitida" : "Medição desativada"}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => save("denied")} className="rounded-lg border border-border px-3 py-2 font-semibold">Recusar medição</button>
            <button type="button" onClick={() => save("granted")} className="rounded-lg bg-whatsapp-teal px-3 py-2 font-semibold text-white">Permitir medição</button>
          </div>
        </aside>
      )}
    </>
  );
}
