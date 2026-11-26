import assert from 'node:assert/strict';
import { deliverToInstallations } from './push-delivery.ts';

const browser = { installation_id: 'browser', token: 'browser-token' };
const phone = { installation_id: 'phone', token: 'phone-token' };

Deno.test('sends the same notification to an active browser and phone', async () => {
  const sent: string[] = [];
  const confirmed: string[] = [];
  const result = await deliverToInstallations([browser, phone], {
    claim: async () => 'claimed',
    send: async token => {
      sent.push(token);
      return new Response(null, { status: 200 });
    },
    confirm: async ({ installation_id }) => { confirmed.push(installation_id); },
    release: async () => assert.fail('unexpected release'),
    remove: async () => assert.fail('unexpected removal'),
  });
  assert.deepEqual(sent.sort(), [browser.token, phone.token]);
  assert.deepEqual(confirmed.sort(), [browser.installation_id, phone.installation_id]);
  assert.equal(result.delivered, 2);
});

Deno.test('removes only the registration rejected by Firebase', async () => {
  const removed: string[] = [];
  const result = await deliverToInstallations([browser, phone], {
    claim: async () => 'claimed',
    send: async token => token === phone.token
      ? Response.json({ error: { details: [{ errorCode: 'UNREGISTERED' }] } }, { status: 404 })
      : new Response(null, { status: 200 }),
    confirm: async () => {},
    release: async () => assert.fail('unexpected release'),
    remove: async ({ token }) => { removed.push(token); },
  });
  assert.deepEqual(removed, [phone.token]);
  assert.equal(result.delivered, 1);
  assert.equal(result.unregistered, 1);
});

Deno.test('can retry one failed device without resending a confirmed delivery', async () => {
  const confirmed = new Set<string>();
  const sent: string[] = [];
  let retry = false;
  const actions: Parameters<typeof deliverToInstallations>[1] = {
    claim: async ({ installation_id }) => confirmed.has(installation_id) ? 'delivered' : 'claimed',
    send: async token => {
      sent.push(token);
      return new Response(null, { status: token === phone.token && !retry ? 503 : 200 });
    },
    confirm: async ({ installation_id }) => { confirmed.add(installation_id); },
    release: async () => {},
    remove: async () => assert.fail('must not remove a device on a transient error'),
  };
  assert.equal((await deliverToInstallations([browser, phone], actions)).failed, 1);
  retry = true;
  assert.equal((await deliverToInstallations([browser, phone], actions)).delivered, 2);
  assert.deepEqual(sent, [browser.token, phone.token, phone.token]);
});

Deno.test('skips a logged-out installation and a delivery another worker already claimed', async () => {
  const result = await deliverToInstallations([browser, phone], {
    claim: async device => device === browser ? 'unavailable' : 'busy',
    send: async () => assert.fail('must not send'),
    confirm: async () => assert.fail('must not confirm'),
    release: async () => assert.fail('must not release'),
    remove: async () => assert.fail('must not remove'),
  });
  assert.equal(result.unavailable, 1);
  assert.equal(result.busy, 1);
});
