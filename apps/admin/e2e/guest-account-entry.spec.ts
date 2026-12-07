import { expect, test } from "@playwright/test";

test("the home page keeps public account entry links with no active session", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("fc_profile_cache", JSON.stringify({
      id: "12345678-1234-4234-8234-123456789abc",
      username: "old_session",
      full_name: "Cached visitor fixture",
    }));
  });
  await page.route("**/rest/v1/**", route => route.fulfill({ json: [] }));
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("link", { name: "Entrar", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Criar conta", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /meu perfil|perfil/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /criar story|criar história/i })).toHaveCount(0);
  await expect(page.getByText("Cached visitor fixture")).toHaveCount(0);
  await page.getByRole("link", { name: "Bíblia Sagrada" }).first().click();
  await expect(page).toHaveURL(/\/biblia$/);
  await expect(page.getByRole("heading", { name: "Bíblia Sagrada" })).toBeVisible();
  await page.goto("/saved", { waitUntil: "domcontentloaded" });
  const dialog = page.getByRole("dialog", { name: "Entre para continuar" });
  await expect(dialog.getByRole("button", { name: "Entrar", exact: true })).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Criar conta" })).toHaveAttribute("href", "/register?redirect=%2Fsaved");
  await expect(page).toHaveURL(/\/saved$/);
  await dialog.getByRole("link", { name: "Criar conta" }).click();
  await expect(page).toHaveURL(/\/register\?redirect=%2Fsaved$/);
  await expect(page.getByRole("heading", { name: "Criar Conta" })).toBeVisible();
  await page.getByRole("link", { name: "Fazer login", exact: true }).click();
  await expect(page.getByRole("button", { name: "Continuar com o Google" })).toBeEnabled();
});

test("Google registration opens OAuth even when a notification prompt would hang", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "Notification", {
      configurable: true,
      value: { permission: "default", requestPermission: () => new Promise(() => {}) },
    });
  });
  await page.route(/\/auth\/v1\/authorize(?:\?|$)/, route => route.fulfill({
    status: 200,
    contentType: "text/html",
    body: "<h1>Google OAuth fixture</h1>",
  }));
  await page.goto("/register", { waitUntil: "domcontentloaded" });
  const terms = page.getByRole("checkbox", { name: /Li e aceito/ });
  await expect(terms).toBeEnabled();
  await terms.focus();
  await page.keyboard.press("Space");
  await expect(terms).toBeChecked();
  const oauthRequest = page.waitForRequest(request => new URL(request.url()).pathname.endsWith("/auth/v1/authorize"));
  await page.getByRole("button", { name: "Continuar com o Google" }).click();
  expect(new URL((await oauthRequest).url()).searchParams.get("provider")).toBe("google");
});

test("email registration without a session offers password login", async ({ page }) => {
  let profileWrite = false;
  await page.route("**/rest/v1/**", route => {
    if (route.request().method() === "POST" && new URL(route.request().url()).pathname.endsWith("/profiles")) {
      profileWrite = true;
    }
    return route.fulfill({ json: [] });
  });
  await page.route(/\/auth\/v1\/signup(?:\?|$)/, route => route.fulfill({
    json: { user: { id: "12345678-1234-4234-8234-123456789abc", email: "visitor@example.test" } },
  }));
  await page.goto("/register", { waitUntil: "domcontentloaded" });
  const terms = page.getByRole("checkbox", { name: /Li e aceito/ });
  await expect(terms).toBeEnabled();
  await terms.focus();
  await page.keyboard.press("Space");
  await expect(terms).toBeChecked();
  await page.getByPlaceholder("Seu nome", { exact: true }).fill("Pessoa");
  await page.getByPlaceholder("Seu sobrenome").fill("Teste");
  await page.getByPlaceholder("nome_usuario").fill("pessoa_teste");
  await page.locator('input[type="date"]').fill("1990-05-01");
  await page.getByPlaceholder("(11) 99999-9999").fill("11999999999");
  await page.getByRole("combobox").selectOption({ label: "Masculino" });
  await page.getByPlaceholder("Ex: SP").fill("SP");
  await page.getByPlaceholder("Sua cidade").fill("São Paulo");
  await expect(page.getByPlaceholder("nome_usuario")).toHaveClass(/border-green-500/);
  await page.getByRole("button", { name: "Próximo" }).click();
  await page.getByPlaceholder("seu@email.com").fill("visitor@example.test");
  await page.getByPlaceholder("Mínimo 6 caracteres").fill("example-password");
  await page.getByPlaceholder("Repita a senha").fill("example-password");
  await page.getByRole("button", { name: "Próximo" }).click();
  await page.getByRole("button", { name: "Criar Conta" }).click();
  await expect(page).toHaveURL(/\/login(?:\?redirect=%2F)?$/);
  await expect(page.getByText("Não foi possível iniciar a sessão automaticamente. Entre com seu e-mail e senha.")).toBeVisible();
  expect(profileWrite).toBe(false);
});

test("guest post actions ask for an account and public sharing stays available", async ({ page }) => {
  const authorId = "11111111-1111-4111-8111-111111111111";
  const postId = "22222222-2222-4222-8222-222222222222";
  await page.route("**/api/ads/serve**", route => route.fulfill({ status: 204 }));
  await page.route("**/rest/v1/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/posts")) {
      return route.fulfill({ json: [{ id: postId, user_id: authorId, content: "Post público para visitantes", created_at: new Date().toISOString(), likes: [] }] });
    }
    if (path.endsWith("/profiles")) {
      return route.fulfill({ json: [{ id: authorId, full_name: "Pessoa Teste", username: "pessoa" }] });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Curtir publicação" }).click();
  const dialog = page.getByRole("dialog", { name: "Entre para continuar" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Compartilhar publicação" }).click();
  await expect(page.getByRole("dialog").getByText("WhatsApp", { exact: true })).toBeVisible();
  await expect(dialog).toHaveCount(0);
});

test("the account dialog signs in and resumes the requested private route", async ({ page }) => {
  const id = "33333333-3333-4333-8333-333333333333";
  const user = { id, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {} };
  const payload = Buffer.from(JSON.stringify({ sub: id, role: "authenticated" })).toString("base64url");
  await page.route("**/auth/v1/user**", route => route.fulfill({ json: user }));
  await page.route("**/rest/v1/**", route => {
    const request = route.request();
    const single = (request.headers().accept || "").includes("object+json");
    return route.fulfill({ json: single ? { id, role: "user", username: "pessoa_teste", accepted_terms: true } : [] });
  });
  await page.route(/\/auth\/v1\/token\?grant_type=password$/, route => route.fulfill({
    json: {
      access_token: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${payload}.fixture`,
      token_type: "bearer", expires_in: 3600, refresh_token: "fixture-refresh", user,
    },
  }));

  await page.goto("/saved", { waitUntil: "domcontentloaded" });
  const dialog = page.getByRole("dialog", { name: "Entre para continuar" });
  await dialog.getByLabel("E-mail").fill("pessoa@example.test");
  await dialog.getByLabel("Senha").fill("example-password");
  await dialog.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/saved$/, { timeout: 30000 });
  await expect(dialog).toHaveCount(0);
});
