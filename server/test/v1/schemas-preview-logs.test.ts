import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { startHarness, Harness, keysOf } from '../helpers/harness';

// Contract: /v1/payload-schemas, /v1/preview, /v1/logs.
let h: Harness;
beforeAll(async () => { h = await startHarness(); });
afterAll(async () => { await h.stop(); });

const k = () => h.key;

describe('payload schemas', () => {
  it('GET /v1/payload-schemas → array with template_count', async () => {
    const res = await request(h.app).get('/v1/payload-schemas').set('X-API-KEY', k());
    expect(res.status).toBe(200);
    expect(res.body[0]).toMatchObject({ name: 'Welcome payload', template_count: 0 });
  });

  it('GET /:id → schema with templates[]', async () => {
    const res = await request(h.app).get(`/v1/payload-schemas/${h.schema._id}`).set('X-API-KEY', k());
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('templates');
    expect(res.body.fields[0]).toMatchObject({ key: 'name', type: 'string', required: true });
  });

  it('GET unknown → 404 "Schema not found"', async () => {
    const res = await request(h.app).get('/v1/payload-schemas/nope').set('X-API-KEY', k());
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Schema not found' });
  });

  it('POST → 201; missing name → 400; duplicate → 409', async () => {
    const ok = await request(h.app).post('/v1/payload-schemas').set('X-API-KEY', k()).send({ name: 'Receipt payload', fields: [] });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ name: 'Receipt payload', active_version: 0 });
    const bad = await request(h.app).post('/v1/payload-schemas').set('X-API-KEY', k()).send({});
    expect(bad.status).toBe(400);
    expect(bad.body).toEqual({ error: 'name is required' });
    const dup = await request(h.app).post('/v1/payload-schemas').set('X-API-KEY', k()).send({ name: 'Receipt payload' });
    expect(dup.status).toBe(409);
    expect(dup.body).toEqual({ error: 'A schema with this name already exists' });
  });

  it('versions: commit → 201, list, get, activate', async () => {
    const id = h.schema._id;
    const c = await request(h.app).post(`/v1/payload-schemas/${id}/versions`).set('X-API-KEY', k()).send({ note: 'v1' });
    expect(c.status).toBe(201);
    expect(c.body).toMatchObject({ active_version: 1, version: { version: 1, note: 'v1' } });
    const list = await request(h.app).get(`/v1/payload-schemas/${id}/versions`).set('X-API-KEY', k());
    expect(list.body).toMatchObject({ active_version: 1 });
    const one = await request(h.app).get(`/v1/payload-schemas/${id}/versions/1`).set('X-API-KEY', k());
    expect(one.body).toMatchObject({ version: 1, is_active: true });
    const act = await request(h.app).put(`/v1/payload-schemas/${id}/activate/1`).set('X-API-KEY', k());
    expect(act.status).toBe(200);
  });

  it('PUT /:id updates; DELETE /:id → message', async () => {
    const created = await request(h.app).post('/v1/payload-schemas').set('X-API-KEY', k()).send({ name: 'Temp' });
    const put = await request(h.app).put(`/v1/payload-schemas/${created.body._id}`).set('X-API-KEY', k()).send({ description: 'd' });
    expect(put.body.description).toBe('d');
    const del = await request(h.app).delete(`/v1/payload-schemas/${created.body._id}`).set('X-API-KEY', k());
    expect(del.status).toBe(200);
    expect(del.body).toEqual({ message: 'Schema deleted and unlinked from templates' });
  });
});

