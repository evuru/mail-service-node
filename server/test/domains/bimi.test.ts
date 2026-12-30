import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import request from 'supertest';
import { checkDmarc, toSvgTinyPs, buildBimiRecord, checkBimiRecord, parseTags, TxtResolver, MAX_BIMI_SVG_BYTES } from '../../src/domains/bimi';
import { createBimiApiRouter, createBimiPublicRouter } from '../../src/v2/bimi';
import { startHarness, Harness } from '../helpers/harness';

// Fake DNS: host → TXT records
function fakeDns(records: Record<string, string[]>): TxtResolver {
  return async (host) => {
    if (!(host in records)) { const e = new Error('nf') as Error & { code: string }; e.code = 'ENOTFOUND'; throw e; }
    return records[host].map((r) => [r.slice(0, 20), r.slice(20)]); // split like real long TXT records
  };
}

const LOGO = `<?xml version="1.0"?><!-- made in a tool --><svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" x="0" y="0" onload="alert(1)">
<script>alert(1)</script><a href="https://evil.test"><circle cx="50" cy="50" r="40" fill="#5f7aed"/></a>
<animate attributeName="r" values="1;2"/><use href="#c"/></svg>`;

describe('checkDmarc', () => {
  it('passes p=quarantine and p=reject with pct 100', async () => {
    const r = await checkDmarc('acme.com', fakeDns({ '_dmarc.acme.com': ['v=DMARC1; p=quarantine; rua=mailto:d@acme.com'] }));
    expect(r).toMatchObject({ ready: true, policy: 'quarantine', pct: 100, problems: [] });
    const r2 = await checkDmarc('acme.com', fakeDns({ '_dmarc.acme.com': ['v=DMARC1; p=reject; pct=100'] }));
    expect(r2.ready).toBe(true);
  });

  it('explains p=none, pct below 100, sp=none, and keeps rua in the suggestion', async () => {
    const r = await checkDmarc('acme.com', fakeDns({ '_dmarc.acme.com': ['v=DMARC1; p=none; pct=50; sp=none; rua=mailto:d@acme.com'] }));
    expect(r.ready).toBe(false);
    expect(r.problems).toHaveLength(3);
    expect(r.suggested).toBe('v=DMARC1; p=quarantine; pct=100; rua=mailto:d@acme.com');
  });

  it('reports a missing record and duplicate records', async () => {
    expect((await checkDmarc('acme.com', fakeDns({}))).problems[0]).toMatch(/No DMARC record/);
    const dup = await checkDmarc('acme.com', fakeDns({ '_dmarc.acme.com': ['v=DMARC1; p=reject', 'v=DMARC1; p=reject'] }));
    expect(dup.ready).toBe(false);
  });

  it('rejects something that is not a domain', async () => {
    await expect(checkDmarc('not a domain', fakeDns({}))).rejects.toThrow(/domain name/);
  });
});

describe('toSvgTinyPs', () => {
  it('converts an SVG to the Tiny PS profile and cleans what the profile forbids', () => {
    const r = toSvgTinyPs(LOGO, 'Acme');
    expect(r.ok).toBe(true);
    const svg = r.svg!;
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" version="1\.2" baseProfile="tiny-ps" viewBox="0 0 100 100">/);
    expect(svg).toContain('<title>Acme</title>');
    for (const banned of ['<script', 'onload', '<a ', 'evil.test', '<animate', 'x="0"', '<?xml', '<!--', 'width=']) expect(svg).not.toContain(banned);
    expect(svg).toContain('<circle');
    expect(svg).toContain('href="#c"'); // internal references stay
    expect(r.changes).toEqual(expect.arrayContaining(['Removed scripts.', 'Removed links.', 'Removed animation.', 'Added a title with the brand name.']));
  });

  it('keeps an existing title and moves it to the top', () => {
    const r = toSvgTinyPs('<svg viewBox="0 0 10 10"><rect width="10" height="10"/><title>Mine</title></svg>', 'Acme');
    expect(r.svg).toMatch(/tiny-ps" viewBox="0 0 10 10"><title>Mine<\/title><rect/);
  });

  it('escapes the brand name', () => {
    expect(toSvgTinyPs('<svg viewBox="0 0 1 1"></svg>', 'A&B <Co>').svg).toContain('<title>A&amp;B &lt;Co&gt;</title>');
  });

  it('refuses raster files, embedded bitmaps, non-square logos, outside url() and oversize files', () => {
    expect(toSvgTinyPs(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0]), 'A').errors[0]).toMatch(/PNG image/);
    expect(toSvgTinyPs('<svg viewBox="0 0 1 1"><image href="data:image/png;base64,AA"/></svg>', 'A').ok).toBe(false);
    expect(toSvgTinyPs('<svg viewBox="0 0 200 100"></svg>', 'A').errors[0]).toMatch(/square/);
    expect(toSvgTinyPs('<svg viewBox="0 0 1 1"><rect style="fill:url(https://x.test/a.svg#p)"/></svg>', 'A').ok).toBe(false);
    const big = `<svg viewBox="0 0 1 1"><path d="${'M0 0L1 1'.repeat(MAX_BIMI_SVG_BYTES / 8)}"/></svg>`;
    expect(toSvgTinyPs(big, 'A').errors.join()).toMatch(/32 KB/);
    expect(toSvgTinyPs('hello', 'A').errors[0]).toMatch(/not an SVG/);
    expect(toSvgTinyPs('<svg><rect/></svg>', 'A').errors[0]).toMatch(/no viewBox/);
  });
});

