import { Router } from 'express';
import { publicBase } from './http';
import { buildV2Spec } from './openapi';

export const API_VERSIONS = [
  { version: 'v1', status: 'stable', released: '2025', note: 'Frozen: routes, fields and errors do not change. Supported with no end date; any end date is announced 12 months ahead.', openapi: '/v1/openapi.json' },
  { version: 'v2', status: 'current', released: '2027', note: 'Resend-shaped API with emails, domains, webhooks, messages, contacts and the dashboard API. Accepts v1 keys.', openapi: '/v2/openapi.json' },
];

/** GET /v2 — which API versions exist and where their specs are. No key needed. */
export function metaRouter(): Router {
  const r = Router();
  r.get('/', (req, res) => {
    const base = publicBase(req);
    res.json({
      object: 'api', name: 'Kor Send', current_version: 'v2',
      versions: API_VERSIONS.map((v) => ({ ...v, base_url: `${base}/${v.version}`, openapi: `${base}${v.openapi}` })),
      auth: {
        api_key: 'Authorization: Bearer <app key or ks_live_ key>. Acts on that one app.',
        access_token: 'Authorization: Bearer <kpat_ token> or a dashboard session, plus Kor-App-Id: <app id>. Acts as a person on any app they belong to.',
      },
    });
  });
  r.get('/openapi.json', (req, res) => res.json(buildV2Spec(publicBase(req))));
  return r;
}
