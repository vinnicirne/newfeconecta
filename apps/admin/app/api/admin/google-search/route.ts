import { NextResponse } from "next/server";
import { GoogleReportError, googleReportJson, googleTokenProvider, requireGoogleReportAdmin } from "@/lib/google-reporting-server";
import {
  searchPeriods,
  searchProperties,
  searchTargets,
  type SearchComparison,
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

function reportDates(days: number, offset = 0) {
  const local = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts();
  const date = Object.fromEntries(local.map(part => [part.type, part.value]));
  const today = Date.UTC(Number(date.year), Number(date.month) - 1, Number(date.day));
  // Deixa os três dias mais recentes fora de ambos os períodos para reduzir atraso de consolidação.
  const back = (count: number) => new Date(today - (count + offset) * 86400000).toISOString().slice(0, 10);
  return { startDate: back(days + 3), endDate: back(4) };
}

function sumSearchRows(rows: SearchMetrics[]) {
  if (!rows.length) return null;
  const total = rows.reduce((sum, row) => ({
    clicks: sum.clicks + row.clicks,
    impressions: sum.impressions + row.impressions,
    weightedPosition: sum.weightedPosition + row.position * row.impressions,
  }), { clicks: 0, impressions: 0, weightedPosition: 0 });
  return {
    clicks: total.clicks,
    impressions: total.impressions,
    ctr: total.impressions ? total.clicks / total.impressions : 0,
    position: total.impressions ? total.weightedPosition / total.impressions : 0,
  };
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
    const previousDates = reportDates(days, days);
    const base = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}`;
    const query = (dimensions: string[], rowLimit: number, period = dates, expression?: string) =>
      googleReportJson<{ rows?: SearchMetrics[] }>(`${base}/searchAnalytics/query`, token, {
        ...period, type: "web", dataState: "final", dimensions, rowLimit,
        ...(expression ? {
          dimensionFilterGroups: [{ filters: [{ dimension: "query", operator: "includingRegex", expression }] }],
        } : {}),
      }).then(result => result.rows ?? []);
    const comparison = Promise.all([query([], 1), query([], 1, previousDates), query(["page"], 100), query(["page"], 100, previousDates)])
      .then(([totals, previousTotals, pages, previousPages]) => {
        const previousByUrl = new Map(previousPages.map(row => [row.keys?.[0], row.clicks]));
        const summary: SearchComparison = {
          ...dates,
          previousStartDate: previousDates.startDate,
          previousEndDate: previousDates.endDate,
          totals: totals[0] ?? null,
          previousTotals: previousTotals[0] ?? null,
          movers: pages.flatMap(row => {
            const url = row.keys?.[0];
            const previousClicks = previousByUrl.get(url);
            if (!url || previousClicks === undefined || previousClicks === row.clicks) return [];
            return [{ url, clicks: row.clicks, previousClicks }];
          }).sort((a, b) => (b.clicks - b.previousClicks) - (a.clicks - a.previousClicks)),
        };
        return { summary, pages: pages.slice(0, 10) };
      });
    if (params.get("view") === "overview") return json((await comparison).summary);

    const [{ summary, pages }, daily, queries, sitemaps, targets] = await Promise.all([
      comparison,
      query(["date"], days),
      query(["query"], 250),
      googleReportJson<{ sitemap?: SearchReport["sitemaps"] }>(`${base}/sitemaps`, token),
      Promise.all(searchTargets.map(async ({ label, expression }) => {
        const [daily, previousTotals] = await Promise.all([
          query(["date"], days, dates, expression), query([], 1, previousDates, expression),
        ]);
        return { label, daily, totals: sumSearchRows(daily), previousTotals: previousTotals[0] ?? null };
      })),
    ]);
    const report: SearchReport = {
      ...summary,
      daily,
      queries: queries.slice(0, 10),
      pages,
      targets,
      opportunities: queries.filter(row => row.impressions >= 20 && row.ctr < 0.03)
        .sort((a, b) => b.impressions - a.impressions).slice(0, 10),
      sitemaps: sitemaps.sitemap ?? [],
    };
    return json(report);
  } catch (error) {
    if (error instanceof GoogleReportError) return json({ error: error.message }, error.status);
    return json({ error: "Não foi possível consultar o Google Search Console. Tente novamente." }, 502);
  }
}
