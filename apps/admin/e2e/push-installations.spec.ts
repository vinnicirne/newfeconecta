import { expect, test } from '@playwright/test';
import { keepWebKitNavigationOnLocalHttp } from './local-http';

const installationId = 'aaaaaaa1-1111-4111-8111-111111111111';
const profile = {
  id: '11111111-1111-4111-8111-111111111111',
  username: 'push-e2e',
  full_name: 'Conta Push E2E',
  role: 'user',
};

test('sair encerra a sessão local e permite escolher outra conta Google', async ({ page, browserName, request }) => {
  test.setTimeout(90_000);
  if (browserName === 'webkit') await keepWebKitNavigationOnLocalHttp(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(({ profile, installationId }) => {
    if (!sessionStorage.getItem('push-test-initialized')) {
      sessionStorage.setItem('push-test-initialized', 'true');
      localStorage.setItem('feconecta_onboard_v1_seen', 'true');
      localStorage.setItem('fc_profile_cache', JSON.stringify(profile));
      localStorage.setItem('fc_push_installation_v1', installationId);
      localStorage.setItem('fc-auth-token', JSON.stringify({
        access_token: 'push-test-token', refresh_token: 'push-test-refresh', token_type: 'bearer',
        expires_at: Math.floor(Date.now() / 1000) + 3600, user: profile,
      }));
    }
  }, { profile, installationId });

  const requests: unknown[] = [];
  await page.route('**/auth/v1/user**', route => route.fulfill({ json: profile }));
  await page.route('**/auth/v1/logout**', route => {
    requests.push({ scope: new URL(route.request().url()).searchParams.get('scope') });
    return route.fulfill({ status: 204 });
  });
  await page.route('**/auth/v1/authorize?**', route => route.fulfill({ body: 'Google OAuth' }));
  await page.route('**/rest/v1/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/rpc/unregister_push_installation')) {
      requests.push(request.postDataJSON());
      return route.fulfill({ json: true });
    }
    if (path.endsWith('/profiles')) {
      return route.fulfill({ json: request.headers().accept?.includes('vnd.pgrst.object') ? profile : [profile] });
    }
    return route.fulfill({ json: [] });
  });

  await request.get('/login', { timeout: 60000 });
  await page.goto('/profile');
  await page.getByTitle('Sair da conta', { exact: true }).click();
  await expect(page).toHaveURL(/\/login(?:\?.*)?$/, { timeout: 20000 });
  expect(requests).toEqual([{ p_installation_id: installationId }, { scope: 'local' }]);
  expect(await page.evaluate(() => localStorage.getItem('fc-auth-token'))).toBeNull();

  const [authorization] = await Promise.all([
    page.waitForRequest('**/auth/v1/authorize?**'),
    page.getByRole('button', { name: 'Continuar com o Google' }).click(),
  ]);
  const oauth = new URL(authorization.url());
  expect(oauth.searchParams.get('provider')).toBe('google');
  expect(oauth.searchParams.get('prompt')).toBe('select_account');
});
