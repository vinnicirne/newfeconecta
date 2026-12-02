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

export interface SearchMetrics {
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
  keys?: string[];
}

export interface SearchReport {
  startDate: string;
  endDate: string;
  totals: SearchMetrics | null;
  daily: SearchMetrics[];
  queries: SearchMetrics[];
  pages: SearchMetrics[];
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
