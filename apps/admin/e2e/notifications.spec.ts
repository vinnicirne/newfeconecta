import { expect, test, type Page } from '@playwright/test';
import { keepWebKitNavigationOnLocalHttp } from './local-http';

const user = { id: '11111111-1111-4111-8111-111111111111', username: 'atividade', full_name: 'Conta de teste' };
const sender = { id: '22222222-2222-4222-8222-222222222222', username: 'maria', full_name: 'Maria Souza', avatar_url: null };
const storyId = '33333333-3333-4333-8333-333333333333';
const expiredId = '44444444-4444-4444-8444-444444444444';
const notificationId = '55555555-5555-4555-8555-555555555555';
const commentId = '66666666-6666-4666-8666-666666666666';
const postId = '77777777-7777-4777-8777-777777777777';
const chatNotificationId = '99999999-9999-4999-8999-999999999999';
const incomingMessage = 'Mensagem recebida no chat';

async function mockActivity(page: Page) {
  await page.addInitScript(profile => {
    localStorage.setItem('feconecta_onboard_v1_seen', 'true');
    localStorage.setItem('fc_profile_cache', JSON.stringify(profile));
    localStorage.setItem('fc-auth-token', JSON.stringify({
      access_token: 'activity-test-token', refresh_token: 'activity-test-refresh', token_type: 'bearer',
      expires_at: Math.floor(Date.now() / 1000) + 3600, user: profile,
    }));
  }, user);
  await page.route('**/api/ads/serve**', route => route.fulfill({ json: { campaign_id: null } }));
  await page.route('**/auth/v1/user**', route => route.fulfill({ json: user }));
  let read = false;
  await page.route('**/rest/v1/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const table = url.pathname.split('/').pop();
    const currentTime = new Date().toISOString();
    if (table === 'get_chat_history') {
      return route.fulfill({ json: [{
        id: chatNotificationId, sender_id: sender.id, receiver_id: user.id,
        content: incomingMessage, is_read: false, created_at: currentTime,
      }] });
    }
    if (table === 'direct_messages' && request.method() === 'POST') {
      return route.fulfill({ json: { ...request.postDataJSON(), id: commentId, created_at: currentTime } });
    }
    if (table === 'notifications') {
      if (request.method() === 'POST') return route.fulfill({ status: 201 });
      if (request.method() === 'PATCH') {
        read = true;
        return route.fulfill({ status: 204 });
      }
      const reaction = {
        id: notificationId, type: 'story_reaction', story_id: storyId, sender_id: sender.id,
        content: 'reagiu ao seu status: 🙌', is_read: read, created_at: currentTime, sender,
      };
      const comment = {
        id: '88888888-8888-4888-8888-888888888888', type: 'comment',
        post_id: postId, sender_id: sender.id, metadata: { comment_id: commentId },
        content: 'O comentário que apareceu na notificação.', is_read: true, created_at: currentTime, sender,
      };
      if (url.searchParams.get('id') === `eq.${chatNotificationId}`) {
        return route.fulfill({ json: [{
          id: chatNotificationId, type: 'message', sender_id: sender.id,
          content: incomingMessage, is_read: false, created_at: currentTime, sender,
        }] });
      }
      return route.fulfill({
        json: url.searchParams.has('id') ? [reaction]
          : url.searchParams.get('is_read') === 'eq.false' ? (read ? [] : [reaction]) : [reaction, comment],
      });
    }
    if (table === 'stories' && url.searchParams.get('id') === `eq.${storyId}`) {
      return route.fulfill({ json: [{
        id: storyId, author_id: sender.id, media_type: 'text', content: 'O story exato da notificação',
        background_color: '#075e54', expires_at: '2099-12-31T00:00:00Z', created_at: currentTime,
      }] });
    }
    if (table === 'profiles') {
      const profile = url.searchParams.get('id') === `eq.${sender.id}` ? sender : user;
      return route.fulfill({
        json: request.headers().accept?.includes('vnd.pgrst.object') ? profile : [profile],
      });
    }
    return route.fulfill({ json: [] });
  });
}

test('atividade mostra contexto, respeita as não lidas e abre o story exato', async ({ page, browserName }) => {
  test.setTimeout(90_000);
  if (browserName === 'webkit') await keepWebKitNavigationOnLocalHttp(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await mockActivity(page);
  await page.goto('/notifications');
  const reaction = page.getByRole('link', { name: /Maria Souza reagiu ao seu story/ });
  await expect(reaction).toHaveAttribute('href', `/stories/${storyId}`);
  await expect(reaction).toContainText('🙌');
  const comment = page.getByRole('link', { name: /Maria Souza comentou/ });
  await expect(comment).toContainText('O comentário que apareceu na notificação.');
  await expect(comment).toHaveAttribute('href', `/post/${postId}?activity=comments&comment=${commentId}`);
  await page.getByRole('button', { name: 'Não lidas', exact: true }).click();
  await expect(comment).toHaveCount(0);
  const markedRead = page.waitForRequest(request => request.method() === 'PATCH' && request.url().includes('notifications'));
  await reaction.click();
  expect((await markedRead).postDataJSON()).toMatchObject({ is_read: true });
  await expect(page).toHaveURL(new RegExp(`/stories/${storyId}$`), { timeout: 15000 });
  await expect(page.getByText('O story exato da notificação')).toBeVisible();
});

test('o link de push resolve a atividade e links antigos de stories exibem um estado de expiração', async ({ page, browserName }) => {
  test.setTimeout(90_000);
  if (browserName === 'webkit') await keepWebKitNavigationOnLocalHttp(page);
  await mockActivity(page);
  await page.goto(`/notifications/open/${notificationId}`);
  await expect(page).toHaveURL(new RegExp(`/stories/${storyId}$`), { timeout: 15000 });
  await expect(page.getByText('O story exato da notificação')).toBeVisible();
  const legacy = await page.request.get(`/story/${expiredId}`, { maxRedirects: 0 });
  expect(legacy.status()).toBe(307);
  expect(legacy.headers().location).toBe(`/stories/${expiredId}`);
  await page.goto(`/stories/${expiredId}`);
  await expect(page).toHaveURL(new RegExp(`/stories/${expiredId}$`));
  await expect(page.getByRole('heading', { name: 'Story indisponível' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver Stories', exact: true })).toHaveAttribute('href', '/stories');
});

test('o link de push abre a conversa e uma resposta registra a notificação para o outro usuário', async ({ page, browserName }) => {
  test.setTimeout(90_000);
  if (browserName === 'webkit') await keepWebKitNavigationOnLocalHttp(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await mockActivity(page);
  await page.goto(`/notifications/open/${chatNotificationId}`);
  await expect(page).toHaveURL(`/messages?userId=${sender.id}`, { timeout: 30_000 });
  await expect(page.getByRole('heading', { name: sender.full_name })).toBeVisible();
  await expect(page.getByText(incomingMessage)).toBeVisible();

  const message = page.getByPlaceholder('Digite uma mensagem');
  await message.fill('Resposta no chat');
  const created = page.waitForRequest(request =>
    request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/rest/v1/notifications'));
  await message.press('Enter');
  expect((await created).postDataJSON()).toMatchObject({
    type: 'message', recipient_id: sender.id, sender_id: user.id,
    profile_id: sender.id, user_id: user.id,
    content: 'Resposta no chat', is_read: false, priority: 'high',
    metadata: { push_banner: true, sound: 'default' },
  });
});
