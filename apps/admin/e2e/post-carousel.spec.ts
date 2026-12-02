import { expect, test } from '@playwright/test';

const authorId = '11111111-1111-4111-8111-111111111111';
const postId = '22222222-2222-4222-8222-222222222222';
const captionText = 'Publicação com fotos para o teste';
const firstImage = '/logo-fc.png?slide=1';
const secondImage = '/logo-fc.png?slide=2';
const thirdImage = '/logo-fc.png?slide=3';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP1sAAAAASUVORK5CYII=', 'base64');

test('o feed preserva as fotos, exibe a legenda abaixo das ações e aceita várias imagens', async ({ page }) => {
  test.setTimeout(60000);
  await page.addInitScript((id) => {
    const user = { id, username: 'perfil-teste', full_name: 'Perfil de teste' };
    localStorage.setItem('fc_profile_cache', JSON.stringify(user));
    localStorage.setItem('fc-auth-token', JSON.stringify({
      access_token: 'test-access-token',
      refresh_token: 'test-refresh-token',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user,
    }));
    localStorage.setItem('feconecta_onboard_v1_seen', '1');
    localStorage.setItem('fc_feed_controls_v1', JSON.stringify({ show_daily_verse: false, show_fenamoro_banner: false }));
  }, authorId);

  await page.route('**/logo-fc.png?slide=*', (route) => {
    const landscape = new URL(route.request().url()).searchParams.get('slide') === '2';
    const [width, height] = landscape ? [640, 320] : [320, 640];
    return route.fulfill({
      contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="green"/></svg>`,
    });
  });
  await page.route('**/api/ads/serve?format=feed', (route) => route.fulfill({ status: 204 }));

  await page.route('**/rest/v1/**', async (route) => {
    const table = new URL(route.request().url()).pathname.split('/').pop();
    let rows: unknown[] = [];
    if (table === 'profiles') rows = [{ id: authorId, full_name: 'Perfil de teste', username: 'perfil-teste' }];
    if (table === 'posts') rows = [{
      id: postId,
      user_id: authorId,
      post_type: 'image',
      content: captionText,
      created_at: '2026-11-20T19:00:00Z',
      media_url: firstImage,
      metadata: { media_layout: 'carousel', media_urls: [firstImage, secondImage, thirdImage] },
    }];
    await route.fulfill({ json: rows });
  });

  // Keep the local HTTP app reachable in WebKit when testing production build output.
  await page.route('http://localhost:3001/', async (route) => {
    const response = await route.fetch();
    const headers = response.headers();
    const policy = headers['content-security-policy'];
    if (policy) headers['content-security-policy'] = policy.replace(/\s*upgrade-insecure-requests\s*;?/g, '');
    await route.fulfill({ response, headers });
  });

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  const carousel = page.getByRole('region', { name: 'Publicação com 3 imagens' });
  await expect(carousel).toBeVisible({ timeout: 30000 });
  await page.reload();
  await expect(carousel).toBeVisible({ timeout: 30000 });
  await expect(carousel.getByText('1/3', { exact: true })).toBeVisible();
  await expect.poll(() => carousel.getByAltText('Imagem 1 da publicação').evaluate(img => (img as HTMLImageElement).naturalWidth))
    .toBe(320);
  const portraitBox = (await carousel.boundingBox())!;
  expect(portraitBox.height / portraitBox.width).toBeCloseTo(5 / 4, 2);
  await carousel.getByRole('button', { name: 'Próxima imagem' }).click();
  await expect(carousel.getByText('2/3', { exact: true })).toBeVisible();
  await expect.poll(() => carousel.getByAltText('Imagem 2 da publicação').evaluate(img => (img as HTMLImageElement).naturalWidth))
    .toBe(640);
  const landscapeBox = (await carousel.boundingBox())!;
  expect(landscapeBox.width).toBe(portraitBox.width);
  expect(landscapeBox.height).toBe(portraitBox.height);

  const post = page.locator(`#post-${postId}`);
  const caption = post.getByText(captionText);
  const share = post.getByRole('button', { name: 'Compartilhar publicação' });
  await expect(caption.getByRole('link', { name: 'Perfil de teste' })).toHaveAttribute('href', '/profile/perfil-teste');
  const shareBox = (await share.boundingBox())!;
  const captionBox = (await caption.boundingBox())!;
  expect(shareBox.y + shareBox.height).toBeLessThanOrEqual(captionBox.y);

  await post.getByRole('button', { name: 'Comentários' }).click();
  const commentInput = post.getByPlaceholder('Adicionar comentário...');
  await expect(commentInput).toBeVisible();
  expect(captionBox.y + captionBox.height).toBeLessThanOrEqual((await commentInput.boundingBox())!.y);

  await page.setViewportSize({ width: 1280, height: 900 });
  const gallery = page.getByRole('button', { name: 'Criar publicação de galeria' });
  await expect(gallery).toBeVisible();
  await expect(page.getByRole('button', { name: 'Criar publicação de carrossel' })).toHaveCount(0);

  const chooserPromise = page.waitForEvent('filechooser');
  await gallery.click();
  const chooser = await chooserPromise;
  await chooser.setFiles([
    { name: 'primeira.png', mimeType: 'image/png', buffer: png },
    { name: 'segunda.png', mimeType: 'image/png', buffer: png },
  ]);
  await expect(page.getByLabel('Fotos do carrossel')).toBeVisible();
  await expect(page.getByAltText('Foto 2 de 2')).toBeAttached();
});