describe('preview', () => {
  it('POST /v1/preview → { subject, html } rendered and inlined', async () => {
    const res = await request(h.app).post('/v1/preview').set('X-API-KEY', k()).send({ template_slug: 'welcome', data: { name: 'Ada' } });
    expect(res.status).toBe(200);
    expect(keysOf(res.body)).toEqual(['html', 'subject']);
    expect(res.body.subject).toBe('Welcome Ada');
    expect(res.body.html).toContain('Hello Ada from Acme');
  });

  it('POST /v1/preview honours version', async () => {
    const res = await request(h.app).post('/v1/preview').set('X-API-KEY', k()).send({ template_slug: 'receipt', data: { amount: '1' }, version: 1 });
    expect(res.body.subject).toBe('Receipt v1');
  });

  it('POST /v1/preview without slug → 400; unknown → 400', async () => {
    const a = await request(h.app).post('/v1/preview').set('X-API-KEY', k()).send({});
    expect(a.status).toBe(400);
    expect(a.body).toEqual({ error: 'template_slug is required' });
    const b = await request(h.app).post('/v1/preview').set('X-API-KEY', k()).send({ template_slug: 'zzz' });
    expect(b.status).toBe(400);
    expect(b.body).toEqual({ error: 'Template "zzz" not found' });
  });

  it('POST /v1/preview/raw → { html }', async () => {
    const res = await request(h.app).post('/v1/preview/raw').set('X-API-KEY', k()).send({ html: '<p>{{appName}} {{x}}</p>', data: { x: 'y' } });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ html: '<p>Acme y</p>' });
  });

  it('POST /v1/preview/raw without html → 400', async () => {
    const res = await request(h.app).post('/v1/preview/raw').set('X-API-KEY', k()).send({});
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'html is required' });
  });
});

describe('logs', () => {
  beforeAll(async () => {
    await request(h.app).post('/v1/send').set('X-API-KEY', k()).send({ template_slug: 'welcome', recipient: 'l1@example.com', data: { name: 'L' } });
    await request(h.app).post('/v1/send/raw').set('X-API-KEY', k()).send({ subject: 's', html: '<p>h</p>', recipient: 'l2@example.com' });
    await request(h.app).post('/v1/send').set('X-API-KEY', h.otherKey).send({ template_slug: 'other-only', recipient: 'other@example.com' });
  });

  it('GET /v1/logs → { logs, total, page, limit, pages }, only this app', async () => {
    const res = await request(h.app).get('/v1/logs').set('X-API-KEY', k());
    expect(res.status).toBe(200);
    expect(keysOf(res.body)).toEqual(['limit', 'logs', 'page', 'pages', 'total']);
    expect(res.body).toMatchObject({ total: 2, page: 1, limit: 20, pages: 1 });
    expect(res.body.logs.map((l: { recipient: string }) => l.recipient)).not.toContain('other@example.com');
    for (const key of ['_id', 'app_id', 'template_slug', 'recipient', 'status', 'sent_at']) {
      expect(res.body.logs[0]).toHaveProperty(key);
    }
  });

  it('GET /v1/logs filters by template_slug and status, pages with limit', async () => {
    const a = await request(h.app).get('/v1/logs?template_slug=_raw').set('X-API-KEY', k());
    expect(a.body.total).toBe(1);
    const b = await request(h.app).get('/v1/logs?status=failed').set('X-API-KEY', k());
    expect(b.body.total).toBe(0);
    const c = await request(h.app).get('/v1/logs?limit=1&page=2').set('X-API-KEY', k());
    expect(c.body).toMatchObject({ page: 2, limit: 1, pages: 2 });
    expect(c.body.logs).toHaveLength(1);
  });

  it('GET /v1/logs/stats → dashboard numbers', async () => {
    const res = await request(h.app).get('/v1/logs/stats').set('X-API-KEY', k());
    expect(res.status).toBe(200);
    expect(keysOf(res.body)).toEqual(['chart', 'emails_30d', 'emails_7d', 'recent_logs', 'success_rate', 'total_templates']);
    expect(res.body.emails_30d).toBe(2);
    expect(res.body.success_rate).toBe(100);
  });

  it('DELETE /v1/logs/:id → { message }; unknown → 404', async () => {
    const list = await request(h.app).get('/v1/logs').set('X-API-KEY', k());
    const id = list.body.logs[0]._id;
    const del = await request(h.app).delete(`/v1/logs/${id}`).set('X-API-KEY', k());
    expect(del.body).toEqual({ message: 'Log deleted' });
    const again = await request(h.app).delete(`/v1/logs/${id}`).set('X-API-KEY', k());
    expect(again.status).toBe(404);
    expect(again.body).toEqual({ error: 'Log not found' });
  });

  it("an app cannot delete another app's log", async () => {
    const list = await request(h.app).get('/v1/logs').set('X-API-KEY', h.otherKey);
    const id = list.body.logs[0]._id;
    const del = await request(h.app).delete(`/v1/logs/${id}`).set('X-API-KEY', k());
    expect(del.status).toBe(404);
  });
});
