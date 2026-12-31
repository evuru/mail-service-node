import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { startHarness, Harness } from '../helpers/harness';

// Contract: /v1/templates CRUD and version routes.
let h: Harness;
beforeAll(async () => { h = await startHarness(); });
afterAll(async () => { await h.stop(); });

const api = () => ({
  get: (p: string) => request(h.app).get(p).set('X-API-KEY', h.key),
  post: (p: string, b: object = {}) => request(h.app).post(p).set('X-API-KEY', h.key).send(b),
  put: (p: string, b: object = {}) => request(h.app).put(p).set('X-API-KEY', h.key).send(b),
  del: (p: string) => request(h.app).delete(p).set('X-API-KEY', h.key),
});

describe('templates CRUD', () => {
  it('GET /v1/templates → array of the app\'s templates plus global ones', async () => {
    const res = await api().get('/v1/templates');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    const slugs = res.body.map((t: { slug: string }) => t.slug);
    expect(slugs).toEqual(expect.arrayContaining(['welcome', 'receipt', 'global-hello']));
    expect(slugs).not.toContain('other-only');
    const t = res.body.find((x: { slug: string }) => x.slug === 'welcome');
    for (const k of ['_id', 'slug', 'name', 'subject', 'body_html', 'sender_name', 'use_layout', 'is_layout', 'app_id', 'active_version', 'created_at', 'updated_at']) {
      expect(t).toHaveProperty(k);
    }
  });

  it('GET /v1/templates/:slug → template with payload_schema', async () => {
    const res = await api().get('/v1/templates/welcome');
    expect(res.status).toBe(200);
    expect(res.body.slug).toBe('welcome');
    expect(res.body).toHaveProperty('payload_schema', null);
  });

  it('GET /v1/templates/:slug unknown → 404 { error: "Template not found" }', async () => {
    const res = await api().get('/v1/templates/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Template not found' });
  });

  it('POST /v1/templates → 201 with the template, active_version 0', async () => {
    const res = await api().post('/v1/templates', { slug: 'new-one', name: 'New', subject: 'S', body_html: '<p>b</p>' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ slug: 'new-one', active_version: 0, app_id: h.mainApp._id, is_global: false });
  });

  it('POST duplicate slug → 409', async () => {
    const res = await api().post('/v1/templates', { slug: 'new-one', name: 'New', subject: 'S', body_html: '<p>b</p>' });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'A template with this slug already exists in this app' });
  });

  it('POST missing fields → 400', async () => {
    const res = await api().post('/v1/templates', { slug: 'x' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'slug, name, subject, and body_html are required' });
  });

  it('PUT /v1/templates/:slug updates the draft', async () => {
    const res = await api().put('/v1/templates/new-one', { name: 'Renamed', body_html: '<p>changed</p>' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: 'Renamed', body_html: '<p>changed</p>' });
    expect(res.body).toHaveProperty('payload_schema');
  });

  it('PUT on a global template → 404 "Template not found or not editable"', async () => {
    const res = await api().put('/v1/templates/global-hello', { name: 'x' });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Template not found or not editable' });
  });

  it('DELETE /v1/templates/:slug → { message: "Template deleted" }', async () => {
    const res = await api().del('/v1/templates/new-one');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: 'Template deleted' });
  });

  it('DELETE unknown → 404', async () => {
    const res = await api().del('/v1/templates/new-one');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Template not found or not deletable' });
  });
});

describe('template versions', () => {
  it('GET /:slug/versions → { active_version, versions[] } newest first, no html', async () => {
    const res = await api().get('/v1/templates/receipt/versions');
    expect(res.status).toBe(200);
    expect(res.body.active_version).toBe(2);
    expect(res.body.versions.map((v: { version: number }) => v.version)).toEqual([2, 1]);
    expect(res.body.versions[0]).not.toHaveProperty('html');
  });

  it('GET /:slug/versions/:v → full version with is_active', async () => {
    const res = await api().get('/v1/templates/receipt/versions/1');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ version: 1, subject: 'Receipt v1', is_active: false });
    expect(res.body).toHaveProperty('html');
  });

  it('GET bad version number → 400 "Invalid version number"', async () => {
    const res = await api().get('/v1/templates/receipt/versions/abc');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid version number' });
  });

  it('GET missing version → 404 "Version not found"', async () => {
    const res = await api().get('/v1/templates/receipt/versions/99');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Version not found' });
  });

  it('POST /:slug/versions commits the draft → 201 { version, active_version }', async () => {
    const res = await api().post('/v1/templates/receipt/versions', { note: 'third' });
    expect(res.status).toBe(201);
    expect(res.body.version).toMatchObject({ version: 3, note: 'third', html: '<p>draft</p>' });
    expect(res.body.active_version).toBe(2);
  });

  it('first commit on a new template auto-activates it', async () => {
    await api().post('/v1/templates', { slug: 'fresh', name: 'Fresh', subject: 'S', body_html: '<p>f</p>' });
    const res = await api().post('/v1/templates/fresh/versions');
    expect(res.body.active_version).toBe(1);
  });

  it('PUT /:slug/versions/:v edits in place', async () => {
    const res = await api().put('/v1/templates/receipt/versions/3', { subject: 'Receipt v3' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ version: 3, subject: 'Receipt v3' });
  });

  it('PUT /:slug/activate/:v → { message, active_version }', async () => {
    const res = await api().put('/v1/templates/receipt/activate/3');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: 'Version 3 is now active', active_version: 3 });
  });

  it('DELETE the active version → 409', async () => {
    const res = await api().del('/v1/templates/receipt/versions/3');
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'Cannot delete the active version. Activate another version first.' });
  });

  it('POST /:slug/restore/:v → 201 { message, version }', async () => {
    const res = await api().post('/v1/templates/receipt/restore/1');
    expect(res.status).toBe(201);
    expect(res.body.message).toBe('Restored v1 as v4');
    expect(res.body.version).toMatchObject({ version: 4, note: 'Restored from v1', subject: 'Receipt v1' });
  });

  it('DELETE a non-active version → { message }', async () => {
    const res = await api().del('/v1/templates/receipt/versions/1');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: 'Version 1 deleted' });
  });
});
