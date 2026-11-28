import { afterEach, describe, expect, it, vi } from "vitest";
import { appendEmailOpenPixel } from "../email-open-tracking";
import { SITE_URL } from "../seo";
import { GET } from "../../app/api/emails/track/route";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient }));

const id = "11111111-1111-4111-8111-111111111111";
const route = new URL("/api/emails/track", SITE_URL);
route.searchParams.set("id", id);

afterEach(() => {
  createClient.mockReset();
  vi.unstubAllEnvs();
});

describe("rastreamento de aberturas", () => {
  it("adiciona o pixel ao HTML com a origem canônica e apenas o ID do envio", () => {
    const html = appendEmailOpenPixel("<html><BODY>Mensagem</BODY></html>", id);
    expect(html).toContain(`Mensagem<img src="${route.href}" alt="" width="1" height="1" /></body>`);
    expect(appendEmailOpenPixel("<p>Mensagem</p>", id)).toContain("</p><img");
  });

  it("retorna um PNG mesmo com ID inválido e não consulta o banco", async () => {
    const invalid = new URL("/api/emails/track?id=invalid", SITE_URL);
    const response = await GET(new Request(invalid));
    expect(response.headers.get("Content-Type")).toBe("image/png");
    expect(new Uint8Array(await response.arrayBuffer()).slice(0, 8))
      .toEqual(Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10));
    expect(createClient).not.toHaveBeenCalled();
  });

  it("limita a atualização à primeira abertura do envio identificado", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://database.example.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "unit-test");
    const query = {
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      abortSignal: vi.fn().mockResolvedValue({ error: null }),
    };
    createClient.mockReturnValue({ from: vi.fn(() => query) });

    const response = await GET(new Request(route));
    expect(query.eq).toHaveBeenCalledWith("id", id);
    expect(query.in).toHaveBeenCalledWith("status", ["sending", "success", "sent", "delivered"]);
    expect(query.is).toHaveBeenCalledWith("opened_at", null);
    expect(query.update).toHaveBeenCalledWith({ opened_at: expect.any(String) });
    expect(response.headers.get("Cache-Control")).toContain("no-store");
  });
});
