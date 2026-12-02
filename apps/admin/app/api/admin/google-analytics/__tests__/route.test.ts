import { afterEach, describe, expect, it, vi } from "vitest";
import { GoogleReportError } from "@/lib/google-reporting-server";
import { GET } from "../route";

const mocks = vi.hoisted(() => ({ admin: vi.fn(), token: vi.fn(), report: vi.fn() }));
vi.mock("@/lib/google-reporting-server", () => ({
  GoogleReportError: class GoogleReportError extends Error {
    constructor(message: string, readonly status: number) { super(message); }
  },
  googleTokenProvider: () => mocks.token,
  requireGoogleReportAdmin: mocks.admin,
  googleReportJson: mocks.report,
}));

const request = (query = "") => new Request(`https://www.feconecta.com.br/api/admin/google-analytics${query}`);

afterEach(() => vi.resetAllMocks());

describe("Google Analytics Admin API", () => {
  it("requires admin access before requesting reports", async () => {
    mocks.admin.mockRejectedValueOnce(new GoogleReportError("Acesso restrito", 403));
    expect((await GET(request())).status).toBe(403);
    expect(mocks.report).not.toHaveBeenCalled();
  });

  it("queries the GA4 property and returns totals grouped by channel and domain", async () => {
    mocks.token.mockResolvedValue("test-token");
    const metricValues = ["12", "24", "40", "0.5"].map(value => ({ value }));
    const row = (value: string) => ({ rows: [{ dimensionValues: [{ value }], metricValues }] });
    mocks.report.mockResolvedValueOnce({
      reports: [{ rows: [{ metricValues }] }, row("previous"), row("Organic Search")],
    }).mockResolvedValueOnce({
      reports: [row("newfeconecta.vercel.app"), row("newfeconecta.vercel.app"), row("20261128"), row("/biblia")],
    });

    const response = await GET(request("?days=7"));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toMatchObject({
      property: "566764777", totals: { users: 12, sessions: 24, views: 40, engagementRate: 0.5 },
      channels: [{ label: "Organic Search" }], hosts: [{ label: "newfeconecta.vercel.app" }],
      previousTotals: { sessions: 24 }, previousHosts: [{ label: "newfeconecta.vercel.app" }],
      daily: [{ label: "20261128" }], pages: [{ label: "/biblia" }],
    });
    expect(mocks.report).toHaveBeenCalledWith(
      "https://analyticsdata.googleapis.com/v1beta/properties/566764777:batchRunReports", "test-token",
      { requests: expect.arrayContaining([
        expect.objectContaining({ dateRanges: [{ startDate: "7daysAgo", endDate: "1daysAgo" }] }),
        expect.objectContaining({ dateRanges: [{ startDate: "14daysAgo", endDate: "8daysAgo" }] }),
      ]) },
    );
    expect(mocks.report).toHaveBeenCalledTimes(2);
  });
});
