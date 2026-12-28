import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { startHarness, Harness } from '../helpers/harness';

// Contract: public routes and API-key errors that every v1 caller depends on.
let h: Harness;
beforeAll(async () => { h = await startHarness(); });
afterAll(async () => { await h.stop(); });

const keyRoutes: Array<[method: 'get' | 'post' | 'put' | 'delete', path: string]> = [
  ['post', '/v1/send'],
  ['post', '/v1/send/raw'],
  ['get', '/v1/templates'],
  ['get', '/v1/templates/welcome'],
  ['post', '/v1/templates'],
  ['put', '/v1/templates/welcome'],
  ['delete', '/v1/templates/welcome'],
  ['get', '/v1/templates/receipt/versions'],
  ['get', '/v1/logs'],
  ['get', '/v1/logs/stats'],
  ['post', '/v1/preview'],
  ['post', '/v1/preview/raw'],
  ['get', '/v1/payload-schemas'],
  ['post', '/v1/payload-schemas'],
];

describe('v1 API key auth', () => {
  it.each(keyRoutes)('%s %s without a key → 401 "Missing X-API-KEY header"', async (method, path) => {
    const res = await request(h.app)[method](path).send({});
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Missing X-API-KEY header' });
  });

  it.each(keyRoutes)('%s %s with a wrong key → 401 "Invalid API key"', async (method, path) => {
    const res = await request(h.app)[method](path).set('X-API-KEY', 'not-a-real-key').send({});
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Invalid API key' });
  });

  it('header name is case-insensitive (x-api-key)', async () => {
    const res = await request(h.app).get('/v1/templates').set('x-api-key', h.key);
    expect(res.status).toBe(200);
  });
});

describe('v1 public routes', () => {
  it('GET /health → { status: "ok", ... }', async () => {
    const res = await request(h.app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body).toHaveProperty('timestamp');
  });

  it('GET /v1/openapi.json → OpenAPI document, server URL ends in /v1, send routes listed', async () => {
    const res = await request(h.app).get('/v1/openapi.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toMatch(/^3\./);
    expect(res.body.servers[0].url).toMatch(/\/v1$/);
    expect(Object.keys(res.body.paths)).toEqual(expect.arrayContaining(['/send', '/send/raw', '/templates', '/logs']));
  });

  it('GET /api-docs → HTML page', async () => {
    const res = await request(h.app).get('/api-docs');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
  });

  it('GET /v1/smtp-providers → array of presets', async () => {
    const res = await request(h.app).get('/v1/smtp-providers');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('GET /v1/plans → array', async () => {
    const res = await request(h.app).get('/v1/plans');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('send responses carry draft-7 rate limit headers', async () => {
    const res = await request(h.app).get('/v1/templates').set('X-API-KEY', h.key);
    expect(res.headers).toHaveProperty('ratelimit');
    expect(res.headers).toHaveProperty('ratelimit-policy');
  });
});
