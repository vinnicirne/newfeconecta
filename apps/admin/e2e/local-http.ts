import type { Page } from '@playwright/test';

export async function keepWebKitNavigationOnLocalHttp(page: Page) {
  // WebKit upgrades localhost subresources to HTTPS, but the test server uses HTTP.
  await page.route((url) => url.protocol === 'http:' && url.hostname === 'localhost', async (route) => {
    if (!route.request().isNavigationRequest()) return route.fallback();
    const response = await route.fetch({ maxRedirects: 0 });
    if (response.status() >= 300 && response.status() < 400) return route.continue();
    const headers = response.headers();
    const policy = headers['content-security-policy'];
    if (policy) headers['content-security-policy'] = policy.replace(/\bupgrade-insecure-requests\s*;?/g, '');
    return route.fulfill({ response, headers });
  });
}
