import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { EmailApp } from '../models/EmailApp';
import { ApiKey } from '../models/ApiKey';
import { sha256 } from '../lib/secretBox';
import { v2Error } from './errors';

export const KEY_PREFIX = 'ks_live_';

export function newApiKeyToken(): string {
  return KEY_PREFIX + crypto.randomBytes(24).toString('base64url');
}

/**
 * v2 auth: `Authorization: Bearer <key>`, with `X-API-KEY` still accepted.
 * Takes a v2 key (ks_live_…, scoped) or an app's v1 key (full access), so v1 keys
 * work on v2 unchanged.
 */
export async function requireV2Key(req: Request, res: Response, next: NextFunction): Promise<void> {
  const bearer = req.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  const key = bearer ?? (req.headers['x-api-key'] as string | undefined);
  if (!key) { v2Error(res, 401, 'missing_api_key', 'Missing API key. Send Authorization: Bearer <key>.'); return; }
  try {
    if (key.startsWith(KEY_PREFIX)) {
      const k = await ApiKey.findOne({ token_hash: sha256(key) });
      const app = k && await EmailApp.findById(k.app_id);
      if (!k || !app) { v2Error(res, 403, 'invalid_api_key', 'API key is invalid.'); return; }
      req.emailApp = app;
      req.v2Key = { id: k._id, permission: k.permission, domain_id: k.domain_id };
      // Updated at most once a minute, so busy keys do not write on every call.
      if (!k.last_used_at || Date.now() - k.last_used_at.getTime() > 60_000) {
        ApiKey.updateOne({ _id: k._id }, { $set: { last_used_at: new Date() } }).catch(() => undefined);
      }
      return next();
    }
    const app = await EmailApp.findOne({ api_key: key });
    if (!app) { v2Error(res, 403, 'invalid_api_key', 'API key is invalid.'); return; }
    req.emailApp = app;
    req.v2Key = { id: null, permission: 'full_access', domain_id: null };
    next();
  } catch {
    v2Error(res, 500, 'internal_server_error', 'Could not check the API key.');
  }
}

/** Management routes need a full_access key; sending_access keys can only send. */
export function requireFullAccess(req: Request, res: Response, next: NextFunction): void {
  if (req.v2Key?.permission !== 'full_access') {
    v2Error(res, 401, 'restricted_api_key', 'This API key can only send. Use a full access key for this route.');
    return;
  }
  next();
}
