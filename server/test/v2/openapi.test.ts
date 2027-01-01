import { describe, it, expect } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createV2Router } from '../../src/v2';
import { createBimiApiRouter } from '../../src/v2/bimi';
import { specRoutes } from '../../src/v2/openapi';

type Layer = { route?: { path: string; methods: Record<string, boolean> }; handle: { stack?: Layer[] }; regexp: RegExp };

function mountOf(layer: Layer): string {
  const src = layer.regexp.source;
  if (src === '^\\/?(?=\\/|$)' || src === '^\\/?$') return '';
  return src.replace(/^\^/, '').replace(/\\\/\?\(\?=\\\/\|\$\)$/, '').replace(/\\\//g, '/');
}

function routes(stack: Layer[], prefix = ''): string[] {
  const out: string[] = [];
  for (const l of stack) {
    if (l.route) {
      for (const m of Object.keys(l.route.methods)) out.push(`${m.toUpperCase()} ${(prefix + l.route.path).replace(/\/$/, '') || '/'}`.replace(/:(\w+)/g, '{$1}'));
    } else if (l.handle?.stack) {
      out.push(...routes(l.handle.stack, prefix + mountOf(l)));
    }
  }
  return out;
}

describe('v2 OpenAPI spec', () => {
  it('lists every mounted v2 route', () => {
    const mounted = new Set(routes((createV2Router() as unknown as { stack: Layer[] }).stack));
    for (const r of routes((createBimiApiRouter() as unknown as { stack: Layer[] }).stack, '/bimi')) mounted.add(r);
    const inSpec = new Set(specRoutes());
    const missing = [...mounted].filter((r) => !inSpec.has(r));
    const extra = [...inSpec].filter((r) => !mounted.has(r));
    expect(missing).toEqual([]);
    expect(extra).toEqual([]);
    expect(mounted.size).toBeGreaterThan(100);
  });

  it('is served at /v2/openapi.json', async () => {
    const app = express();
    app.use('/v2', createV2Router());
    const r = await request(app).get('/v2/openapi.json');
    expect(r.body.openapi).toBe('3.1.0');
    expect(r.body.paths['/emails'].post.parameters.map((p: { name: string }) => p.name)).toContain('Idempotency-Key');
    const ids = Object.values(r.body.paths).flatMap((p) => Object.values(p as Record<string, { operationId: string }>).map((o) => o.operationId));
    expect(new Set(ids).size).toBe(ids.length);
  });
});
