import { describe, it, expect } from 'vitest';

/**
 * Live v1 contract check against a running deployment (staging or production).
 *
 *   KORSEND_BASE_URL=https://mail.example.com KORSEND_API_KEY=<test app key> npx vitest run test/live
 *
 * Read-only by default. Set KORSEND_TEST_RECIPIENT to also send one raw email to that address.
 * Skipped entirely when KORSEND_BASE_URL is not set.
 */
const BASE = process.env.KORSEND_BASE_URL?.replace(/\/$/, '');
const KEY = process.env.KORSEND_API_KEY;
const TO = process.env.KORSEND_TEST_RECIPIENT;

const call = (path: string, init: RequestInit = {}, key: string | undefined = KEY) =>
  fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(key ? { 'X-API-KEY': key } : {}), ...(init.headers ?? {}) },
  });

describe.skipIf(!BASE)('live v1 contract', () => {
  it('GET /health → status ok', async () => {
    const res = await call('/health', {}, undefined);
    expect(res.status).toBe(200);
    expect((await res.json()).status).toBe('ok');
  });

  it('POST /v1/send without key → 401 Missing X-API-KEY header', async () => {
    const res = await call('/v1/send', { method: 'POST', body: '{}' }, undefined);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Missing X-API-KEY header' });
  });

  it('POST /v1/send with bad key → 401 Invalid API key', async () => {
    const res = await call('/v1/send', { method: 'POST', body: '{}' }, 'not-a-real-key');
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Invalid API key' });
  });

  it.skipIf(!KEY)('POST /v1/send validation → 400 template_slug (string) is required', async () => {
    const res = await call('/v1/send', { method: 'POST', body: JSON.stringify({ recipient: 'x@example.com' }) });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'template_slug (string) is required' });
  });

  it.skipIf(!KEY)('GET /v1/templates → array', async () => {
    const res = await call('/v1/templates');
    expect(res.status).toBe(200);
    expect(Array.isArray(await res.json())).toBe(true);
  });

  it.skipIf(!KEY)('GET /v1/logs → { logs, total, page, limit, pages }', async () => {
    const res = await call('/v1/logs?limit=1');
    expect(res.status).toBe(200);
    expect(Object.keys(await res.json()).sort()).toEqual(['limit', 'logs', 'page', 'pages', 'total']);
  });

  it.skipIf(!KEY)('POST /v1/preview/raw → { html }', async () => {
    const res = await call('/v1/preview/raw', { method: 'POST', body: JSON.stringify({ html: '<p>{{x}}</p>', data: { x: 'ok' } }) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ html: '<p>ok</p>' });
  });

  it.skipIf(!KEY || !TO)('POST /v1/send/raw to the test recipient → { success: true, messageId }', async () => {
    const res = await call('/v1/send/raw', { method: 'POST', body: JSON.stringify({ subject: 'Kor Send v1 live check', html: '<p>v1 live check</p>', recipient: TO }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(typeof body.messageId).toBe('string');
  });
});
