import assert from 'node:assert/strict';
import { activityLink, describeActivity, safeActivityLink } from './notification-activity.ts';

const id = '11111111-1111-4111-8111-111111111111';
const comment = '22222222-2222-4222-8222-222222222222';

Deno.test('prefers the exact story over a generic or stale destination', () => {
  assert.equal(activityLink({ type: 'message', story_id: id, sender_id: comment, link: '/feed' }), `/stories/${id}`);
  assert.equal(safeActivityLink(`https://newfeconecta.vercel.app/story/${id}`), `/stories/${id}`);
  assert.equal(safeActivityLink(`/feed?post=${id}`), `/post/${id}`);
});

Deno.test('resolves the correct comment, person, room and conversation', () => {
  assert.equal(activityLink({ type: 'like', post_id: id, metadata: { comment_id: comment } }), `/post/${id}?activity=comments&comment=${comment}`);
  assert.equal(activityLink({ type: 'comment', metadata: { post_id: id }, link: `/post/${id}` }), `/post/${id}?activity=comments`);
  assert.equal(activityLink({ type: 'follow', sender_username: 'maria.luz' }), '/profile/maria.luz');
  assert.equal(activityLink({ type: 'message', sender_id: id }), `/messages?userId=${id}`);
  assert.equal(activityLink({ type: 'room_invite', id, metadata: { room_id: comment } }), `/room/${comment}`);
  assert.equal(activityLink({ type: 'room_invite', id }), '/room');
  assert.equal(activityLink({ type: 'church_join_request', metadata: { church_slug: 'esperanca' } }), '/igreja/esperanca/admin/membros');
});

Deno.test('rejects unsupported destinations', () => {
  for (const value of ['javascript:alert(1)', '//invalid.example/evil', 'https://invalid.example/story', '/api/webhook']) {
    assert.equal(safeActivityLink(value), null);
  }
  assert.equal(activityLink({ type: 'message', sender_id: '../other' }), null);
});

Deno.test('preserves context from reactions, story replies, comments and broadcasts', () => {
  assert.deepEqual(describeActivity({ type: 'story_reaction', sender_name: 'Maria', content: 'reagiu ao seu status: 🙌' }),
    { title: 'Maria reagiu ao seu story.', excerpt: '🙌' });
  assert.deepEqual(describeActivity({ type: 'message', sender_name: 'Maria', story_id: id, content: 'Essa mensagem é importante.' }),
    { title: 'Maria respondeu ao seu story.', excerpt: 'Essa mensagem é importante.' });
  assert.deepEqual(describeActivity({ type: 'comment', sender_name: 'Maria', content: 'Obrigado!' }),
    { title: 'Maria comentou na sua publicação.', excerpt: 'Obrigado!' });
  assert.deepEqual(describeActivity({ type: 'broadcast', title: 'Aviso da comunidade', content: 'Novo encontro sexta.' }),
    { title: 'Aviso da comunidade', excerpt: 'Novo encontro sexta.' });
});
