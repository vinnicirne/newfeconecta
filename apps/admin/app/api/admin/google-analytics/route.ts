import { NextResponse } from "next/server";
import { analyticsPeriods, analyticsPropertyId, type AnalyticsComparison, type AnalyticsReport } from "@/lib/google-analytics";
import { GoogleReportError, googleReportJson, googleTokenProvider, requireGoogleReportAdmin } from "@/lib/google-reporting-server";

export const dynamic = "force-dynamic";

// Google Analytics Data API (somente leitura, Admin do FéConecta).
// Conta Google administradora: viniciuscirne@gmail.com.
// Projeto Google Cloud: feconecta-producao (gen-lang-client-0720595242).
// Conta de serviço: feconecta-analytics@gen-lang-client-0720595242.iam.gserviceaccount.com.
// Propriedade GA4: FéConecta (566764777), conta GA4 418126718.
const analyticsToken = googleTokenProvider(
  "GOOGLE_ANALYTICS_SERVICE_ACCOUNT_JSON",
  "https://www.googleapis.com/auth/analytics.readonly",
  "Google Analytics",
);

const metrics = ["activeUsers", "sessions", "screenPageViews", "engagementRate"];
type AnalyticsRow = { dimensionValues?: { value?: string }[]; metricValues?: { value?: string }[] };
type AnalyticsResult = { rows?: AnalyticsRow[] };

function rowTotals(row?: AnalyticsRow) {
  const read = (index: number) => Number(row?.metricValues?.[index]?.value) || 0;
  return { users: read(0), sessions: read(1), views: read(2), engagementRate: read(3) };
}

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request) {
  try {
    await requireGoogleReportAdmin(request);
    const params = new URL(request.url).searchParams;
    const days = Number(params.get("days") ?? 28);
    if (!analyticsPeriods.some(period => period === days)) return json({ error: "Período inválido." }, 400);
    const property = analyticsPropertyId;
    const token = await analyticsToken();
    const endpoint = `https://analyticsdata.googleapis.com/v1beta/properties/${property}:batchRunReports`;
    const report = (dimension?: string, offset = 0) => ({
      dateRanges: [{ startDate: `${days + offset}daysAgo`, endDate: `${offset + 1}daysAgo` }],
      metrics: metrics.map(name => ({ name })),
      ...(dimension ? {
        dimensions: [{ name: dimension }],
        orderBys: dimension === "date"
          ? [{ dimension: { dimensionName: "date" } }]
          : [{ metric: { metricName: dimension === "pagePath" ? "screenPageViews" : "sessions" }, desc: true }],
        limit: dimension === "date" ? days : 10,
      } : {}),
    });
    const batch = (requests: ReturnType<typeof report>[]) =>
      googleReportJson<{ reports: AnalyticsResult[] }>(endpoint, token, { requests }).then(result => result.reports);
    const grouped = (result?: AnalyticsResult) => (result?.rows || []).map(row => ({
      label: row.dimensionValues?.[0]?.value || "Não informado",
      ...rowTotals(row),
    }));
    const totalsFrom = (result?: AnalyticsResult) => result?.rows?.[0] ? rowTotals(result.rows[0]) : null;
    const summaryRequest = batch([report(), report(undefined, days), report("sessionDefaultChannelGroup")])
      .then(([totals, previousTotals, channels]): AnalyticsComparison => ({
        totals: totalsFrom(totals),
        previousTotals: totalsFrom(previousTotals),
        channels: grouped(channels),
      }));
    if (params.get("view") === "overview") return json(await summaryRequest);

    const [summary, [hosts, previousHosts, daily, pages]] = await Promise.all([
      summaryRequest,
      batch([report("hostName"), report("hostName", days), report("date"), report("pagePath")]),
    ]);
    const data: AnalyticsReport = {
      property,
      ...summary,
      hosts: grouped(hosts),
      previousHosts: grouped(previousHosts),
      daily: grouped(daily),
      pages: grouped(pages),
    };
    return json(data);
  } catch (error) {
    if (error instanceof GoogleReportError) return json({ error: error.message }, error.status);
    return json({ error: "Não foi possível consultar o Google Analytics. Tente novamente." }, 502);
  }
}
