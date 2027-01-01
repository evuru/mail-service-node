import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KorSend, KorSendV1, KorSendDevice, KorSendError, SDK_VERSION, Resource } from '../src/index.ts';
import { fakeFetch } from './helpers.ts';

const opts = (f: typeof fetch) => ({ fetch: f, baseUrl: 'https://api.test', maxRetries: 2 });

test('sends an email to /v2/emails with a Bearer key, JSON and an idempotency key', async () => {
  const { fetch, calls } = fakeFetch({ body: { id: 'em_1' } });
  const ks = new KorSend('ks_live_abc', opts(fetch));
  const res = await ks.emails.send({ from: 'a@acme.test', to: 'b@x.test', subject: 'Hi', html: '<p>Hi</p>' }, { idempotencyKey: 'order-1' });
  assert.deepEqual(res.data, { id: 'em_1' });
  assert.equal(res.error, null);
  const c = calls[0];
  assert.equal(c.method, 'POST');
  assert.equal(c.url.toString(), 'https://api.test/v2/emails');
  assert.equal(c.headers.authorization, 'Bearer ks_live_abc');
  assert.equal(c.headers['idempotency-key'], 'order-1');
  assert.equal(c.headers['content-type'], 'application/json');
  assert.equal(c.headers['user-agent'], `kor-send-node/${SDK_VERSION}`);
  assert.deepEqual(c.body, { from: 'a@acme.test', to: 'b@x.test', subject: 'Hi', html: '<p>Hi</p>' });
});

test('returns v2 errors as values with the API name', async () => {
  const { fetch } = fakeFetch({ status: 401, body: { statusCode: 401, name: 'restricted_api_key', message: 'This API key can only send.' } });
  const ks = new KorSend('ks_live_abc', opts(fetch));
  const res = await ks.domains.list();
  assert.equal(res.data, null);
  assert.ok(res.error instanceof KorSendError);
  assert.equal(res.error.statusCode, 401);
  assert.equal(res.error.name, 'restricted_api_key');
  assert.equal(res.error.message, 'This API key can only send.');
});

test('keeps extra error fields in details', async () => {
  const { fetch } = fakeFetch({ status: 422, body: { statusCode: 422, name: 'invalid_logo', message: 'Bad', errors: ['no title'] } });
  const res = await new KorSend('k', opts(fetch)).bimi.uploadLogo({ domain: 'acme.test', svg: '<svg/>' });
  assert.deepEqual(res.error?.details, { errors: ['no title'] });
});

test('turns v1 { error } bodies and plain text into errors', async () => {
  const a = fakeFetch({ status: 401, body: { error: 'Invalid API key' } });
  const r1 = await new KorSendV1('uuid-key', opts(a.fetch)).send({ template_slug: 'welcome', recipient: 'x@y.test' });
  assert.equal(r1.error?.name, 'unauthorized');
  assert.equal(r1.error?.message, 'Invalid API key');
  assert.equal(a.calls[0].headers['x-api-key'], 'uuid-key');
  assert.equal(a.calls[0].url.pathname, '/v1/send');

  const b = fakeFetch({ status: 502, body: 'Bad Gateway' });
  const r2 = await new KorSend('k', { ...opts(b.fetch), maxRetries: 0 }).emails.get('x');
  assert.equal(r2.error?.name, 'bad_gateway');
  assert.equal(r2.error?.message, 'Bad Gateway');
});

test('retries reads on 503 and honours Retry-After', async () => {
  const { fetch, calls } = fakeFetch(
    { status: 503, body: { statusCode: 503, name: 'service_unavailable', message: 'busy' }, headers: { 'retry-after': '0' } },
    { body: { object: 'list', data: [], has_more: false } },
  );
  const res = await new KorSend('k', opts(fetch)).contacts.list();
  assert.equal(calls.length, 2);
  assert.deepEqual(res.data, { object: 'list', data: [], has_more: false });
});

test('does not retry a send without an idempotency key, but does with one', async () => {
  const busy = { status: 503, body: { statusCode: 503, name: 'x', message: 'busy' }, headers: { 'retry-after': '0' } };
  const a = fakeFetch(busy);
  await new KorSend('k', opts(a.fetch)).emails.send({ to: 'b@x.test', subject: 's', text: 't' });
  assert.equal(a.calls.length, 1);

  const b = fakeFetch(busy, { body: { id: 'em_2' } });
  const res = await new KorSend('k', opts(b.fetch)).emails.send({ to: 'b@x.test', subject: 's', text: 't' }, { idempotencyKey: 'k1' });
  assert.equal(b.calls.length, 2);
  assert.equal(res.data?.id, 'em_2');
});

test('batch sends x-batch-validation when asked', async () => {
  const { fetch, calls } = fakeFetch({ body: { data: [{ id: '1' }], errors: [] } });
  await new KorSend('k', opts(fetch)).emails.batch([{ to: 'a@b.test', subject: 's', text: 't' }], { validation: 'permissive' });
  assert.equal(calls[0].url.pathname, '/v2/emails/batch');
  assert.equal(calls[0].headers['x-batch-validation'], 'permissive');
});

