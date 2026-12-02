import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  getProfile: vi.fn(),
  sign: vi.fn(),
}));

vi.mock("@/lib/auth-server", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.getProfile }) }) }) }),
}));
vi.mock("jsonwebtoken", () => ({ default: { sign: mocks.sign } }));

import { GET } from "../route";

const request = (query = "") => new Request(`https://www.feconecta.com.br/api/admin/google-search${query}`);

describe("Admin Google Search", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-key");
    mocks.requireAuth.mockResolvedValue({ id: "test-id" });
    mocks.getProfile.mockResolvedValue({ data: { role: "admin" } });
    mocks.sign.mockReturnValue("test-google-assertion");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("blocks anonymous users and moderators before obtaining Google credentials", async () => {
    mocks.requireAuth.mockRejectedValueOnce(new Error("denied"));
    expect((await GET(request())).status).toBe(401);
    mocks.getProfile.mockResolvedValueOnce({ data: { role: "moderator" } });
    expect((await GET(request())).status).toBe(403);
    expect(mocks.sign).not.toHaveBeenCalled();
  });

  it("rejects unknown properties, report periods and inspection URLs", async () => {
    expect((await GET(request("?property=elsewhere"))).status).toBe(400);
    expect((await GET(request("?days=800"))).status).toBe(400);
    expect((await GET(request("?property=legacy&inspect=https://www.feconecta.com.br/"))).status).toBe(400);
    expect((await GET(request("?inspect=https://feconecta.com.br@outside.example/"))).status).toBe(400);
    expect(mocks.sign).not.toHaveBeenCalled();
  });

  it("returns a connection status before the service account is configured", async () => {
    vi.stubEnv("GOOGLE_SEARCH_CONSOLE_SERVICE_ACCOUNT_JSON", "");
    expect((await GET(request())).status).toBe(503);
  });

  it("uses read-only credentials for reports and checks the selected property when inspecting a URL", async () => {
    vi.stubEnv("GOOGLE_SEARCH_CONSOLE_SERVICE_ACCOUNT_JSON", JSON.stringify({
      type: "service_account", client_email: "test@example.org", private_key: "test-private-key",
    }));
    const sharedPage = "https://www.feconecta.com.br/biblia";
    const stats = { clicks: 2, impressions: 10, ctr: 0.2, position: 4 };
    let currentStart = "";
    const upstream = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/token")) return Response.json({ access_token: "test-token", expires_in: 3600 });
      if (url.endsWith("index:inspect")) {
        return Response.json({ inspectionResult: { indexStatusResult: { verdict: "PASS" } } });
      }
      if (url.endsWith("/sitemaps")) return Response.json({ sitemap: [{ path: "https://example.org/sitemap.xml" }] });
      const query = JSON.parse(String(init?.body));
      currentStart ||= query.startDate;
      const isCurrent = query.startDate === currentStart;
      if (query.dimensionFilterGroups && query.dimensions[0] === "date") {
        return Response.json({ rows: [
          { ...stats, keys: [query.startDate] },
          { ...stats, keys: [query.endDate], impressions: 30, position: 8 },
        ] });
      }
      if (query.dimensions[0] === "page") {
        return Response.json({ rows: [
          { ...stats, keys: [sharedPage], clicks: isCurrent ? 2 : 1 },
          { ...stats, keys: [isCurrent ? "https://www.feconecta.com.br/versiculo" : "https://www.feconecta.com.br/about"] },
        ] });
      }
      if (query.dimensions[0] === "query") {
        return Response.json({ rows: [{ ...stats, keys: ["bíblia online"], impressions: 100, ctr: 0.02 }] });
      }
      return Response.json({ rows: [{ ...stats, clicks: isCurrent ? 2 : 1 }] });
    });
    vi.stubGlobal("fetch", upstream);
    const response = await GET(request("?property=web&days=7"));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    const report = await response.json();
    expect(report).toMatchObject({
      totals: { clicks: 2 },
      previousTotals: { clicks: 1 },
      movers: [{ url: sharedPage, clicks: 2, previousClicks: 1 }],
      opportunities: [{ keys: ["bíblia online"], ctr: 0.02 }],
      sitemaps: [{ path: "https://example.org/sitemap.xml" }],
    });
    expect(report.previousEndDate < report.startDate).toBe(true);
    expect(report.targets).toHaveLength(2);
    expect(report.targets[0].totals).toEqual({ clicks: 4, impressions: 40, ctr: 0.1, position: 7 });
    expect(mocks.sign.mock.calls[0][0]).toEqual({ scope: "https://www.googleapis.com/auth/webmasters.readonly" });
    expect(upstream).toHaveBeenCalledTimes(12);
    expect(upstream.mock.calls[1][0]).toContain("/sites/sc-domain%3Afeconecta.com.br/");

    const url = "https://newfeconecta.vercel.app/biblia";
    const inspection = await GET(request(`?property=legacy&inspect=${encodeURIComponent(url)}`));
    expect(await inspection.json()).toEqual({ verdict: "PASS" });
    expect(upstream).toHaveBeenCalledTimes(13);
    expect(upstream).toHaveBeenLastCalledWith(expect.stringContaining("urlInspection"), expect.objectContaining({
      body: JSON.stringify({ inspectionUrl: url, siteUrl: "https://newfeconecta.vercel.app/", languageCode: "pt-BR" }),
    }));
  });
});
