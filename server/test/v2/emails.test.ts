import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startHarness, Harness } from '../helpers/harness';
import { drain, makeJobsDue } from '../helpers/v2';
import { Email, EmailEvent } from '../../src/models/Email';
import { Job } from '../../src/models/Job';
import { Unsubscribe } from '../../src/models/Unsubscribe';
import { rawHeader } from '../helpers/smtpSink';

let h: Harness;
const auth = () => ({ Authorization: `Bearer ${h.key}` });

beforeAll(async () => { h = await startHarness(); });
afterAll(async () => { await h.stop(); });
beforeEach(async () => { await drain(); h.smtp.clear(); });

describe('v2 auth and errors', () => {
  it('needs a key, refuses a wrong one, and uses the v2 error shape', async () => {
    const a = await request(h.app).get('/v2/emails');
    expect(a.status).toBe(401);
    expect(a.body).toEqual({ statusCode: 401, name: 'missing_api_key', message: expect.any(String) });
    const b = await request(h.app).get('/v2/emails').set('Authorization', 'Bearer nope');
    expect(b.status).toBe(403);
    expect(b.body.name).toBe('invalid_api_key');
  });

  it('accepts the v1 key as Bearer or as X-API-KEY', async () => {
    expect((await request(h.app).get('/v2/emails').set(auth())).status).toBe(200);
    expect((await request(h.app).get('/v2/emails').set('X-API-KEY', h.key)).status).toBe(200);
  });

  it('answers unknown v2 routes with not_found', async () => {
    const r = await request(h.app).get('/v2/nothing-here').set(auth());
    expect(r.status).toBe(404);
    expect(r.body.name).toBe('not_found');
  });

  it('validation errors are 422 validation_error', async () => {
    const r = await request(h.app).post('/v2/emails').set(auth()).send({ to: 'not-an-address', subject: 'x', html: '<p>x</p>' });
    expect(r.status).toBe(422);
    expect(r.body).toMatchObject({ statusCode: 422, name: 'validation_error' });
  });
});

