import { expect, test } from '@playwright/test';

const image = {
  name: 'foto.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP1sAAAAASUVORK5CYII=', 'base64'),
};
const video = {
  name: 'video.mp4',
  mimeType: 'video/mp4',
  buffer: Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex'),
};

for (const file of [image, video]) {
  test('a galeria móvel mantém ' + file.name + ' na primeira seleção', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript(() => {
      localStorage.setItem('feconecta_onboard_v1_seen', 'true');
      const user = { id: '11111111-1111-4111-8111-111111111111', username: 'perfil-teste', full_name: 'Perfil de teste' };
      localStorage.setItem('fc_profile_cache', JSON.stringify(user));
      localStorage.setItem('fc-auth-token', JSON.stringify({
        access_token: 'test-access-token',
        refresh_token: 'test-refresh-token',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user,
      }));
      let requests = 0;
      document.addEventListener('DOMContentLoaded', () => {
        document.documentElement.dataset.cameraRequests = String(requests);
      });
      navigator.mediaDevices.getUserMedia = async () => {
        document.documentElement.dataset.cameraRequests = String(++requests);
        throw new DOMException('A galeria não precisa de câmera', 'NotAllowedError');
      };
    });
    await page.route('**/rest/v1/**', (route) => route.fulfill({ json: [] }));

    // Keep the local HTTP app reachable in WebKit with the production CSP.
    await page.route('http://localhost:3001/', async (route) => {
      const response = await route.fetch();
      const headers = response.headers();
      const policy = headers['content-security-policy'];
      if (policy) headers['content-security-policy'] = policy.replace(/\s*upgrade-insecure-requests\s*;?/g, '');
      await route.fulfill({ response, headers });
    });

    await page.goto('/');
    await page.getByRole('button', { name: 'Postar', exact: true }).click();
    const gallery = page.getByRole('button', { name: 'Criar publicação de galeria' });
    await expect(gallery).toBeVisible();
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 10000 }),
      gallery.click(),
    ]);
    await fileChooser.setFiles(file);

    const composer = page.getByRole('dialog', { name: 'Criar Publicação' });
    await expect(composer).toBeVisible();
    if (file.mimeType.startsWith('image/')) {
      const preview = composer.getByAltText('Prévia da imagem');
      await expect(preview).toBeVisible();
      await expect(preview).toHaveJSProperty('naturalWidth', 1);
      await expect(preview).toHaveCSS('object-fit', 'scale-down');
      const photoBounds = await preview.boundingBox();
      const captionBounds = await composer.getByLabel('Legenda').boundingBox();
      expect(photoBounds).toBeTruthy();
      expect(captionBounds).toBeTruthy();
      expect(photoBounds!.y + photoBounds!.height).toBeLessThan(captionBounds!.y);
    } else {
      await expect(composer.locator('video')).toHaveAttribute('src', /^blob:/);
    }
    await expect(composer.getByLabel('Legenda')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-camera-requests', '0');
  });
}
