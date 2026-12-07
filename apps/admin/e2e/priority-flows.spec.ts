import { expect, test } from "@playwright/test";

const userId = "44444444-4444-4444-8444-444444444444";
const authorId = "55555555-5555-4555-8555-555555555555";
const postId = "66666666-6666-4666-8666-666666666666";
const author = { id: authorId, username: "feconecta", full_name: "FéConecta Oficial" };
const post = { id: postId, user_id: authorId, content: "Leitura de Salmos em comunidade", created_at: "2026-12-01T12:00:00Z" };

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(id => {
    localStorage.setItem("feconecta_onboard_v1_seen", "true");
    localStorage.setItem("fc-auth-token", JSON.stringify({
      access_token: "test-token", refresh_token: "test-refresh",
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id, aud: "authenticated", role: "authenticated" },
    }));
  }, userId);
  await page.route("**/rest/v1/**", route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path.endsWith("/profiles")) {
      if (url.searchParams.get("id") === `eq.${userId}`) {
        return route.fulfill({ json: [{ id: userId, username: "teste", full_name: "Pessoa Teste", accepted_terms: true }] });
      }
      if (url.searchParams.has("or")) return route.fulfill({ json: [] });
      return route.fulfill({ json: [author] });
    }
    if (path.endsWith("/posts")) {
      const query = url.searchParams.get("content")?.toLowerCase();
      return route.fulfill({
        json: !query || query.includes("salmos") ? [post] : [],
        headers: { "content-range": "0-0/1" },
      });
    }
    if (path.endsWith("/get_profile_with_state")) {
      return route.fulfill({ json: { profile: { ...author, postCount: 31 }, posts: [], liked_posts: [] } });
    }
    if (path.endsWith("/saved_posts") && route.request().method() === "GET") {
      return route.fulfill({ json: [{ post: { ...post, content: "", caption: post.content, metadata: { media_urls: ["/icons/icon-512.png"] } } }] });
    }
    return route.fulfill({ json: [] });
  });
});

test("Explorar lê q e filtra a lista quando o termo muda", async ({ page }) => {
  await page.goto("/explore?q=Salmos");
  const input = page.getByPlaceholder("Pesquisar usuários, hashtags, bíblia...");
  await expect(input).toHaveValue("Salmos");
  await expect(page.getByRole("link", { name: /ir para a bíblia/i })).toHaveAttribute("href", "/bible?verse=sl1");
  await expect(page.getByRole("link", { name: /leitura de salmos em comunidade/i })).toBeVisible();
  await input.fill("outro termo");
  await expect(page.getByText("Nenhum post encontrado para esta busca.")).toBeVisible();
  await expect(page.getByText(post.content)).toHaveCount(0);
});

test("Salvos renderiza a legenda e mídia legadas", async ({ page }) => {
  await page.goto("/saved");
  await expect(page.getByText(post.content, { exact: true })).toBeVisible();
  await expect(page.locator('img[src*="/icons/icon-512.png"]').first()).toBeVisible();
});

test("Salvos avisa quando o vídeo legado está ausente", async ({ page }) => {
  test.setTimeout(90_000);
  const url = "https://example.invalid/storage/v1/object/public/posts/videos/arquivo-legado";
  await page.route("**/rest/v1/saved_posts?*", route => route.fulfill({
    json: [{ post: { ...post, content: "", post_type: "video", media_url: url } }],
  }));
  await page.route("**/posts/videos/arquivo-legado*", route => route.fulfill({ status: 404 }));
  await page.goto("/saved", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Vídeo salvo", { exact: true })).toBeVisible();
  await expect(page.locator("video")).toHaveCount(0);
  await page.getByRole("button", { name: "Abrir vídeo" }).click();
  await expect(page.getByText("Vídeo indisponível.")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("video")).toHaveCount(0);
});

test("o perfil oficial exibe publicações legadas quando a consulta antiga devolve só o contador", async ({ page }) => {
  await page.goto("/profile/feconecta");
  await expect(page.getByRole("button", { name: new RegExp(post.content) })).toBeVisible();
  await expect(page.getByText("Nenhuma publicação")).toHaveCount(0);
});

test("o atalho de chat abre o destinatário mesmo com a caixa de entrada vazia", async ({ page }) => {
  await page.goto(`/chat?userId=${authorId}`);
  await expect(page).toHaveURL(new RegExp(`/messages\\?userId=${authorId}`));
  await expect(page.getByRole("heading", { name: author.full_name })).toBeVisible();
  await expect(page.getByPlaceholder("Digite uma mensagem…")).toBeEnabled();
});

test("o chat identifica uma imagem ausente e mantém o texto que cita um arquivo", async ({ page }) => {
  test.setTimeout(90_000);
  const url = "https://example.invalid/storage/v1/object/public/avatars/chat-media/pessoa/imagem.png";
  await page.route("**/chat-media/pessoa/imagem.png*", route => {
    if (new URL(route.request().url()).searchParams.has("retry")) {
      return route.fulfill({
        contentType: "image/gif",
        body: Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64"),
      });
    }
    return route.fulfill({ status: 404 });
  });
  await page.route("**/rest/v1/rpc/get_chat_history", route => route.fulfill({
    json: [
      { id: "missing", sender_id: authorId, receiver_id: userId, content: url, created_at: post.created_at },
      { id: "text", sender_id: authorId, receiver_id: userId, content: "Envie a foto.png quando puder", created_at: post.created_at },
    ],
  }));
  await page.goto(`/messages?userId=${authorId}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Imagem indisponível")).toBeVisible();
  await expect(page.getByText("Envie a foto.png quando puder")).toBeVisible();
  await page.getByRole("button", { name: "Tentar novamente", exact: true }).click();
  await expect(page.getByAltText("Imagem enviada", { exact: true })).toBeVisible();
  await expect(page.getByText("Imagem indisponível")).toHaveCount(0);
});