describe('POST /v2/emails', () => {
  it('queues, then sends with to list, cc, bcc, reply_to, text, headers, tags and attachments', async () => {
    const r = await request(h.app).post('/v2/emails').set(auth()).send({
      from: 'Acme Receipts <receipts@acme.test>',
      to: ['ada@example.com', 'Bob <bob@example.com>'],
      cc: 'carol@example.com', bcc: ['dan@example.com'], reply_to: 'support@acme.test',
      subject: 'Your receipt', html: '<p>Thanks</p>', text: 'Thanks',
      headers: { 'X-Entity-Ref-ID': '123' },
      tags: [{ name: 'category', value: 'receipt' }],
      attachments: [{ filename: 'r.txt', content: Buffer.from('hello').toString('base64'), content_type: 'text/plain' }],
    });
    expect(r.status).toBe(200);
    expect(Object.keys(r.body)).toEqual(['id']);
    const before = await request(h.app).get(`/v2/emails/${r.body.id}`).set(auth());
    expect(before.body.last_event).toBe('queued');

    await drain();
    expect(h.smtp.messages).toHaveLength(1);
    const m = h.smtp.messages[0];
    expect(m.envelopeTo.sort()).toEqual(['ada@example.com', 'bob@example.com', 'carol@example.com', 'dan@example.com']);
    expect(m.parsed.from?.text).toBe('"Acme Receipts" <receipts@acme.test>');
    expect(rawHeader(m.parsed, 'reply-to')).toBe('support@acme.test');
    expect(rawHeader(m.parsed, 'x-entity-ref-id')).toBe('123');
    expect(rawHeader(m.parsed, 'bcc')).toBeUndefined();
    expect(m.parsed.text?.trim()).toBe('Thanks');
    expect(m.parsed.attachments[0]).toMatchObject({ filename: 'r.txt', contentType: 'text/plain' });
    expect(m.parsed.attachments[0].content.toString()).toBe('hello');
    expect(m.parsed.messageId).toBe(`<${r.body.id}@acme.test>`);

    const after = await request(h.app).get(`/v2/emails/${r.body.id}`).set(auth());
    expect(after.body).toMatchObject({
      object: 'email', id: r.body.id, last_event: 'sent', to: ['ada@example.com', 'bob@example.com'],
      cc: ['carol@example.com'], tags: [{ name: 'category', value: 'receipt' }],
      attachments: [{ filename: 'r.txt', size: 5 }],
    });
    expect((await Email.findById(r.body.id))!.attachments[0].content).toBeFalsy(); // bytes dropped after send
    const events = await request(h.app).get(`/v2/emails/${r.body.id}/events`).set(auth());
    expect(events.body.data.map((e: { type: string }) => e.type)).toEqual(['sent']);
  });

  it('uses the app default sender when from is left out, and a verified alias when given', async () => {
    const a = await request(h.app).post('/v2/emails').set(auth()).send({ to: 'ada@example.com', subject: 'Hi', html: '<p>hi</p>' });
    const b = await request(h.app).post('/v2/emails').set(auth()).send({ alias: 'billing', to: 'ada@example.com', subject: 'Bill', html: '<p>b</p>' });
    expect(a.status).toBe(200); expect(b.status).toBe(200);
    await drain();
    const froms = h.smtp.messages.map((m) => m.parsed.from?.text).sort();
    expect(froms).toEqual(['"Acme Billing" <billing@acme.test>', '"Acme Team" <hello@acme.test>']);
    const bad = await request(h.app).post('/v2/emails').set(auth()).send({ alias: 'pending', to: 'ada@example.com', subject: 'x', html: 'x' });
    expect(bad.status).toBe(422);
    expect(bad.body.message).toMatch(/not been verified/);
  });

  it('renders a stored template by slug with variables and a pinned version', async () => {
    const r = await request(h.app).post('/v2/emails').set(auth()).send({
      to: 'ada@example.com', template: { id: 'receipt', version: 1, variables: { amount: '₦5,000' } },
    });
    expect(r.status).toBe(200);
    const e = await request(h.app).get(`/v2/emails/${r.body.id}`).set(auth());
    expect(e.body.subject).toBe('Receipt v1');
    expect(e.body.html).toContain('v1 ₦5,000');
    expect(e.body.template).toMatchObject({ slug: 'receipt', version: 1 });
    const missing = await request(h.app).post('/v2/emails').set(auth()).send({ to: 'ada@example.com', template: { id: 'nope' } });
    expect(missing.status).toBe(422);
    const mixed = await request(h.app).post('/v2/emails').set(auth()).send({ to: 'a@b.co', html: 'x', template: { id: 'receipt' } });
    expect(mixed.status).toBe(422);
  });

  it('refuses headers that Kor Send sets, bad tags and bad attachments', async () => {
    const base = { to: 'a@example.com', subject: 's', html: 'h' };
    for (const extra of [
      { headers: { From: 'x@y.z' } },
      { headers: { 'X-Bad': 'line\r\nInjected: 1' } },
      { tags: [{ name: 'has space', value: 'v' }] },
      { attachments: [{ filename: 'a.txt' }] },
      { attachments: [{ filename: 'a.txt', content: 'not base64!!' }] },
      { attachments: [{ filename: 'a.txt', path: 'ftp://x/y' }] },
      { to: Array.from({ length: 51 }, (_, i) => `u${i}@example.com`) },
    ]) {
      const r = await request(h.app).post('/v2/emails').set(auth()).send({ ...base, ...extra });
      expect(r.status, JSON.stringify(extra)).toBe(422);
    }
  });

  it('skips addresses on the v1 unsubscribe list or the v2 suppression list', async () => {
    await Unsubscribe.create({ app_id: h.mainApp._id, email: 'gone@example.com' });
    await request(h.app).post('/v2/suppressions').set(auth()).send({ address: 'blocked@example.com' }).expect(201);
    const all = await request(h.app).post('/v2/emails').set(auth()).send({ to: ['gone@example.com', 'blocked@example.com'], subject: 's', html: 'h' });
    const some = await request(h.app).post('/v2/emails').set(auth()).send({ to: ['gone@example.com', 'ok@example.com'], subject: 's', html: 'h' });
    await drain();
    expect((await Email.findById(all.body.id))!.last_event).toBe('suppressed');
    expect((await Email.findById(some.body.id))!.last_event).toBe('sent');
    expect(h.smtp.messages).toHaveLength(1);
    expect(h.smtp.messages[0].envelopeTo).toEqual(['ok@example.com']);
  });

  it('retries a failing SMTP server, records delivery_delayed, then fails', async () => {
    const r = await request(h.app).post('/v2/emails').set('Authorization', `Bearer ${h.brokenKey}`).send({ to: 'a@example.com', subject: 's', html: 'h' });
    for (let i = 0; i < 5; i++) { await drain(); await makeJobsDue(); }
    const e = await Email.findById(r.body.id);
    expect(e!.last_event).toBe('failed');
    expect(e!.attempts).toBe(5);
    const types = (await EmailEvent.find({ email_id: r.body.id }).sort({ created_at: 1 })).map((x) => x.type);
    expect(types).toEqual(['delivery_delayed', 'failed']);
  }, 60_000);
});

