import { expect, test, type Page } from '@playwright/test';

test.setTimeout(90000);

test.beforeEach(async ({ page, browserName }) => {
  if (browserName !== 'webkit') return;
  await page.route(/^http:\/\/localhost:3001\/(?:login|profile)?$/, async route => {
    const response = await route.fetch();
    const headers = response.headers();
    const policy = headers['content-security-policy'];
    if (policy) headers['content-security-policy'] = policy.replace(/\s*upgrade-insecure-requests\s*;?/g, '');
    await route.fulfill({ response, headers });
  });
});

const profile = {
  id: '2ba5efb8-8759-4049-bce4-58dd825d219f',
  full_name: 'Pessoa de Teste',
  username: 'pessoa_teste',
  role: 'user',
};

async function mockRequests(page: Page, canReadProfile = () => true) {
  await page.route('**/auth/v1/user', route => route.fulfill({ json: profile }));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/rest/v1/**', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'PATCH') return route.fulfill({ status: 204 });

    if (url.pathname.endsWith('/rpc/get_full_profile_data')) {
      return route.fulfill({ json: canReadProfile() ? { profile } : null });
    }

    if (url.pathname.endsWith('/profiles') && url.searchParams.get('id') === `eq.${profile.id}`) {
      return canReadProfile()
        ? route.fulfill({ json: [profile] })
        : route.fulfill({ status: 500, json: { message: 'Unavailable' } });
    }

    return route.fulfill({ json: [] });
  });
}

async function seedSession(page: Page) {
  await page.addInitScript(user => {
    localStorage.setItem('feconecta_onboard_v1_seen', '1');
    localStorage.setItem('fc-auth-token', JSON.stringify({
      access_token: 'test-access-token',
      refresh_token: 'test-refresh-token',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user,
    }));
  }, profile);
}

test('opens login before loading the feed when there is no session', async ({ page, request }) => {
  await mockRequests(page);
  await request.get('/login', { timeout: 60000 });
  await page.addInitScript(user => localStorage.setItem('fc_profile_cache', JSON.stringify(user)), profile);
  const feedRequests: string[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/rest/v1/posts') feedRequests.push(request.url());
  });

  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/, { timeout: 20000 });
  await expect(page.getByRole('heading', { name: 'Entrar na sua conta' })).toBeVisible();
  expect(feedRequests).toEqual([]);
});

test('loads the signed-in profile from the session with an empty profile cache', async ({ page, request }) => {
  await mockRequests(page);
  await seedSession(page);
  await request.get('/profile', { timeout: 60000 });
  await page.goto('/');
  const sidebarProfile = page.locator('a[href="/profile"]').filter({ hasText: profile.full_name });
  await expect(sidebarProfile).toHaveCount(1);
  const profileLink = await sidebarProfile.isVisible()
    ? sidebarProfile
    : page.getByRole('link', { name: /Perfil$/ });
  await profileLink.click();
  await expect(page).toHaveURL(/\/profile$/, { timeout: 20000 });
  await expect(page.getByText(profile.full_name, { exact: true })).toBeVisible();
});

test('retries a failed profile request without leaving the page', async ({ page }) => {
  let available = false;
  await mockRequests(page, () => available);
  await seedSession(page);
  await page.goto('/profile');
  await expect(page.getByRole('heading', { name: 'Não foi possível carregar seu perfil' })).toBeVisible();
  available = true;
  await page.getByRole('button', { name: 'Tentar novamente' }).click();
  await expect(page.getByText(profile.full_name, { exact: true })).toBeVisible();
});
