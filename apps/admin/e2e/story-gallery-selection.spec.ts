import { expect, test } from '@playwright/test';
import { keepWebKitNavigationOnLocalHttp } from './local-http';

const userId = '44444444-4444-4444-8444-444444444444';
const profile = { id: userId, username: 'galeria-e2e', full_name: 'Galeria E2E' };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jL9kAAAAASUVORK5CYII=', 'base64');

test('Stories mostra a foto na primeira seleção e publica apenas a última escolha uma vez', async ({ page, browserName }) => {
  test.setTimeout(90_000);
  if (browserName === 'webkit') await keepWebKitNavigationOnLocalHttp(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript((user) => {
    localStorage.setItem('feconecta_onboard_v1_seen', 'true');
    localStorage.setItem('fc-auth-token', JSON.stringify({
      access_token: 'gallery-test-token',
      refresh_token: 'gallery-test-refresh',
      token_type: 'bearer',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user,
    }));
    let cameraRequests = 0;
    navigator.mediaDevices.getUserMedia = async () => {
      document.documentElement.dataset.cameraRequests = String(++cameraRequests);
      throw new DOMException('No camera in this test', 'NotAllowedError');
    };
  }, profile);

  await page.route('**/auth/v1/user**', (route) => route.fulfill({ json: profile }));
  const published: unknown[] = [];
  await page.route('**/rest/v1/**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/profiles')) return route.fulfill({ json: profile });
    if (path.endsWith('/stories') && request.method() === 'POST') published.push(request.postDataJSON());
    return route.fulfill({ json: [] });
  });
  const uploads: string[] = [];
  await page.route('**/storage/v1/object/stories/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    uploads.push(path);
    return route.fulfill({ json: { Key: path } });
  });

  await page.goto('/stories');
  await page.getByRole('button', { name: 'Criar Status', exact: true }).click();
  const gallery = page.getByRole('button', { name: 'Abrir Galeria' });
  const preview = page.getByAltText('Preview Story');
  const discard = page.getByRole('button', { name: 'Descartar e refazer' });
  const selectedUrls = new Set<string>();

  for (const name of ['primeira.png', 'primeira.png', 'ultima.png']) {
    const chooser = page.waitForEvent('filechooser');
    await gallery.click();
    await (await chooser).setFiles({ name, mimeType: 'image/png', buffer: png });
    await expect(preview).toHaveJSProperty('naturalWidth', 1);
    await expect(preview).toHaveCSS('object-fit', 'scale-down');
    const frame = await preview.boundingBox();
    expect(frame?.width).toBe(375);
    expect(frame?.height).toBeCloseTo(375 * 16 / 9, 1);
    await expect(page.locator('input[type=file]')).toHaveValue('');
    selectedUrls.add(await preview.getAttribute('src') ?? '');
    if (name !== 'ultima.png') {
      await discard.click();
      await expect(preview).toHaveCount(0);
    }
  }

  expect(selectedUrls.size).toBe(3);
  expect(await page.locator('html').getAttribute('data-camera-requests')).toBeNull();
  await page.getByRole('button', { name: 'Publicar Story', exact: true }).evaluate((button) => {
    button.click();
    button.click();
  });
  await expect(page.getByText(/Story publicado com sucesso/)).toBeVisible();
  expect(uploads).toHaveLength(1);
  expect(uploads[0]).toMatch(/-ultima\.(png|jpg|webp)$/);
  expect(published).toHaveLength(1);
  expect(published[0]).toMatchObject({ author_id: userId, media_type: 'image' });
});