describe('scheduling', () => {
  it('schedules, reschedules and cancels', async () => {
    const r = await request(h.app).post('/v2/emails').set(auth()).send({ to: 'a@example.com', subject: 's', html: 'h', scheduled_at: 'in 2 hours' });
    expect(r.status).toBe(200);
    const e = await request(h.app).get(`/v2/emails/${r.body.id}`).set(auth());
    expect(e.body.last_event).toBe('scheduled');
    await drain();
    expect(h.smtp.messages).toHaveLength(0); // not due yet

    const at = new Date(Date.now() + 86_400_000).toISOString();
    const p = await request(h.app).patch(`/v2/emails/${r.body.id}`).set(auth()).send({ scheduled_at: at });
    expect(p.status).toBe(200);
    const job = await Job.findOne({ ref_id: r.body.id });
    expect(job!.run_at.toISOString()).toBe(at);

    const c = await request(h.app).post(`/v2/emails/${r.body.id}/cancel`).set(auth());
    expect(c.status).toBe(200);
    expect((await Email.findById(r.body.id))!.last_event).toBe('canceled');
    expect((await Job.findOne({ ref_id: r.body.id }))!.status).toBe('canceled');
    const again = await request(h.app).post(`/v2/emails/${r.body.id}/cancel`).set(auth());
    expect(again.status).toBe(409);
  });

  it('sends a scheduled email once it is due', async () => {
    const r = await request(h.app).post('/v2/emails').set(auth()).send({ to: 'a@example.com', subject: 'later', html: 'h', scheduled_at: new Date(Date.now() + 60_000).toISOString() });
    await makeJobsDue();
    await drain();
    expect(h.smtp.messages.map((m) => m.parsed.subject)).toEqual(['later']);
    expect((await Email.findById(r.body.id))!.last_event).toBe('sent');
  });

  it('refuses past dates and dates more than 30 days ahead', async () => {
    for (const scheduled_at of ['2020-01-01T00:00:00Z', new Date(Date.now() + 31 * 86_400_000).toISOString(), 'tomorrow-ish']) {
      const r = await request(h.app).post('/v2/emails').set(auth()).send({ to: 'a@example.com', subject: 's', html: 'h', scheduled_at });
      expect(r.status).toBe(422);
    }
  });
});

describe('POST /v2/emails/batch', () => {
  it('sends up to 100 emails and returns their ids', async () => {
    const r = await request(h.app).post('/v2/emails/batch').set(auth()).send([
      { to: 'a@example.com', subject: 'one', html: '1' },
      { to: 'b@example.com', subject: 'two', html: '2' },
    ]);
    expect(r.status).toBe(200);
    expect(r.body.data).toHaveLength(2);
    await drain();
    expect(h.smtp.messages.map((m) => m.parsed.subject).sort()).toEqual(['one', 'two']);
  });

  it('strict mode sends nothing when one email is bad', async () => {
    const count = await Email.countDocuments();
    const r = await request(h.app).post('/v2/emails/batch').set(auth()).send([
      { to: 'a@example.com', subject: 'one', html: '1' },
      { to: 'bad', subject: 'two', html: '2' },
    ]);
    expect(r.status).toBe(422);
    expect(r.body.message).toMatch(/^emails\[1\]/);
    expect(await Email.countDocuments()).toBe(count);
  });

  it('permissive mode sends the good ones and lists errors by index', async () => {
    const r = await request(h.app).post('/v2/emails/batch').set(auth()).set('x-batch-validation', 'permissive').send([
      { to: 'a@example.com', subject: 'one', html: '1' },
      { to: 'bad', subject: 'two', html: '2' },
      { to: 'c@example.com', subject: 'three', html: '3', scheduled_at: 'in 1 hour' },
    ]);
    expect(r.status).toBe(200);
    expect(r.body.data).toHaveLength(1);
    expect(r.body.errors.map((e: { index: number }) => e.index)).toEqual([1, 2]);
  });

  it('refuses more than 100 or an empty list', async () => {
    expect((await request(h.app).post('/v2/emails/batch').set(auth()).send([])).status).toBe(422);
    const many = Array.from({ length: 101 }, () => ({ to: 'a@example.com', subject: 's', html: 'h' }));
    expect((await request(h.app).post('/v2/emails/batch').set(auth()).send(many)).status).toBe(422);
  });
});

