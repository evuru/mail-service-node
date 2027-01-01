import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KorSendAccount, KorSend, verifyWebhook, signWebhook, WebhookVerificationError } from '../src/index.ts';
import { fakeFetch } from './helpers.ts';

test('login returns a session token and an account client', async () => {
  const { fetch, calls } = fakeFetch({ body: { token: 'jwt1', user: { _id: 'u1', email: 'ada@acme.test' } } }, { body: [] });
  const res = await KorSendAccount.login('ada@acme.test', 'pw', { fetch, baseUrl: 'https://api.test' });
  assert.equal(res.data?.token, 'jwt1');
  assert.equal(calls[0].url.pathname, '/v1/auth/login');
  assert.equal(calls[0].headers.authorization, undefined);
  await res.data!.account.apps.list();
  assert.equal(calls[1].headers.authorization, 'Bearer jwt1');
  assert.equal(calls[1].url.pathname, '/v1/apps');
});

test('switchApp makes an app active and returns a KorSend client with its key', async () => {
  const { fetch, calls } = fakeFetch(
    { body: { _id: 'app1', app_name: 'Acme', api_key: 'app1-key', my_role: 'owner' } },
    { body: { id: 'em_1' } },
  );
  const account = new KorSendAccount('jwt1', { fetch, baseUrl: 'https://api.test' });
  assert.equal(account.activeAppId, null);
  assert.throws(() => account.app, /No active app/);
  const res = await account.switchApp('app1');
  assert.ok(res.data instanceof KorSend);
  assert.equal(account.activeAppId, 'app1');
  await account.app.emails.send({ to: 'b@x.test', subject: 's', text: 't' });
  assert.equal(calls[1].headers.authorization, 'Bearer app1-key');
  assert.equal(calls[1].url.pathname, '/v2/emails');
  account.clearActiveApp();
  assert.equal(account.activeAppId, null);
});

test('switchApp passes through a not-found error and keeps the old app', async () => {
  const { fetch } = fakeFetch({ body: { _id: 'a', api_key: 'k1' } }, { status: 404, body: { error: 'App not found' } });
  const account = new KorSendAccount('jwt1', { fetch, baseUrl: 'https://api.test' });
  await account.switchApp('a');
  const res = await account.switchApp('b');
  assert.equal(res.error?.name, 'not_found');
  assert.equal(account.activeAppId, 'a');
});

test('member roles and permissions go to the app members routes', async () => {
  const { fetch, calls } = fakeFetch({ body: {} });
  const account = new KorSendAccount('jwt1', { fetch, baseUrl: 'https://api.test' });
  await account.apps.members.add('app1', { email: 'bo@acme.test', role: 'editor' });
  await account.apps.members.update('app1', 'u2', { can_delete: false });
  assert.equal(calls[0].url.pathname, '/v1/apps/app1/members');
  assert.deepEqual(calls[0].body, { email: 'bo@acme.test', role: 'editor' });
  assert.equal(calls[1].method, 'PUT');
  assert.equal(calls[1].url.pathname, '/v1/apps/app1/members/u2');
});

const secret = `whsec_${Buffer.from('0123456789abcdef0123456789abcdef').toString('base64')}`;

test('verifyWebhook accepts a good signature and returns the event', () => {
  const body = JSON.stringify({ type: 'email.sent', created_at: '2027-01-01T00:00:00Z', data: { email_id: 'em_1' } });
  const ts = Math.floor(Date.now() / 1000);
  const headers = { 'webhook-id': 'evt_1', 'webhook-timestamp': String(ts), 'webhook-signature': `v1,wrong ${signWebhook(secret, 'evt_1', ts, body)}` };
  const event = verifyWebhook({ payload: body, headers, secret });
  assert.equal(event.type, 'email.sent');
  // Headers objects work too.
  assert.equal(verifyWebhook({ payload: Buffer.from(body), headers: new Headers(headers), secret }).type, 'email.sent');
});

test('verifyWebhook rejects a changed body, a wrong secret, an old timestamp and missing headers', () => {
  const body = '{"type":"email.sent"}';
  const ts = Math.floor(Date.now() / 1000);
  const headers = { 'webhook-id': 'evt_1', 'webhook-timestamp': String(ts), 'webhook-signature': signWebhook(secret, 'evt_1', ts, body) };
  assert.throws(() => verifyWebhook({ payload: body + ' ', headers, secret }), WebhookVerificationError);
  assert.throws(() => verifyWebhook({ payload: body, headers, secret: 'whsec_b3RoZXI=' }), /does not match/);
  const old = { ...headers, 'webhook-timestamp': String(ts - 600), 'webhook-signature': signWebhook(secret, 'evt_1', ts - 600, body) };
  assert.throws(() => verifyWebhook({ payload: body, headers: old, secret }), /too old/);
  assert.throws(() => verifyWebhook({ payload: body, headers: {}, secret }), /Missing/);
});