describe('BIMI record', () => {
  const logoUrl = 'https://send.kornekt.com/bimi/abc/logo.svg';

  it('builds the exact TXT record, with or without a certificate', () => {
    expect(buildBimiRecord({ domain: 'Acme.com', logoUrl })).toEqual({
      host: 'default._bimi.acme.com', type: 'TXT', value: `v=BIMI1; l=${logoUrl}; a=;`,
    });
    expect(buildBimiRecord({ domain: 'acme.com', logoUrl, certificateUrl: 'https://send.kornekt.com/bimi/abc/certificate.pem' }).value)
      .toBe(`v=BIMI1; l=${logoUrl}; a=https://send.kornekt.com/bimi/abc/certificate.pem;`);
  });

  it('refuses http, non-svg logos and bad selectors', () => {
    expect(() => buildBimiRecord({ domain: 'acme.com', logoUrl: 'http://x.test/a.svg' })).toThrow(/https/);
    expect(() => buildBimiRecord({ domain: 'acme.com', logoUrl: 'https://x.test/a.png' })).toThrow(/\.svg/);
    expect(() => buildBimiRecord({ domain: 'acme.com', logoUrl, selector: 'a b' })).toThrow(/selector/);
  });

  it('checks the published record', async () => {
    const rec = buildBimiRecord({ domain: 'acme.com', logoUrl });
    expect((await checkBimiRecord(rec, fakeDns({ 'default._bimi.acme.com': [rec.value] }))).matches).toBe(true);
    const wrong = await checkBimiRecord(rec, fakeDns({ 'default._bimi.acme.com': ['v=BIMI1; l=https://other.test/x.svg; a=;'] }));
    expect(wrong.matches).toBe(false);
    expect(wrong.problems[0]).toMatch(/l= address/);
    expect((await checkBimiRecord(rec, fakeDns({}))).problems[0]).toMatch(/No BIMI record/);
  });

  it('parses tag lists', () => {
    expect(parseTags('v=BIMI1; l=https://a/b.svg;a=')).toEqual({ v: 'BIMI1', l: 'https://a/b.svg', a: '' });
  });
});

