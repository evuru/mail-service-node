// Checks the hand-written Node client against spec/kor-send.sdk.json, the list the
// other language SDKs are generated from: every method exists and calls the same route.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KorSend, KorSendDevice, KorSendV1 } from '../src/index.ts';
import { fakeFetch } from './helpers.ts';

const spec = JSON.parse(readFileSync(new URL('../../spec/kor-send.sdk.json', import.meta.url), 'utf8'));
const opts = (f: typeof fetch) => ({ fetch: f, baseUrl: 'https://api.test', maxRetries: 0 });

for (const [clientName, make] of [
  ['v2', (f: typeof fetch) => new KorSend('k', opts(f))],
  ['device', (f: typeof fetch) => new KorSendDevice('d', opts(f))],
  ['v1', (f: typeof fetch) => new KorSendV1('k', opts(f))],
] as const) {
  const c = spec.clients[clientName];
  for (const r of c.resources) {
    for (const m of r.methods) {
      test(`${clientName} ${r.name || '(client)'}.${m.name} → ${m.http} ${c.prefix}${m.path}`, async () => {
        const { fetch, calls } = fakeFetch({ body: { object: 'list', data: [], has_more: false } });
        const client = make(fetch) as unknown as Record<string, Record<string, (...a: unknown[]) => unknown>>;
        const target = r.name ? client[r.name] : (client as unknown as Record<string, (...a: unknown[]) => unknown>);
        const fn = (target as Record<string, (...a: unknown[]) => unknown>)[m.name];
        assert.equal(typeof fn, 'function', `missing method ${r.name}.${m.name}`);
        const params = [...(m.path as string).matchAll(/\{(\w+)\}/g)].map((x) => (x[1] === 'version' ? 3 : `p-${x[1]}`));
        const args: unknown[] = r.name === 'bimi' && m.name === 'check' ? ['p-domain'] : [...params];
        if (m.body && !(r.name === 'bimi' && m.name === 'check')) args.push(m.body === 'list' ? [] : {});
        const out = fn.apply(target, args);
        if (m.paginate) { for await (const _ of out as AsyncIterable<unknown>) { /* */ } } else await out;
        const want = `${c.prefix}${(m.path as string).replace(/\{(\w+)\}/g, (_: string, p: string) => (p === 'version' ? '3' : `p-${p}`))}`;
        assert.equal(calls[0].method, m.http);
        assert.equal(calls[0].url.pathname, want);
      });
    }
  }
}
