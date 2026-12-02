import { expect, test } from "@playwright/test";

const user = {
  id: "44444444-4444-4444-8444-444444444444",
  aud: "authenticated",
  role: "authenticated",
  email: "study@example.invalid",
};

test("salva a análise no Diário sem remontar o player e permite tentar novamente após falha", async ({ page }) => {
  test.setTimeout(90000);
  const analysis = "Análise de teste sobre o início da criação.";
  const verse = "No princípio, Deus criou os céus e a terra.";
  const nextVerse = "A terra era sem forma e vazia.";
  const study = `1. Contexto da passagem\n\n${analysis}\n\n2. Leitura do versículo\n\nDeus é o sujeito da ação de criar.`;
  const title = "Estudo: Gênesis 1:1";
  let saveAttempts = 0;
  let savedNote: Record<string, unknown> | null = null;

  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(account => {
    localStorage.setItem("feconecta_onboard_v1_seen", "true");
    localStorage.setItem("theme", "light");
    localStorage.setItem("fc-auth-token", JSON.stringify({
      access_token: "test-access-token",
      refresh_token: "test-refresh-token",
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: account,
    }));
  }, user);
  await page.route("**/auth/v1/user", route => route.fulfill({ json: user }));
  await page.route("**/rest/v1/**", route => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/profiles?*", route => route.fulfill({
    json: [{ id: user.id, username: "study_test", full_name: "Pessoa de Teste", accepted_terms: true }],
  }));
  await page.route("**/rest/v1/user_notes?*", route => {
    if (route.request().method() === "GET") {
      return route.fulfill({ json: savedNote ? [savedNote] : [] });
    }

    saveAttempts++;
    if (saveAttempts === 1) {
      return route.fulfill({ status: 500, json: { message: "Falha de teste" } });
    }

    savedNote = {
      ...route.request().postDataJSON(),
      id: "55555555-5555-4555-8555-555555555555",
      is_favorite: false,
      created_at: new Date().toISOString(),
    };
    return route.fulfill({ status: 201, json: savedNote });
  });
  await page.route("**/api/ai/bible-study", route => {
    if (route.request().method() === "GET") return route.fulfill({ json: { operational: true } });
    expect(route.request().postDataJSON()).toMatchObject({
      book: "Gênesis", chapter: 1, verseNumber: 1, version: "NVI", verse,
      context: [{ number: 2, text: nextVerse }],
    });
    return route.fulfill({ json: { study } });
  });
  await page.route("**/bible/nvi.json", route => route.fulfill({
    json: [{ abbrev: "gn", chapters: [[verse, nextVerse]] }],
  }));

  await page.goto("/bible");
  await expect(page).toHaveURL(/\/bible$/);
  const audio = page.locator("audio").first();
  await audio.evaluate(element => { element.dataset.studyTest = "original"; });
  await page.getByTitle("Estudo Bíblico com Inteligência Artificial").first().click();
  const dialog = page.getByRole("dialog", { name: "Análise bíblica" });
  await expect(dialog).toContainText("Gênesis 1:1 · NVI");
  await expect(dialog.getByText(verse, { exact: true })).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Contexto da passagem" })).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Leitura do versículo" })).toBeVisible();
  await expect(dialog.getByText(analysis, { exact: true })).toBeVisible();
  await expect(dialog).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await page.locator("html").evaluate(element => element.classList.add("dark"));
  await expect(dialog).toHaveCSS("background-color", "rgb(2, 6, 23)");
  await expect(dialog).toHaveCSS("color", "rgb(241, 245, 249)");

  const save = dialog.getByRole("button", { name: "Salvar no Diário" });
  await expect(save).toBeInViewport();
  await save.click();
  await expect(page.getByText("Não foi possível salvar o estudo. Tente novamente.")).toBeVisible();
  await expect(page.getByText(analysis, { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/bible$/);

  await save.click();
  await expect(page.getByText("Estudo salvo no Diário.")).toBeVisible();
  await expect(page).toHaveURL(/\/notes$/, { timeout: 30000 });
  await expect(page.getByText(title, { exact: true })).toBeVisible();
  await expect(audio).toHaveAttribute("data-study-test", "original");
  expect(saveAttempts).toBe(2);
  expect(savedNote).toMatchObject({
    user_id: user.id,
    profile_id: user.id,
    title,
    content: expect.stringContaining(study),
    tags: ["EstudoIA", "Gênesis"],
    is_public: false,
    type: "devotional",
  });
});
