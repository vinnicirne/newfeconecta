import { NextResponse } from "next/server";
import { GoogleReportError, googleReportJson, googleTokenProvider, requireGoogleReportAdmin } from "@/lib/google-reporting-server";
import {
  searchPeriods,
  searchProperties,
  type SearchInspection,
  type SearchMetrics,
  type SearchProperty,
  type SearchReport,
} from "@/lib/google-search-console";

export const dynamic = "force-dynamic";

// Google Search Console (somente leitura, Admin do FéConecta).
// Conta Google administradora: viniciuscirne@gmail.com.
// Projeto Google Cloud: feconecta-producao (gen-lang-client-0720595242).
// Conta de serviço: feconecta-search-console@gen-lang-client-0720595242.iam.gserviceaccount.com.
const getGoogleToken = googleTokenProvider(
  "GOOGLE_SEARCH_CONSOLE_SERVICE_ACCOUNT_JSON",
  "https://www.googleapis.com/auth/webmasters.readonly",
  "Google Search Console",
);

function inspectionUrl(value: string, property: SearchProperty) {
  const url = value.length <= 2048 && URL.canParse(value) ? new URL(value) : null;
  const expectedHost = new URL(searchProperties[property].homepage).hostname;
  const allowedHost = url?.hostname === expectedHost || (property === "web" && url?.hostname === "feconecta.com.br");
  if (!url || !allowedHost || !["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port || url.hash) {
    throw new GoogleReportError("Informe uma URL completa da propriedade selecionada, sem fragmento.", 400);
  }
  if (property === "legacy" && url.protocol !== "https:") {
    throw new GoogleReportError("As URLs da propriedade antiga devem começar com https://.", 400);
  }
  return url.href;
}

function reportDates(days: number) {
  const local = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts();
  const date = Object.fromEntries(local.map(part => [part.type, part.value]));
  const today = Date.UTC(Number(date.year), Number(date.month) - 1, Number(date.day));
  const back = (count: number) => new Date(today - count * 86400000).toISOString().slice(0, 10);
  return { startDate: back(days), endDate: back(1) };
}

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request) {
  try {
    await requireGoogleReportAdmin(request);
    const params = new URL(request.url).searchParams;
    const property = params.get("property") ?? "web";
    const days = Number(params.get("days") ?? "28");
    if (property !== "web" && property !== "legacy") return json({ error: "Propriedade inválida." }, 400);
    if (!searchPeriods.some(period => period === days)) return json({ error: "Período inválido." }, 400);

    const inspect = params.get("inspect");
    const target = inspect === null ? null : inspectionUrl(inspect, property);
    const site = searchProperties[property].property;
    const token = await getGoogleToken();

    if (target) {
      const result = await googleReportJson<{ inspectionResult?: { indexStatusResult?: SearchInspection } }>(
        "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", token,
        { inspectionUrl: target, siteUrl: site, languageCode: "pt-BR" },
      );
      return json(result.inspectionResult?.indexStatusResult ?? {});
    }

    const dates = reportDates(days);
    const base = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}`;
    const query = (dimensions: string[], rowLimit: number) =>
      googleReportJson<{ rows?: SearchMetrics[] }>(`${base}/searchAnalytics/query`, token, {
        ...dates, type: "web", dataState: "final", dimensions, rowLimit,
      });
    const [totals, daily, queries, pages, sitemaps] = await Promise.all([
      query([], 1), query(["date"], days), query(["query"], 10), query(["page"], 10),
      googleReportJson<{ sitemap?: SearchReport["sitemaps"] }>(`${base}/sitemaps`, token),
    ]);
    const report: SearchReport = {
      ...dates,
      totals: totals.rows?.[0] ?? null,
      daily: daily.rows ?? [],
      queries: queries.rows ?? [],
      pages: pages.rows ?? [],
      sitemaps: sitemaps.sitemap ?? [],
    };
    return json(report);
  } catch (error) {
    if (error instanceof GoogleReportError) return json({ error: error.message }, error.status);
    return json({ error: "Não foi possível consultar o Google Search Console. Tente novamente." }, 502);
  }
}
