import { Router, Request, Response } from 'express';
import { BimiLogo } from '../models/BimiLogo';
import { requireV2Key } from './auth';
import { v2Error } from './errors';
import { buildBimiRecord, checkBimiRecord, checkDmarc, isDomain, toSvgTinyPs, TxtResolver } from '../domains/bimi';

const MAX_PEM_BYTES = 64 * 1024;

function publicBase(req: Request): string {
  const env = (process.env.PUBLIC_API_URL || process.env.SERVER_URL || '').replace(/\/$/, '');
  return env || `${req.protocol}://${req.get('host')}`;
}

function urlsFor(req: Request, id: string, hasCert: boolean) {
  const base = publicBase(req);
  return {
    logo_url: `${base}/bimi/${id}/logo.svg`,
    certificate_url: hasCert ? `${base}/bimi/${id}/certificate.pem` : null,
  };
}

/**
 * v2 BIMI step of domain setup (API key auth):
 *   POST /v2/bimi/check         { domain }                         DMARC readiness
 *   PUT  /v2/bimi/logo          { domain, svg, certificate_pem? }  convert, host, return the record
 *   GET  /v2/bimi/:domain       the hosted logo and record
 *   POST /v2/bimi/:domain/verify  check the published record
 */
export function createBimiApiRouter(resolve?: TxtResolver): Router {
  const r = Router();
  r.use(requireV2Key);

  r.post('/check', async (req: Request, res: Response) => {
    const domain = String(req.body?.domain ?? '').trim().toLowerCase();
    if (!isDomain(domain)) return v2Error(res, 422, 'validation_error', 'domain must be a domain name, such as acme.com');
    try {
      const dmarc = await checkDmarc(domain, resolve);
      res.json({ object: 'bimi_check', domain, dmarc });
    } catch {
      v2Error(res, 502, 'dns_error', 'Could not look up the DMARC record. Try again shortly.');
    }
  });

  r.put('/logo', async (req: Request, res: Response) => {
    const domain = String(req.body?.domain ?? '').trim().toLowerCase();
    const svgIn = req.body?.svg;
    const pem = req.body?.certificate_pem;
    if (!isDomain(domain)) return v2Error(res, 422, 'validation_error', 'domain must be a domain name, such as acme.com');
    if (typeof svgIn !== 'string' || !svgIn.trim()) return v2Error(res, 422, 'validation_error', 'svg (string) is required');
    if (pem !== undefined && pem !== null) {
      if (typeof pem !== 'string' || !/-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----/.test(pem)) {
        return v2Error(res, 422, 'validation_error', 'certificate_pem must be a PEM certificate (VMC or CMC)');
      }
      if (Buffer.byteLength(pem) > MAX_PEM_BYTES) return v2Error(res, 422, 'validation_error', 'certificate_pem is larger than 64 KB');
    }

    const conversion = toSvgTinyPs(svgIn, req.emailApp!.app_name);
    if (!conversion.ok) {
      return res.status(422).json({ statusCode: 422, name: 'invalid_logo', message: conversion.errors.join(' '), errors: conversion.errors });
    }

    const doc = await BimiLogo.findOneAndUpdate(
      { app_id: req.emailApp!._id, domain },
      { $set: { svg: conversion.svg, certificate_pem: pem ?? null } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    const urls = urlsFor(req, doc!._id, !!doc!.certificate_pem);
    const record = buildBimiRecord({ domain, logoUrl: urls.logo_url, certificateUrl: urls.certificate_url ?? undefined });
    let dmarc = null;
    try { dmarc = await checkDmarc(domain, resolve); } catch { /* DNS hiccup: the record is still useful */ }
    res.json({
      object: 'bimi_logo', id: doc!._id, domain, ...urls, record, changes: conversion.changes, dmarc,
      certificate_note: doc!.certificate_pem
        ? null
        : 'Gmail and Apple Mail show BIMI logos only with a VMC or CMC certificate. Upload one as certificate_pem when you have it.',
    });
  });

  r.get('/:domain', async (req: Request, res: Response) => {
    const doc = await BimiLogo.findOne({ app_id: req.emailApp!._id, domain: req.params.domain.toLowerCase() });
    if (!doc) return v2Error(res, 404, 'not_found', 'No BIMI logo for this domain yet.');
    const urls = urlsFor(req, doc._id, !!doc.certificate_pem);
    res.json({ object: 'bimi_logo', id: doc._id, domain: doc.domain, ...urls, record: buildBimiRecord({ domain: doc.domain, logoUrl: urls.logo_url, certificateUrl: urls.certificate_url ?? undefined }) });
  });

  r.post('/:domain/verify', async (req: Request, res: Response) => {
    const doc = await BimiLogo.findOne({ app_id: req.emailApp!._id, domain: req.params.domain.toLowerCase() });
    if (!doc) return v2Error(res, 404, 'not_found', 'No BIMI logo for this domain yet.');
    const urls = urlsFor(req, doc._id, !!doc.certificate_pem);
    const record = buildBimiRecord({ domain: doc.domain, logoUrl: urls.logo_url, certificateUrl: urls.certificate_url ?? undefined });
    try {
      const [published, dmarc] = await Promise.all([checkBimiRecord(record, resolve), checkDmarc(doc.domain, resolve)]);
      res.json({ object: 'bimi_verification', domain: doc.domain, verified: published.matches && dmarc.ready, record: published, dmarc });
    } catch {
      v2Error(res, 502, 'dns_error', 'Could not look up DNS. Try again shortly.');
    }
  });

  return r;
}

/** Public hosting for mail providers: GET /bimi/:id/logo.svg and /bimi/:id/certificate.pem */
export function createBimiPublicRouter(): Router {
  const r = Router();
  const ID = /^[0-9a-f-]{36}$/;
  r.get('/:id/logo.svg', async (req: Request, res: Response) => {
    if (!ID.test(req.params.id)) { res.status(404).end(); return; }
    const doc = await BimiLogo.findById(req.params.id).lean();
    if (!doc) { res.status(404).end(); return; }
    res.set({
      'Content-Type': 'image/svg+xml',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=3600',
    }).send(doc.svg);
  });
  r.get('/:id/certificate.pem', async (req: Request, res: Response) => {
    if (!ID.test(req.params.id)) { res.status(404).end(); return; }
    const doc = await BimiLogo.findById(req.params.id).lean();
    if (!doc?.certificate_pem) { res.status(404).end(); return; }
    res.set({ 'Content-Type': 'application/x-pem-file', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=3600' }).send(doc.certificate_pem);
  });
  return r;
}
