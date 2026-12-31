import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { startHarness, Harness } from '../helpers/harness';
import { generateUnsubscribeToken } from '../../src/services/emailService';
import { Unsubscribe } from '../../src/models/Unsubscribe';
import { EmailApp } from '../../src/models/EmailApp';
import { rawHeader } from '../helpers/smtpSink';

// Contract: links that live inside emails already sent. These URLs must keep working forever.
let h: Harness;
beforeAll(async () => { h = await startHarness(); });
afterAll(async () => { await h.stop(); });

describe('GET/POST /v1/unsubscribe', () => {
  const url = (email: string, token?: string) =>
    `/v1/unsubscribe?token=${token ?? generateUnsubscribeToken(h.mainApp._id, email)}&email=${encodeURIComponent(email)}&app=${h.mainApp._id}`;

  it('GET with a valid link → 200 HTML and the address is suppressed', async () => {
    const res = await request(h.app).get(url('u1@example.com'));
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('Unsubscribed');
    expect(await Unsubscribe.countDocuments({ app_id: h.mainApp._id, email: 'u1@example.com' })).toBe(1);
  });

  it('GET twice is idempotent', async () => {
    const res = await request(h.app).get(url('u1@example.com'));
    expect(res.status).toBe(200);
    expect(await Unsubscribe.countDocuments({ email: 'u1@example.com' })).toBe(1);
  });

  it('GET with missing params → 400 HTML', async () => {
    const res = await request(h.app).get('/v1/unsubscribe');
    expect(res.status).toBe(400);
  });

  it('GET with a tampered token → 403 HTML', async () => {
    const res = await request(h.app).get(url('u2@example.com', 'deadbeef'));
    expect(res.status).toBe(403);
  });

  it('POST one-click → 200 { message: "Unsubscribed" }', async () => {
    const res = await request(h.app).post(url('u3@example.com'));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: 'Unsubscribed' });
  });

  it('POST with a bad token → 403 { error }', async () => {
    const res = await request(h.app).post(url('u3@example.com', 'bad'));
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'Invalid unsubscribe token' });
  });

  it('the link in a sent email matches this route', async () => {
    h.smtp.clear();
    await request(h.app).post('/v1/send/raw').set('X-API-KEY', h.key).send({ subject: 's', html: '<p>h</p>', recipient: 'link@example.com' });
    const header = rawHeader(h.smtp.messages[0].parsed, 'list-unsubscribe')!;
    const link = header.replace(/^<|>$/g, '').replace('http://korsend.test', '');
    const res = await request(h.app).post(link);
    expect(res.status).toBe(200);
  });
});

describe('GET /v1/verify-alias', () => {
  it('missing token → 400 text', async () => {
    const res = await request(h.app).get('/v1/verify-alias');
    expect(res.status).toBe(400);
    expect(res.text).toBe('Missing token');
  });

  it('unknown token → 400', async () => {
    const res = await request(h.app).get('/v1/verify-alias?token=nope');
    expect(res.status).toBe(400);
    expect(res.text).toBe('Invalid or expired verification link');
  });

  it('expired token → 400 with the expiry message', async () => {
    const res = await request(h.app).get('/v1/verify-alias?token=tok-expired-123');
    expect(res.status).toBe(400);
    expect(res.text).toMatch(/expired/);
  });

  it('valid token, no CLIENT_URL → 200 { ok: true, alias } and the alias is verified', async () => {
    const res = await request(h.app).get('/v1/verify-alias?token=tok-pending-123');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, alias: 'pending' });
    const app = await EmailApp.findById(h.mainApp._id).lean();
    expect(app?.aliases.find((a) => a.name === 'pending')?.verified).toBe(true);
  });
});
