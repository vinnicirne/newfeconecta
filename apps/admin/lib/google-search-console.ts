export const searchProperties = {
  web: {
    label: "feconecta.com.br",
    property: "sc-domain:feconecta.com.br",
    homepage: "https://www.feconecta.com.br/",
  },
  legacy: {
    label: "newfeconecta.vercel.app",
    property: "https://newfeconecta.vercel.app/",
    homepage: "https://newfeconecta.vercel.app/",
  },
} as const;

export type SearchProperty = keyof typeof searchProperties;
export const searchPeriods = [7, 28, 90] as const;
export const searchTargets = [
  { label: "FéConecta", expression: "(?i)^f[ée][[:space:]]*conecta$" },
  { label: "rede social cristã", expression: "(?i)^rede[[:space:]]+social[[:space:]]+crist[ãa]$" },
] as const;

export interface SearchMetrics {
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
  keys?: string[];
}

export interface SearchComparison {
  startDate: string;
  endDate: string;
  previousStartDate: string;
  previousEndDate: string;
  totals: SearchMetrics | null;
  previousTotals: SearchMetrics | null;
  movers: { url: string; clicks: number; previousClicks: number }[];
}

export interface SearchTargetReport {
  label: string;
  daily: SearchMetrics[];
  totals: SearchMetrics | null;
  previousTotals: SearchMetrics | null;
}

export interface SearchReport extends SearchComparison {
  daily: SearchMetrics[];
  queries: SearchMetrics[];
  pages: SearchMetrics[];
  opportunities: SearchMetrics[];
  targets: SearchTargetReport[];
  sitemaps: {
    path: string;
    lastDownloaded?: string;
    errors?: string;
    warnings?: string;
    isPending?: boolean;
  }[];
}

export interface SearchInspection {
  coverageState?: string;
  verdict?: string;
  lastCrawlTime?: string;
  googleCanonical?: string;
  userCanonical?: string;
  robotsTxtState?: string;
}

export function searchConsoleLink(property: SearchProperty, report = "") {
  const resource = encodeURIComponent(searchProperties[property].property);
  return `https://search.google.com/search-console${report}?resource_id=${resource}&hl=pt-br`;
}
