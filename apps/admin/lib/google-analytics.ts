export const analyticsPeriods = [7, 28, 90] as const;
// Conta GA4 FéConecta (418126718), propriedade FéConecta (566764777).
export const analyticsAccountId = "418126718";
export const analyticsPropertyId = "566764777";
export const analyticsMeasurementId = process.env.NEXT_PUBLIC_GOOGLE_ANALYTICS_ID || "G-8080FRJYTV";

export function analyticsPage(hostname: string, pathname: string) {
  if (!["www.feconecta.com.br", "feconecta.com.br", "newfeconecta.vercel.app"].includes(hostname)) return null;
  if (["/", "/about", "/privacy", "/terms", "/suporte", "/valores"].includes(pathname)) return pathname;
  if (/^\/(?:biblia|bible)(?:\/|$)/.test(pathname)) return "/biblia";
  if (/^\/culto\/[^/]+$/.test(pathname)) return "/culto";
  return null;
}

const acquisitionDomains = [
  "google.com", "google.com.br", "bing.com", "yahoo.com", "duckduckgo.com",
  "facebook.com", "instagram.com", "youtube.com", "tiktok.com", "t.co",
];

export function analyticsReferrer(value: string) {
  try {
    const url = new URL(value);
    const known = acquisitionDomains.some(domain => url.hostname === domain || url.hostname.endsWith(`.${domain}`));
    return known && url.protocol === "https:" && !url.port ? url.origin + "/" : "";
  } catch {
    return "";
  }
}

export interface AnalyticsTotals {
  users: number;
  sessions: number;
  views: number;
  engagementRate: number;
}

export type AnalyticsBreakdown = AnalyticsTotals & { label: string };

export interface AnalyticsComparison {
  totals: AnalyticsTotals | null;
  previousTotals: AnalyticsTotals | null;
  channels: AnalyticsBreakdown[];
}

export interface AnalyticsReport extends AnalyticsComparison {
  property: string;
  hosts: AnalyticsBreakdown[];
  previousHosts: AnalyticsBreakdown[];
  daily: AnalyticsBreakdown[];
  pages: AnalyticsBreakdown[];
}
