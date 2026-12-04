import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "../route";
import { middleware } from "@/middleware";

const origin = "http://127.0.0.1:3015";

function createRequest() {
  return new NextRequest(`${origin}/api/video-live-lab`, {
    method: "POST",
    headers: { origin, host: "127.0.0.1:3015", "Content-Type": "application/json" },
    body: JSON.stringify({ action: "create", title: "Live de teste" }),
  });
}

describe("Disponibilidade do laboratório de lives", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("desabilita a página e a API em produção mesmo com a flag ativa", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("FECONECTA_VIDEO_LIVES", "1");
    expect((await POST(createRequest())).status).toBe(404);
    const page = new NextRequest(`${origin}/laboratorio/lives`, { headers: { host: "127.0.0.1:3015" } });
    expect(middleware(page).status).toBe(404);
  });

  it("requer ativação explícita em desenvolvimento", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("FECONECTA_VIDEO_LIVES", "0");
    expect((await POST(createRequest())).status).toBe(404);
  });
});
