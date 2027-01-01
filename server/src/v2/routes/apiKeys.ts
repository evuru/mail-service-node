import { Router } from 'express';
import { ApiKey, IApiKey } from '../../models/ApiKey';
import { Domain } from '../../models/Domain';
import { sha256 } from '../../lib/secretBox';
import { newApiKeyToken } from '../auth';
import { wrap, str, iso } from '../http';
import { listPage } from '../list';
import { notFound, validation } from '../errors';

const serialize = (k: IApiKey) => ({
  object: 'api_key', id: k._id, name: k.name, permission: k.permission, domain_id: k.domain_id,
  token_prefix: k.token_prefix, last_used_at: iso(k.last_used_at), created_at: iso(k.created_at),
});

/** GET, POST /v2/api-keys and DELETE /v2/api-keys/:id. The app's v1 key keeps working beside these. */
export function apiKeysRouter(): Router {
  const r = Router();
  r.get('/', wrap(async (req, res) => {
    res.json(await listPage(ApiKey, req, { app_id: req.emailApp!._id }, serialize));
  }));
  r.post('/', wrap(async (req, res) => {
    const name = str(req.body?.name, 'name', { required: true, max: 50 })!;
    const permission = req.body?.permission ?? 'full_access';
    if (!['full_access', 'sending_access'].includes(permission)) throw validation('permission must be full_access or sending_access');
    const domainId = str(req.body?.domain_id, 'domain_id');
    if (domainId) {
      if (permission !== 'sending_access') throw validation('domain_id can only be set on sending_access keys');
      if (!await Domain.exists({ _id: domainId, app_id: req.emailApp!._id })) throw validation('domain_id must be a domain of this app');
    }
    const token = newApiKeyToken();
    const k = await ApiKey.create({
      app_id: req.emailApp!._id, name, permission, domain_id: domainId ?? null,
      token_hash: sha256(token), token_prefix: token.slice(0, 12),
    });
    res.status(201).json({ ...serialize(k), token });
  }));
  r.delete('/:id', wrap(async (req, res) => {
    const k = await ApiKey.findOneAndDelete({ _id: req.params.id, app_id: req.emailApp!._id });
    if (!k) throw notFound('API key');
    res.json({ object: 'api_key', id: k._id, deleted: true });
  }));
  return r;
}