test('listAll walks every page with after=<last id>', async () => {
  const { fetch, calls } = fakeFetch(
    { body: { object: 'list', has_more: true, data: [{ id: 'c3' }, { id: 'c2' }] } },
    { body: { object: 'list', has_more: false, data: [{ id: 'c1' }] } },
  );
  const ids: string[] = [];
  for await (const c of new KorSend('k', opts(fetch)).contacts.listAll({ segment_id: 'seg1' })) ids.push(c.id);
  assert.deepEqual(ids, ['c3', 'c2', 'c1']);
  assert.equal(calls[0].url.searchParams.get('limit'), '100');
  assert.equal(calls[0].url.searchParams.get('segment_id'), 'seg1');
  assert.equal(calls[1].url.searchParams.get('after'), 'c2');
});

test('listAll throws the KorSendError when a page fails', async () => {
  const { fetch } = fakeFetch({ status: 403, body: { statusCode: 403, name: 'invalid_api_key', message: 'nope' } });
  await assert.rejects(async () => { for await (const _ of new KorSend('k', opts(fetch)).domains.listAll()) { /* */ } }, { name: 'invalid_api_key' });
});

test('encodes ids and emails in paths', async () => {
  const { fetch, calls } = fakeFetch({ body: {} });
  await new KorSend('k', opts(fetch)).contacts.get('ada+x@acme.test');
  assert.equal(calls[0].url.pathname, '/v2/contacts/ada%2Bx%40acme.test');
});

test('times out with a timeout error', async () => {
  const slow = (async (_u: string, init: RequestInit) => new Promise((_r, rej) => {
    init.signal!.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')));
  })) as unknown as typeof fetch;
  // AbortSignal.timeout does not keep Node running on its own (a real socket would).
  const keepAlive = setTimeout(() => undefined, 5_000);
  const res = await new KorSend('k', { fetch: slow, baseUrl: 'https://api.test', timeoutMs: 20, maxRetries: 0 }).emails.get('x');
  clearTimeout(keepAlive);
  assert.equal(res.error?.name, 'timeout');
});

test('versions: KorSend is v2, korSend.v1 is the frozen v1 client', () => {
  const { fetch } = fakeFetch({ body: {} });
  const ks = new KorSend('uuid-app-key', opts(fetch));
  assert.equal(KorSend.apiVersion, 'v2');
  assert.equal(ks.apiVersion, 'v2');
  assert.equal(ks.keyType, 'v1_app_key');
  assert.equal(ks.v1.apiVersion, 'v1');
  assert.equal(ks.v1.http.baseUrl, 'https://api.test');
  assert.throws(() => new KorSend('ks_live_x', opts(fetch)).v1, /v1 only accepts/);
});

test('reads the key and host from the environment', () => {
  process.env.KOR_SEND_API_KEY = 'ks_live_env';
  process.env.KOR_SEND_BASE_URL = 'https://env.test/';
  try {
    const ks = new KorSend();
    assert.equal(ks.http.baseUrl, 'https://env.test');
    assert.equal(ks.keyType, 'v2_key');
  } finally {
    delete process.env.KOR_SEND_API_KEY;
    delete process.env.KOR_SEND_BASE_URL;
  }
  assert.throws(() => new KorSend(), /Missing API key/);
});

test('extend adds a plug-in resource that shares the HTTP layer', async () => {
  class Reports extends Resource { weekly() { return this.http.get<{ ok: boolean }>('/reports/weekly'); } }
  const { fetch, calls } = fakeFetch({ body: { ok: true } });
  const ks = new KorSend('k', opts(fetch)).extend('reports', (h) => new Reports(h));
  const res = await ks.reports.weekly();
  assert.equal(res.data?.ok, true);
  assert.equal(calls[0].url.pathname, '/v2/reports/weekly');
  assert.throws(() => ks.extend('emails', () => 1), /already has/);
});

test('device client uses Authorization: Device <token> under /v2/device', async () => {
  const { fetch, calls } = fakeFetch({ body: { object: 'list', has_more: false, data: [] } });
  await new KorSendDevice('dev_tok', opts(fetch)).claim({ limit: 5 });
  assert.equal(calls[0].url.pathname, '/v2/device/messages/claim');
  assert.equal(calls[0].headers.authorization, 'Device dev_tok');
  assert.deepEqual(calls[0].body, { limit: 5 });
});

test('metrics turns Date values into ISO strings', async () => {
  const { fetch, calls } = fakeFetch({ body: {} });
  await new KorSend('k', opts(fetch)).metrics.get({ from: new Date('2027-01-01T00:00:00Z') });
  assert.equal(calls[0].url.searchParams.get('from'), '2027-01-01T00:00:00.000Z');
  assert.equal(calls[0].url.searchParams.has('to'), false);
});
