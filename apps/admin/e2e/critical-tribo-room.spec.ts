import { expect, test, type Page, type Route } from '@playwright/test';
import { keepWebKitNavigationOnLocalHttp } from './local-http';

const userId = '44444444-4444-4444-8444-444444444444';
const roomId = '55555555-5555-4555-8555-555555555555';
const authorId = '66666666-6666-4666-8666-666666666666';
const reelId = '77777777-7777-4777-8777-777777777777';
const coverPath = `${userId}/88888888-8888-4888-8888-888888888888.png`;
const coverPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jL9kAAAAASUVORK5CYII=', 'base64');

async function mockAuthenticatedBackend(page: Page) {
  await page.addInitScript((profile) => {
    const now = Math.floor(Date.now() / 1000);
    window.localStorage.setItem('feconecta_onboard_v1_seen', 'true');
    window.localStorage.setItem('fc_profile_cache', JSON.stringify(profile));
    window.localStorage.setItem('fc-auth-token', JSON.stringify({
      access_token: 'playwright-fake-access-token',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: now + 3600,
      refresh_token: 'playwright-fake-refresh-token',
      user: {
        id: profile.id,
        aud: 'authenticated',
        role: 'authenticated',
        email: 'e2e@example.invalid',
        user_metadata: { full_name: profile.full_name },
      },
    }));
  }, { id: userId, username: 'e2e-room-user', full_name: 'Usuário E2E', role: 'user', is_verified: false });

  await page.route('**/auth/v1/user**', (route: Route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      id: userId,
      aud: 'authenticated',
      role: 'authenticated',
      email: 'e2e@example.invalid',
      user_metadata: { full_name: 'Usuário E2E' },
    }),
  }));

  await page.route('**/auth/v1/token**', (route: Route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      access_token: 'playwright-fake-access-token',
      token_type: 'bearer',
      expires_in: 3600,
      refresh_token: 'playwright-fake-refresh-token',
      user: { id: userId, aud: 'authenticated', role: 'authenticated', email: 'e2e@example.invalid' },
    }),
  }));

  await page.route('**/storage/v1/object/room-covers/**', (route) => {
    const path = new URL(route.request().url()).pathname.split('/room-covers/')[1];
    return route.fulfill({ json: { Key: `room-covers/${path}` } });
  });
  await page.route('**/storage/v1/object/sign/room-covers/**', (route) => {
    return route.request().method() === 'POST'
      ? route.fulfill({ json: { signedURL: `/object/sign/room-covers/${coverPath}?token=cover-test` } })
      : route.fulfill({ contentType: 'image/png', body: coverPng });
  });

  await page.route('**/rest/v1/**', async (route: Route) => {
    const url = new URL(route.request().url());
    const resource = url.pathname.split('/').pop();
    let rows: any = [];

    if (resource === 'get_tribo_reels') {
      rows = [{
        id: reelId,
        content: 'Reel de teste da Tribo',
        media_url: 'https://example.invalid/reel-e2e.mp4',
        media_type: 'video',
        post_type: 'video',
        created_at: new Date().toISOString(),
        likes_count: 2,
        comments_count: 0,
        reposts_count: 0,
        views_count: 0,
        author_id: authorId,
        author_username: 'autor-e2e',
        author_name: 'Autor E2E',
        author_avatar: null,
        is_liked: false,
        is_reposted: false,
        is_saved: false,
      }];
    } else if (resource === 'rooms') {
      rows = [{
        id: roomId,
        name: 'Sala E2E',
        creator_id: userId,
        status: 'active',
        visibility: 'public',
        cover_path: coverPath,
        duration_minutes: 60,
        created_at: new Date().toISOString(),
        profiles: { full_name: 'Líder E2E', avatar_url: null },
      }];
    } else if (resource === 'profiles') {
      const profile = { id: userId, username: 'e2e-room-user', full_name: 'Usuário E2E', role: 'user', is_verified: false };
      const accept = route.request().headers()['accept'] || '';
      rows = accept.includes('vnd.pgrst.object') ? profile : [profile];
    }

    const accept = route.request().headers()['accept'] || '';
    const body = accept.includes('vnd.pgrst.object') && Array.isArray(rows)
      ? rows[0] ?? null
      : rows;

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'content-range': '0-0/*' },
      body: JSON.stringify(body),
    });
  });
}

