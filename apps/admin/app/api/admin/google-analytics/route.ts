import { NextResponse } from "next/server";
import { analyticsPeriods, analyticsPropertyId, type AnalyticsReport } from "@/lib/google-analytics";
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
    const days = Number(new URL(request.url).searchParams.get("days") ?? 28);
    if (!analyticsPeriods.some(period => period === days)) return json({ error: "Período inválido." }, 400);
    const property = analyticsPropertyId;
    const token = await analyticsToken();
    const endpoint = `https://analyticsdata.googleapis.com/v1beta/properties/${property}:runReport`;
    const report = (dimension?: string) => googleReportJson<{ rows?: AnalyticsRow[] }>(endpoint, token, {
      dateRanges: [{ startDate: `${days - 1}daysAgo`, endDate: "today" }],
      metrics: metrics.map(name => ({ name })),
      ...(dimension ? {
        dimensions: [{ name: dimension }],
        orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
        limit: 10,
      } : {}),
    });

    const [totals, channels, hosts] = await Promise.all([report(), report("sessionDefaultChannelGroup"), report("hostName")]);
    const grouped = (rows?: AnalyticsRow[]) => (rows || []).map(row => ({
      label: row.dimensionValues?.[0]?.value || "Não informado",
      ...rowTotals(row),
    }));
    const data: AnalyticsReport = {
      property,
      totals: rowTotals(totals.rows?.[0]),
      channels: grouped(channels.rows),
      hosts: grouped(hosts.rows),
    };
    return json(data);
  } catch (error) {
    if (error instanceof GoogleReportError) return json({ error: error.message }, error.status);
    return json({ error: "Não foi possível consultar o Google Analytics. Tente novamente." }, 502);
  }
}
