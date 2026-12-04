import { expect, test } from "@playwright/test";

test.skip(process.env.FECONECTA_VIDEO_LIVES !== "1", "Requer o laboratório com LiveKit local.");

const route = "/laboratorio/lives";
const api = "/api/video-live-lab";

test("transmite câmera e microfone e encerra a live para o espectador", async ({ page, browser, baseURL }) => {
  if (!baseURL) throw new Error("Configure a URL do laboratório.");
  const viewerContext = await browser.newContext({ viewport: { width: 375, height: 812 } });
  try {
    await page.goto(route);
    await page.getByLabel("Título da live").fill("Culto de teste");
    await page.getByRole("button", { name: "Criar live de teste" }).click();
    await expect(page.getByText("Câmera desligada", { exact: true })).toBeVisible({ timeout: 30_000 });
    const invite = await page.getByLabel("Link do espectador").inputValue();
    const id = new URL(invite).searchParams.get("live");
    const viewer = await viewerContext.newPage();
    await viewer.goto(invite);
    const tokenResponse = viewer.waitForResponse((response) => response.url().endsWith(api));
    await viewer.getByRole("button", { name: "Assistir à live" }).click();
    const { token } = await (await tokenResponse).json();
    expect(JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).video).toMatchObject({
      canPublish: false, canPublishData: false, canSubscribe: true, room: `video-lab-${id}`,
    });
    await expect(viewer.getByText("Aguardando a câmera do anfitrião")).toBeVisible();
    expect(await viewer.locator("main").evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(375);
    await expect(viewer.getByRole("button", { name: "Ligar câmera" })).toHaveCount(0);
    const forbidden = await viewerContext.request.post(`${baseURL}${api}`, {
      headers: { Origin: baseURL }, data: { action: "end", id },
    });
    expect(forbidden.status()).toBe(403);

    await page.getByRole("button", { name: "Ligar câmera" }).click();
    await page.getByRole("button", { name: "Ligar microfone" }).click();
    const video = viewer.locator("video");
    await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.videoWidth), { timeout: 15_000 })
      .toBeGreaterThan(0);
    await expect.poll(() => viewer.locator("audio").evaluate((element: HTMLAudioElement) =>
      (element.srcObject as MediaStream | null)?.getAudioTracks().some((track) => track.readyState === "live") ?? false,
    )).toBe(true);
    const startAudio = viewer.getByRole("button", { name: "Ativar som da live" });
    if (await startAudio.isVisible()) await startAudio.click();
    await expect.poll(() => viewer.locator("audio").evaluate((element: HTMLAudioElement) => element.currentTime))
      .toBeGreaterThan(0);
    await page.getByRole("button", { name: "Silenciar microfone" }).click();
    await expect(page.getByRole("button", { name: "Ligar microfone" })).toBeVisible();
    await page.getByRole("button", { name: "Desligar câmera" }).click();
    await expect(viewer.getByText("Aguardando a câmera do anfitrião")).toBeVisible();
    await page.getByRole("button", { name: "Ligar câmera" }).click();
    await expect(video).toBeVisible();

    await page.getByRole("button", { name: "Encerrar live" }).click();
    await expect(page.getByText("Live encerrada.", { exact: true })).toBeVisible();
    await expect(viewer.getByText("Live encerrada.", { exact: true })).toBeVisible();
    await viewer.goto(invite);
    await viewer.getByRole("button", { name: "Assistir à live" }).click();
    await expect(viewer.getByRole("main").getByRole("alert")).toHaveText("Esta live não está disponível.");
  } finally {
    await viewerContext.close();
    const end = page.getByRole("button", { name: "Encerrar live" });
    if (await end.isVisible()) await end.click();
  }
});

test("mostra o erro de permissão e permite encerrar a live", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("Permissão negada", "NotAllowedError"));
  });
  await page.goto(route);
  await page.getByLabel("Título da live").fill("Teste sem permissão");
  await page.getByRole("button", { name: "Criar live de teste" }).click();
  const end = page.getByRole("button", { name: "Encerrar live" });
  try {
    await page.getByRole("button", { name: "Ligar câmera" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Não foi possível acessar a câmera.");
  } finally {
    if (await end.isVisible()) await end.click();
  }
  await expect(page.getByText("Live encerrada.", { exact: true })).toBeVisible();
});

test("rejeita requisições de outra origem e convites inválidos", async ({ request, baseURL }) => {
  if (!baseURL) throw new Error("Configure a URL do laboratório.");
  const input = { action: "watch", id: "inválido" };
  expect((await request.post(api, { headers: { Origin: "https://example.org" }, data: input })).status()).toBe(404);
  expect((await request.post(api, { headers: { Origin: baseURL }, data: input })).status()).toBe(400);
});