test('organizador agenda uma sala no celular e a entrada abre no horário marcado', async ({ page, browserName }) => {
  test.setTimeout(100_000);
  if (browserName === 'webkit') await keepWebKitNavigationOnLocalHttp(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await mockAuthenticatedBackend(page);

  const now = new Date();
  now.setSeconds(0, 0);
  const leadTime = 30 * 60_000;
  const scheduledAt = new Date(now.getTime() + leadTime);
  await page.clock.install({ time: now });
  let scheduledRoom: Record<string, unknown> | undefined;
  let tokenRequests = 0;

  await page.route('**/rest/v1/rooms?*', async route => {
    if (route.request().method() === 'POST') {
      scheduledRoom = {
        ...route.request().postDataJSON(),
        id: roomId,
        created_at: now.toISOString(),
        profiles: { full_name: 'Usuário E2E', avatar_url: null },
      };
      return route.fulfill({ status: 201, json: scheduledRoom });
    }
    const single = route.request().headers()['accept']?.includes('vnd.pgrst.object');
    return route.fulfill({ json: single ? scheduledRoom : scheduledRoom ? [scheduledRoom] : [] });
  });
  await page.route('**/api/livekit/token?*', route => {
    tokenRequests++;
    return route.fulfill({ status: 503, json: { error: 'Conexão de teste.' } });
  });

  await page.goto('/room');
  await page.getByRole('button', { name: 'Criar sala de guerra' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nova Sala de Guerra' });
  await dialog.getByLabel('Assunto da Oração').fill('Encontro agendado');
  await dialog.getByRole('checkbox', { name: 'Agendar para mais tarde' }).check();
  const scheduledInput = dialog.getByLabel('Data e hora de início');
  const asLocalInput = (date: Date) => page.evaluate(value => {
    const local = new Date(value);
    return new Date(local.getTime() - local.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  }, date.toISOString());
  await scheduledInput.fill(await asLocalInput(new Date(now.getTime() - 60_000)));
  await dialog.getByRole('button', { name: 'Agendar sala' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Escolha uma data e um horário futuros para a reunião.');
  await scheduledInput.fill(await asLocalInput(scheduledAt));
  await dialog.getByRole('button', { name: 'Agendar sala' }).click();
  await expect(dialog).toBeHidden();
  expect(scheduledRoom).toMatchObject({ name: 'Encontro agendado', scheduled_at: scheduledAt.toISOString(), duration_minutes: 15 });

  const room = page.getByRole('button', { name: 'Ver agendamento de Encontro agendado' });
  await expect(room.getByText('Agendada', { exact: true })).toBeVisible();
  await expect(room.locator('time')).toHaveAttribute('datetime', scheduledAt.toISOString());
  await room.click();
  await expect(page.getByText('Sala agendada', { exact: true })).toBeVisible({ timeout: 30_000 });
  const enter = page.getByRole('button', { name: 'Entrar na sala', exact: true });
  await expect(enter).toBeDisabled();
  expect(tokenRequests).toBe(0);
  await page.clock.fastForward(leadTime + 1_000);
  await expect(enter).toBeEnabled();
  await enter.click();
  await expect.poll(() => tokenRequests).toBe(1);
});

test('Tribo compartilha reels nos Stories e Rooms cria sala com capa no mobile', async ({ page, browserName }) => {
  test.setTimeout(90_000);
  if (browserName === 'webkit') await keepWebKitNavigationOnLocalHttp(page);
  const runtimeErrors: string[] = [];
  page.on('pageerror', (error) => runtimeErrors.push(error.message));
  await page.setViewportSize({ width: 375, height: 812 });
  await mockAuthenticatedBackend(page);

  let failVideo = () => {};
  const waitForVideoFailure = new Promise<void>((resolve) => { failVideo = resolve; });
  await page.route('**/reel-e2e.mp4', async (route) => {
    if (browserName === 'chromium') await waitForVideoFailure;
    await route.abort();
  });
  await page.goto('/tribo', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Reel de teste da Tribo')).toBeVisible({ timeout: 30000 });
  if (browserName === 'chromium') {
    await page.locator('video[data-reel-id]').first().evaluate((video) => {
      video.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    const reelPlayButton = page.getByRole('button', { name: 'Reproduzir vídeo' });
    await expect(reelPlayButton).toHaveCSS('width', '56px');
    await expect(reelPlayButton).toHaveCSS('height', '56px');
    failVideo();
    await expect(page.getByText('Este vídeo não pôde ser carregado.')).toBeVisible();
  }
  const share = page.getByRole('button', { name: 'Compartilhar publicação' });
  await expect(share.locator('svg')).toHaveCSS('width', '18px');
  expect((await share.boundingBox())?.width).toBeGreaterThanOrEqual(44);
  const author = page.getByRole('heading', { name: '@autor-e2e' });
  expect((await author.boundingBox())?.y).toBeLessThan(630);
  await share.click();
  const storyRequest = page.waitForRequest((request) =>
    request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/rest/v1/stories'),
  );
  await page.getByRole('button', { name: 'Publicar nos Stories' }).click();
  expect((await storyRequest).postDataJSON()).toMatchObject({
    author_id: userId,
    shared_post_id: reelId,
    media_type: 'text',
  });
  await expect(page.getByText('Publicação compartilhada nos Stories!')).toBeVisible();
  await expect(page.locator('nextjs-portal')).toHaveCount(0);

  await page.goto('/room');
  const existingRoom = page.getByRole('button', { name: 'Entrar na sala Sala E2E, liderada por Líder E2E' });
  await expect(existingRoom).toBeVisible({ timeout: 30000 });
  await expect(existingRoom.locator('img[src*="room-covers"]')).toHaveJSProperty('naturalWidth', 1);
  await expect(page.getByRole('heading', { name: 'Como participar' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Como criar uma sala' })).toBeVisible();
  const createButton = page.getByRole('button', { name: 'Criar sala de guerra' });
  await expect(createButton).toBeVisible();
  const centerOffset = await createButton.evaluate((button) => {
    const buttonBounds = button.getBoundingClientRect();
    const headerBounds = button.closest('header')!.getBoundingClientRect();
    return Math.abs(buttonBounds.x + buttonBounds.width / 2 - headerBounds.x - headerBounds.width / 2);
  });
  expect(centerOffset).toBeLessThan(1);
  await createButton.click();

  const createDialog = page.getByRole('dialog', { name: 'Nova Sala de Guerra' });
  await expect(createDialog).toBeVisible();
  const subject = createDialog.getByLabel('Assunto da Oração');
  const submit = createDialog.getByRole('button', { name: 'Abrir sala agora' });
  await submit.click();
  await expect(subject).toBeFocused();
  await expect(subject).toHaveAttribute('aria-invalid', 'true');

  await createDialog.getByRole('button', { name: /30 min/ }).click();
  await expect(submit).toBeDisabled();
  await expect(createDialog.getByText(/mais de 15 minutos exigem um perfil verificado/)).toBeVisible();
  await createDialog.getByRole('button', { name: '15 min' }).click();
  await expect(submit).toBeEnabled();

  const privateOption = createDialog.getByRole('button', { name: 'Privada' });
  await privateOption.click();
  await expect(privateOption).toHaveAttribute('aria-pressed', 'true');
  await expect(createDialog.getByRole('searchbox', { name: /Convidar pessoas/ })).toBeVisible();

  const coverInput = createDialog.getByLabel('Imagem de capa (opcional)');
  await coverInput.setInputFiles({ name: 'capa.png', mimeType: 'image/png', buffer: coverPng });
  await expect(createDialog.getByAltText('Prévia da capa')).toHaveJSProperty('naturalWidth', 1);
  await subject.fill('  Oração de validação E2E  ');
  const coverUpload = page.waitForRequest((request) =>
    request.method() === 'POST' && new URL(request.url()).pathname.includes('/storage/v1/object/room-covers/'),
  );
  const createdRoomRequest = page.waitForRequest((request) =>
    request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/rest/v1/rooms'),
  );
  await subject.press('Enter');
  const uploadedPath = new URL((await coverUpload).url()).pathname.split('/room-covers/')[1];
  expect(uploadedPath).toMatch(new RegExp(`^${userId}/[0-9a-f-]+\\.(png|webp)$`));
  expect((await createdRoomRequest).postDataJSON()).toMatchObject({
    name: 'Oração de validação E2E',
    duration_minutes: 15,
    visibility: 'private',
    cover_path: uploadedPath,
  });
  await expect(createDialog).toBeHidden();
  await expect(page.locator('nextjs-portal')).toHaveCount(0);
  expect(runtimeErrors).toEqual([]);
});
