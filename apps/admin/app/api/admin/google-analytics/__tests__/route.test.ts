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
    mocks.report
      .mockResolvedValueOnce({ rows: [{ metricValues }] })
      .mockResolvedValueOnce({ rows: [{ dimensionValues: [{ value: "Organic Search" }], metricValues }] })
      .mockResolvedValueOnce({ rows: [{ dimensionValues: [{ value: "newfeconecta.vercel.app" }], metricValues }] });

    const response = await GET(request("?days=7"));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toMatchObject({
      property: "566764777", totals: { users: 12, sessions: 24, views: 40, engagementRate: 0.5 },
      channels: [{ label: "Organic Search" }], hosts: [{ label: "newfeconecta.vercel.app" }],
    });
    expect(mocks.report).toHaveBeenCalledWith(
      "https://analyticsdata.googleapis.com/v1beta/properties/566764777:runReport", "test-token",
      expect.objectContaining({ dateRanges: [{ startDate: "6daysAgo", endDate: "today" }] }),
    );
    expect(mocks.report).toHaveBeenCalledTimes(3);
  });
});
