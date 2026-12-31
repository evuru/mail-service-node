import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startHarness, Harness, keysOf } from '../helpers/harness';
import { rawHeader } from '../helpers/smtpSink';
import { EmailLog } from '../../src/models/EmailLog';
import { Unsubscribe } from '../../src/models/Unsubscribe';

// Contract: POST /v1/send and POST /v1/send/raw.
let h: Harness;
beforeAll(async () => { h = await startHarness(); });
afterAll(async () => { await h.stop(); });
beforeEach(() => h.smtp.clear());

const send = (body: object, key = h.key) =>
  request(h.app).post('/v1/send').set('X-API-KEY', key).send(body);
const sendRaw = (body: object, key = h.key) =>
  request(h.app).post('/v1/send/raw').set('X-API-KEY', key).send(body);

describe('POST /v1/send', () => {
  it('sends a template → 200 { success: true, messageId }', async () => {
    const res = await send({ template_slug: 'welcome', recipient: 'ada@example.com', data: { name: 'Ada' } });
    expect(res.status).toBe(200);
    expect(keysOf(res.body)).toEqual(['messageId', 'success']);
    expect(res.body.success).toBe(true);
    expect(typeof res.body.messageId).toBe('string');

    expect(h.smtp.messages).toHaveLength(1);
    const mail = h.smtp.messages[0].parsed;
    expect(h.smtp.messages[0].envelopeTo).toEqual(['ada@example.com']);
    expect(mail.subject).toBe('Welcome Ada');
    expect(mail.from?.value[0]).toMatchObject({ address: 'hello@acme.test', name: 'Acme Welcome' });
    // juice inlines <style> and appName is injected
    expect(mail.html).toContain('Hello Ada from Acme');
    expect(mail.html).toMatch(/<p style="color: ?red;?">/);
    expect(mail.text).toContain('Hello Ada from Acme');
    // Deliverability headers
    expect(mail.headers.get('x-mailer')).toBe('Mail Service');
    expect(mail.headers.get('precedence')).toBe('bulk');
    expect(rawHeader(mail, 'list-unsubscribe')).toMatch(/^<http:\/\/korsend\.test\/v1\/unsubscribe\?token=[0-9a-f]{64}&email=ada%40example\.com&app=[0-9a-f-]{36}>$/);
    expect(rawHeader(mail, 'list-unsubscribe-post')).toBe('List-Unsubscribe=One-Click');
  });

  it('writes a success log row with template slug and version', async () => {
    await send({ template_slug: 'receipt', recipient: 'log@example.com', data: { amount: '5' } });
    const log = await EmailLog.findOne({ recipient: 'log@example.com' }).lean();
    expect(log).toMatchObject({ status: 'success', template_slug: 'receipt', template_version: 2, app_id: h.mainApp._id });
  });

  it('uses the active version when no version is given', async () => {
    await send({ template_slug: 'receipt', recipient: 'a@example.com', data: { amount: '9' } });
    expect(h.smtp.messages[0].parsed.subject).toBe('Receipt v2 9');
    expect(h.smtp.messages[0].parsed.html).toContain('v2 9');
  });

  it('pins an older version with "version"', async () => {
    await send({ template_slug: 'receipt', recipient: 'a@example.com', data: { amount: '9' }, version: 1 });
    expect(h.smtp.messages[0].parsed.subject).toBe('Receipt v1');
  });

  it('wraps a template in its layout', async () => {
    await send({ template_slug: 'with-layout', recipient: 'a@example.com', data: { name: 'Bo' } });
    const html = String(h.smtp.messages[0].parsed.html);
    expect(html).toContain('<header>Acme</header>');
    expect(html).toContain('inner Bo');
    expect(html).toContain(`<footer>${new Date().getFullYear()}</footer>`);
  });

  it('sends from a verified alias', async () => {
    await send({ template_slug: 'welcome', recipient: 'a@example.com', data: { name: 'A' }, alias: 'billing' });
    expect(h.smtp.messages[0].parsed.from?.value[0]).toMatchObject({ address: 'billing@acme.test', name: 'Acme Billing' });
    const log = await EmailLog.findOne({ alias_name: 'billing' }).lean();
    expect(log?.status).toBe('success');
  });

  it('alias lookup is case-insensitive', async () => {
    const res = await send({ template_slug: 'welcome', recipient: 'a@example.com', alias: 'BILLING' });
    expect(res.status).toBe(200);
  });

  it('per-send from_email and from_name override the app default', async () => {
    await send({ template_slug: 'welcome', recipient: 'a@example.com', from_email: 'ops@acme.test', from_name: 'Ops' });
    expect(h.smtp.messages[0].parsed.from?.value[0]).toMatchObject({ address: 'ops@acme.test', name: 'Ops' });
  });

  it('unverified alias → 400 { success: false, error }', async () => {
    const res = await send({ template_slug: 'welcome', recipient: 'a@example.com', alias: 'pending' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ success: false, error: 'Alias "pending" has not been verified yet' });
  });

  it('unknown alias → 400', async () => {
    const res = await send({ template_slug: 'welcome', recipient: 'a@example.com', alias: 'nope' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ success: false, error: 'Alias "nope" does not exist on this app' });
  });

  it('unknown template → 400 { success: false, error: Template "x" not found }', async () => {
    const res = await send({ template_slug: 'missing', recipient: 'a@example.com' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ success: false, error: 'Template "missing" not found' });
  });

  it("another app's template is not reachable", async () => {
    const res = await send({ template_slug: 'other-only', recipient: 'a@example.com' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Template "other-only" not found');
  });

  it.each([
    [{ recipient: 'a@example.com' }, 'template_slug (string) is required'],
    [{ template_slug: 5, recipient: 'a@example.com' }, 'template_slug (string) is required'],
    [{ template_slug: 'welcome' }, 'recipient (string) is required'],
    [{ template_slug: 'welcome', recipient: 'a@example.com', data: [] }, 'data must be a plain object'],
    [{ template_slug: 'welcome', recipient: 'a@example.com', data: 'x' }, 'data must be a plain object'],
    [{ template_slug: 'welcome', recipient: 'a@example.com', version: 0 }, 'version must be a positive integer'],
    [{ template_slug: 'welcome', recipient: 'a@example.com', version: 1.5 }, 'version must be a positive integer'],
  ])('validation %j → 400 { error }', async (body, error) => {
    const res = await send(body);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error });
  });

  it('unsubscribed recipient → 500 { success: false, error: "Recipient has unsubscribed" } and a log row', async () => {
    await Unsubscribe.create({ app_id: h.mainApp._id, email: 'gone@example.com' });
    const res = await send({ template_slug: 'welcome', recipient: 'Gone@Example.com' });
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ success: false, error: 'Recipient has unsubscribed' });
    expect(h.smtp.messages).toHaveLength(0);
    const log = await EmailLog.findOne({ recipient: 'Gone@Example.com' }).lean();
    expect(log?.status).toBe('unsubscribed');
  });

  it('global templates (app_id null) are reachable by every app', async () => {
    const res = await send({ template_slug: 'global-hello', recipient: 'a@example.com', data: { name: 'G' } }, h.otherKey);
    expect(res.status).toBe(200);
    expect(h.smtp.messages[0].parsed.subject).toBe('Hello G');
  });

  it('SMTP failure → 500 { success: false, error } after retries, failed log row', async () => {
    const res = await send({ template_slug: 'global-hello', recipient: 'fail-tpl@example.com' }, h.brokenKey);
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(typeof res.body.error).toBe('string');
    const log = await EmailLog.findOne({ recipient: 'fail-tpl@example.com' }).lean();
    expect(log?.status).toBe('failed');
  });
});

