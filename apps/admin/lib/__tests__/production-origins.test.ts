import { afterEach, describe, expect, it, vi } from "vitest";
import { getSiteOrigin, SITE_URL } from "../seo";
import { isAuthorizedCron } from "../cron-auth";

afterEach(() => vi.unstubAllEnvs());

describe("origens do FéConecta", () => {
  it.each(["newfeconecta.vercel.app", "feconecta.com.br"])("preserva %s", host => {
    const request = new Request(`https://${host}/admin`);
    expect(getSiteOrigin(request)).toBe(`https://${host}`);
  });

  it("usa a origem canônica para um host desconhecido", () => {
    expect(getSiteOrigin(new Request("https://example.test/admin"))).toBe(SITE_URL);
  });
});

describe("autenticação dos crons", () => {
  it("exige o Bearer configurado", () => {
    vi.stubEnv("CRON_SECRET", "test-cron-token");
    const url = "https://newfeconecta.vercel.app/api/cron/welcome-sync";
    expect(isAuthorizedCron(new Request(url))).toBe(false);
    expect(isAuthorizedCron(new Request(url, {
      headers: { Authorization: "Bearer test-cron-token" },
    }))).toBe(true);
  });

  it("fica bloqueada sem configuração", () => {
    vi.stubEnv("CRON_SECRET", "");
    expect(isAuthorizedCron(new Request("https://feconecta.com.br/api/cron/campaign-closing"))).toBe(false);
  });
});
