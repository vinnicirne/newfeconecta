import { expect, test, type Page } from "@playwright/test";

const user = {
  id: "01954598-6bc4-70f1-9791-590ac56681d2",
  app_metadata: { provider: "google", providers: ["google"] },
};
const profile = {
  id: user.id,
  full_name: "Pessoa de Teste",
  username: "pessoa_teste",
  country: "Brasil",
  city: "Recife",
};
const details = {
  birthdate: "1990-05-10",
  gender: "feminino",
  phone: "(81) 99999-0000",
  country: "Brasil",
  state: "PE",
  city: "Recife",
  church: "",
};

async function mockGoogleSession(page: Page, completed: boolean, storageReady = true) {
  let savedDetails: Record<string, unknown> | null = completed ? details : null;
  await page.addInitScript(account => {
    localStorage.setItem("fc-auth-token", JSON.stringify({
      access_token: "test-access-token",
      refresh_token: "test-refresh-token",
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: account,
    }));
  }, user);
  await page.route("**/auth/v1/user", route => route.fulfill({ json: user }));
  await page.route("**/api/**", route => route.fulfill({ json: {} }));
  await page.route("**/rest/v1/**", route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.endsWith("/rpc/save_google_registration")) {
      savedDetails = request.postDataJSON().registration;
      return route.fulfill({ status: 204 });
    }
    if (request.method() === "PATCH") return route.fulfill({ status: 204 });
    if (url.pathname.endsWith("/profiles") && url.searchParams.get("id") === "eq." + user.id) {
      if (!storageReady && url.searchParams.get("select")?.includes("profile_registration_details")) {
        return route.fulfill({ status: 400, json: { code: "PGRST200", message: "Relationship not found" } });
      }
      return route.fulfill({ json: [{
        ...profile,
        accepted_terms: Boolean(savedDetails),
        ...savedDetails,
        profile_registration_details: savedDetails,
      }] });
    }
    return route.fulfill({ json: [] });
  });
}

test.setTimeout(90000);
test.beforeEach(async ({ page, browserName }) => {
  if (browserName !== "webkit") return;
  await page.route(/^http:\/\/localhost:\d+\/(?:complete-profile|guardian\/pending)?$/, async route => {
    const response = await route.fetch();
    const headers = response.headers();
    const policy = headers["content-security-policy"];
    if (policy) headers["content-security-policy"] = policy.replace(/\s*upgrade-insecure-requests\s*;?/g, "");
    await route.fulfill({ response, headers });
  });
});

test("Google com nome de usuário e dados pendentes abre o formulário e salva antes do feed", async ({ page, request }) => {
  await mockGoogleSession(page, false);
  await request.get("/complete-profile", { timeout: 60000 });
  await page.goto("/");
  await expect(page).toHaveURL(/\/complete-profile$/, { timeout: 20000 });
  await expect(page.getByRole("heading", { name: "Completar Perfil" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Pular", exact: true })).toHaveCount(0);
  await expect(page.getByPlaceholder("nome_usuario")).toHaveValue("pessoa_teste");
  await expect(page.getByPlaceholder("Sua cidade")).toHaveValue("Recife");

  await page.getByLabel("Data de Nascimento").fill(details.birthdate);
  await page.getByLabel("Gênero").selectOption(details.gender);
  await page.getByPlaceholder("(11) 99999-9999").fill(details.phone);
  await page.getByPlaceholder("Ex: SP").fill(details.state);
  await page.getByLabel("Igreja que frequenta (opcional)").fill("Igreja de Teste");
  await page.getByRole("checkbox").press("Space");
  const save = page.waitForRequest("**/rest/v1/rpc/save_google_registration");
  await page.getByRole("button", { name: "Concluir Cadastro" }).click();
  expect((await save).postDataJSON().registration).toMatchObject({
    ...details, username: "pessoa_teste", church: "Igreja de Teste", accepted_terms: true,
  });
  await expect(page).toHaveURL(/^http:\/\/localhost:\d+\/$/, { timeout: 20000 });
  await expect(page.locator('a[href="/profile"]').filter({ hasText: "Pessoa de Teste" })).toHaveCount(1);
});

test("Google já cadastrado abre o feed mesmo quando optou por deixar a igreja em branco", async ({ page }) => {
  await mockGoogleSession(page, true);
  await page.goto("/");
  await expect(page.locator('a[href="/profile"]').filter({ hasText: "Pessoa de Teste" })).toHaveCount(1);
  await expect(page).toHaveURL(/^http:\/\/localhost:\d+\/$/);
});

test("Google com dados pendentes abre o formulário mesmo enquanto o banco aguarda a migração", async ({ page, request }) => {
  await mockGoogleSession(page, false, false);
  await request.get("/complete-profile", { timeout: 60000 });
  await page.goto("/");
  await expect(page).toHaveURL(/\/complete-profile$/, { timeout: 20000 });
  await expect(page.getByRole("heading", { name: "Completar Perfil" })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "O armazenamento privado do cadastro" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Concluir Cadastro" })).toBeDisabled();
});

test("Google de adolescente aguarda a autorização depois do cadastro", async ({ page, request }) => {
  await mockGoogleSession(page, false);
  await request.get("/complete-profile", { timeout: 60000 });
  await request.get("/guardian/pending", { timeout: 60000 });
  await page.goto("/");
  await expect(page).toHaveURL(/\/complete-profile$/, { timeout: 20000 });

  const birthYear = new Date().getFullYear() - 15;
  await page.getByLabel("Data de Nascimento").fill(birthYear + "-05-10");
  await page.getByLabel("Gênero").selectOption(details.gender);
  await page.getByPlaceholder("(11) 99999-9999").fill(details.phone);
  await page.getByPlaceholder("Ex: SP").fill(details.state);
  await page.getByPlaceholder("email.do.responsavel@exemplo.com").fill("responsavel@example.invalid");
  await page.getByRole("checkbox").press("Space");

  const consent = page.waitForRequest("**/api/guardian/send-consent");
  await page.getByRole("button", { name: "Concluir Cadastro" }).click();
  expect((await consent).postDataJSON()).toEqual({ profile_registration: true });
  await expect(page).toHaveURL(/\/guardian\/pending$/, { timeout: 20000 });
  await expect(page.getByText("E-mail informado no cadastro")).toBeVisible();
});

test("abrir o link de autorização pede confirmação antes de aprovar o cadastro", async ({ request }) => {
  const token = "a".repeat(64);
  const response = await request.get("/api/guardian/approve?token=" + token, { maxRedirects: 0 });
  expect(response.status()).toBe(303);
  expect(new URL(response.headers().location).pathname).toBe("/guardian/approve");
  expect(response.headers()["cache-control"]).toBe("no-store");
});