describe('v2 BIMI routes', () => {
  let h: Harness;
  let app: express.Express;
  const dnsRecords: Record<string, string[]> = { '_dmarc.acme.com': ['v=DMARC1; p=reject'] };

  beforeAll(async () => {
    h = await startHarness();
    process.env.PUBLIC_API_URL = 'https://send.kornekt.com';
    app = express();
    app.use(express.json());
    app.use('/v2/bimi', createBimiApiRouter(fakeDns(dnsRecords)));
    app.use('/bimi', createBimiPublicRouter());
  });
  afterAll(async () => { delete process.env.PUBLIC_API_URL; await h.stop(); });

  it('needs a key: Bearer or X-API-KEY, with v2 errors', async () => {
    const none = await request(app).post('/v2/bimi/check').send({ domain: 'acme.com' });
    expect(none.status).toBe(401);
    expect(none.body).toMatchObject({ statusCode: 401, name: 'missing_api_key' });
    const bad = await request(app).post('/v2/bimi/check').set('Authorization', 'Bearer nope').send({ domain: 'acme.com' });
    expect(bad.body.name).toBe('invalid_api_key');
    const ok = await request(app).post('/v2/bimi/check').set('X-API-KEY', h.key).send({ domain: 'acme.com' });
    expect(ok.status).toBe(200);
    expect(ok.body.dmarc.ready).toBe(true);
  });

  it('uploads a logo, hosts it, and returns the record to publish', async () => {
    const res = await request(app).put('/v2/bimi/logo').set('Authorization', `Bearer ${h.key}`).send({ domain: 'Acme.com', svg: LOGO });
    expect(res.status).toBe(200);
    expect(res.body.logo_url).toBe(`https://send.kornekt.com/bimi/${res.body.id}/logo.svg`);
    expect(res.body.record).toEqual({ host: 'default._bimi.acme.com', type: 'TXT', value: `v=BIMI1; l=${res.body.logo_url}; a=;` });
    expect(res.body.certificate_note).toMatch(/VMC or CMC/);

    const hosted = await request(app).get(`/bimi/${res.body.id}/logo.svg`);
    expect(hosted.status).toBe(200);
    expect(hosted.headers['content-type']).toMatch(/image\/svg\+xml/);
    expect(hosted.headers['x-content-type-options']).toBe('nosniff');
    const body = hosted.text ?? Buffer.from(hosted.body).toString('utf8');
    expect(body).toContain('baseProfile="tiny-ps"');
    expect(body).not.toContain('<script');
  });

  it('hosts a VMC/CMC certificate and puts it in a=', async () => {
    const pem = '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n';
    const res = await request(app).put('/v2/bimi/logo').set('X-API-KEY', h.key).send({ domain: 'acme.com', svg: LOGO, certificate_pem: pem });
    expect(res.body.record.value).toBe(`v=BIMI1; l=${res.body.logo_url}; a=${res.body.certificate_url};`);
    const cert = await request(app).get(`/bimi/${res.body.id}/certificate.pem`);
    expect(cert.text ?? Buffer.from(cert.body).toString('utf8')).toBe(pem);
  });

  it('refuses a bad logo or certificate with reasons', async () => {
    const r1 = await request(app).put('/v2/bimi/logo').set('X-API-KEY', h.key).send({ domain: 'acme.com', svg: '<svg viewBox="0 0 2 1"></svg>' });
    expect(r1.status).toBe(422);
    expect(r1.body.name).toBe('invalid_logo');
    const r2 = await request(app).put('/v2/bimi/logo').set('X-API-KEY', h.key).send({ domain: 'acme.com', svg: LOGO, certificate_pem: 'nope' });
    expect(r2.body.message).toMatch(/PEM/);
    const r3 = await request(app).put('/v2/bimi/logo').set('X-API-KEY', h.key).send({ domain: 'nope', svg: LOGO });
    expect(r3.status).toBe(422);
  });

  it('keeps each app\'s logo separate and verifies the published record', async () => {
    const mine = await request(app).get('/v2/bimi/acme.com').set('X-API-KEY', h.key);
    expect(mine.status).toBe(200);
    const other = await request(app).get('/v2/bimi/acme.com').set('X-API-KEY', h.otherKey);
    expect(other.status).toBe(404);

    const before = await request(app).post('/v2/bimi/acme.com/verify').set('X-API-KEY', h.key);
    expect(before.body.verified).toBe(false);
    dnsRecords['default._bimi.acme.com'] = [mine.body.record.value];
    const after = await request(app).post('/v2/bimi/acme.com/verify').set('X-API-KEY', h.key);
    expect(after.body).toMatchObject({ verified: true, record: { matches: true }, dmarc: { ready: true } });
  });

  it('404s unknown hosted files', async () => {
    expect((await request(app).get('/bimi/not-an-id/logo.svg')).status).toBe(404);
    expect((await request(app).get('/bimi/00000000-0000-0000-0000-000000000000/logo.svg')).status).toBe(404);
  });
});
