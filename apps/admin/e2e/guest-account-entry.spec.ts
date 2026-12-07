import { expect, test } from "@playwright/test";

test("a Bíblia abre sem login e Salvos continua exigindo uma sessão", async ({ page }) => {
  await page.route("**/bible/nvi.json", route => route.fulfill({
    json: [{ abbrev: "sl", name: "Salmos", chapters: [["Leitura pública de Salmos."]] }],
  }));
  await page.route("**/api/ai/bible-study", route => route.fulfill({ json: { operational: false } }));
  await page.goto("/bible?verse=sl1");
  await expect(page.getByText("Leitura pública de Salmos.")).toBeVisible();
  await page.goto("/saved");
  await expect(page).toHaveURL(/\/login$/);
});