describe('POST /v1/send/raw', () => {
  it('sends subject + html → 200 { success: true, messageId }', async () => {
    const res = await sendRaw({ subject: 'Hi', html: '<p>Raw body</p>', recipient: 'raw@example.com' });
    expect(res.status).toBe(200);
    expect(keysOf(res.body)).toEqual(['messageId', 'success']);
    const mail = h.smtp.messages[0].parsed;
    expect(mail.subject).toBe('Hi');
    expect(mail.html).toContain('Raw body');
    expect(mail.from?.value[0]).toMatchObject({ address: 'hello@acme.test', name: 'Acme Team' });
    const log = await EmailLog.findOne({ recipient: 'raw@example.com' }).lean();
    expect(log).toMatchObject({ status: 'success', template_slug: '_raw' });
  });

  it('raw html is not run through Handlebars', async () => {
    await sendRaw({ subject: 'Hi', html: '<p>{{name}}</p>', recipient: 'raw@example.com' });
    expect(h.smtp.messages[0].parsed.html).toContain('{{name}}');
  });

  it('raw send supports alias', async () => {
    await sendRaw({ subject: 'Hi', html: '<p>x</p>', recipient: 'raw@example.com', alias: 'billing' });
    expect(h.smtp.messages[0].parsed.from?.value[0].address).toBe('billing@acme.test');
  });

  it.each([
    [{ html: '<p>x</p>', recipient: 'a@example.com' }, 'subject (string) is required'],
    [{ subject: 'x', recipient: 'a@example.com' }, 'html (string) is required'],
    [{ subject: 'x', html: '<p>x</p>' }, 'recipient (string) is required'],
  ])('validation %j → 400 { error }', async (body, error) => {
    const res = await sendRaw(body);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error });
  });

  it('SMTP failure → 500 { success: false, error } and a failed log row', async () => {
    const res = await sendRaw({ subject: 'x', html: '<p>x</p>', recipient: 'fail@example.com' }, h.brokenKey);
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(typeof res.body.error).toBe('string');
    const log = await EmailLog.findOne({ recipient: 'fail@example.com' }).lean();
    expect(log?.status).toBe('failed');
  });
});