describe('Idempotency-Key', () => {
  it('returns the first response for a repeat, and refuses the key with a different body', async () => {
    const body = { to: 'a@example.com', subject: 'once', html: 'h' };
    const a = await request(h.app).post('/v2/emails').set(auth()).set('Idempotency-Key', 'order-1').send(body);
    await new Promise((r) => setTimeout(r, 50));
    const b = await request(h.app).post('/v2/emails').set(auth()).set('Idempotency-Key', 'order-1').send(body);
    expect(b.status).toBe(200);
    expect(b.body.id).toBe(a.body.id);
    expect(await Email.countDocuments({ subject: 'once' })).toBe(1);
    const c = await request(h.app).post('/v2/emails').set(auth()).set('Idempotency-Key', 'order-1').send({ ...body, subject: 'changed' });
    expect(c.status).toBe(409);
    expect(c.body.name).toBe('invalid_idempotent_request');
    const other = await request(h.app).post('/v2/emails').set('Authorization', `Bearer ${h.brokenKey}`).set('Idempotency-Key', 'order-1').send({ ...body, subject: 'other app' });
    expect(other.status).toBe(200); // keys are per app
  });
});

describe('lists and app isolation', () => {
  it('pages newest first with has_more, after and before', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      ids.push((await request(h.app).post('/v2/emails').set('Authorization', `Bearer ${h.otherKey}`).send({ from: 'x@other.test', to: 'a@example.com', subject: `p${i}`, html: 'h' })).body.id);
      await new Promise((r) => setTimeout(r, 5));
    }
    const p1 = await request(h.app).get('/v2/emails?limit=2').set('Authorization', `Bearer ${h.otherKey}`);
    expect(p1.body).toMatchObject({ object: 'list', has_more: true });
    expect(p1.body.data.map((e: { subject: string }) => e.subject)).toEqual(['p2', 'p1']);
    const p2 = await request(h.app).get(`/v2/emails?limit=2&after=${p1.body.data[1].id}`).set('Authorization', `Bearer ${h.otherKey}`);
    expect(p2.body.data.map((e: { subject: string }) => e.subject)).toEqual(['p0']);
    expect(p2.body.has_more).toBe(false);
    const back = await request(h.app).get(`/v2/emails?limit=2&before=${p2.body.data[0].id}`).set('Authorization', `Bearer ${h.otherKey}`);
    expect(back.body.data.map((e: { subject: string }) => e.subject)).toEqual(['p2', 'p1']);
    expect((await request(h.app).get('/v2/emails?limit=500').set(auth())).status).toBe(422);
  });

  it('cannot read another app\'s email', async () => {
    const r = await request(h.app).post('/v2/emails').set(auth()).send({ to: 'a@example.com', subject: 's', html: 'h' });
    const x = await request(h.app).get(`/v2/emails/${r.body.id}`).set('Authorization', `Bearer ${h.otherKey}`);
    expect(x.status).toBe(404);
  });
});

describe('scoped API keys', () => {
  it('creates a sending key that can send but not read or manage', async () => {
    const k = await request(h.app).post('/v2/api-keys').set(auth()).send({ name: 'Sender', permission: 'sending_access' });
    expect(k.status).toBe(201);
    expect(k.body.token).toMatch(/^ks_live_/);
    const send = await request(h.app).post('/v2/emails').set('Authorization', `Bearer ${k.body.token}`).send({ to: 'a@example.com', subject: 's', html: 'h' });
    expect(send.status).toBe(200);
    const read = await request(h.app).get('/v2/emails').set('Authorization', `Bearer ${k.body.token}`);
    expect(read.status).toBe(401);
    expect(read.body.name).toBe('restricted_api_key');
    expect((await request(h.app).get('/v2/api-keys').set('Authorization', `Bearer ${k.body.token}`)).status).toBe(401);

    const list = await request(h.app).get('/v2/api-keys').set(auth());
    expect(list.body.data[0]).not.toHaveProperty('token');
    expect((await request(h.app).delete(`/v2/api-keys/${k.body.id}`).set(auth())).status).toBe(200);
    expect((await request(h.app).post('/v2/emails').set('Authorization', `Bearer ${k.body.token}`).send({ to: 'a@example.com', subject: 's', html: 'h' })).status).toBe(403);
  });

  it('v2 keys do not work on v1', async () => {
    const k = await request(h.app).post('/v2/api-keys').set(auth()).send({ name: 'Full' });
    const r = await request(h.app).get('/v1/logs').set('X-API-KEY', k.body.token);
    expect(r.status).toBe(401);
    expect(r.body).toEqual({ error: 'Invalid API key' });
  });
});
