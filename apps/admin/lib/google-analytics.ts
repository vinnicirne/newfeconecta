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

export interface AnalyticsTotals {
  users: number;
  sessions: number;
  views: number;
  engagementRate: number;
}

export interface AnalyticsReport {
  property: string;
  totals: AnalyticsTotals;
  channels: (AnalyticsTotals & { label: string })[];
  hosts: (AnalyticsTotals & { label: string })[];
}
