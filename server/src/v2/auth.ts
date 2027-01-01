import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { Request, Response, NextFunction } from 'express';
import { EmailApp } from '../models/EmailApp';
import { ApiKey } from '../models/ApiKey';
import { User, IUser } from '../models/User';
import { AppMember, canRead, canWrite, canDelete, canManage } from '../models/AppMember';
import { AccessToken, UserSettings } from '../models/AccountSettings';
import { sha256 } from '../lib/secretBox';
import { v2Error } from './errors';

export const KEY_PREFIX = 'ks_live_';
export const PAT_PREFIX = 'kpat_';
export const APP_HEADER = 'kor-app-id';

export function newApiKeyToken(): string {
  return KEY_PREFIX + crypto.randomBytes(24).toString('base64url');
}
export function newAccessToken(): string {
  return PAT_PREFIX + crypto.randomBytes(24).toString('base64url');
}

function touch(model: 'key' | 'pat', id: string, last: Date | null) {
  if (last && Date.now() - last.getTime() < 60_000) return;
  const m = model === 'key' ? ApiKey : AccessToken;
  (m as typeof ApiKey).updateOne({ _id: id }, { $set: { last_used_at: new Date() } }).catch(() => undefined);
}

async function userFromJwt(token: string): Promise<IUser | null> {
  const secret = process.env.JWT_SECRET;
  if (!secret) return null;
  try {
    const payload = jwt.verify(token, secret) as { sub: string };
    const user = await User.findById(payload.sub);
    return user?.is_active ? user : null;
  } catch {
    return null;
  }
}

/**
 * v2 auth. `Authorization: Bearer <credential>`, with `X-API-KEY` still accepted.
 *   ks_live_…   a v2 API key, scoped to one app (and maybe to sending or one domain)
 *   app key     the app's v1 key: full access to that app, so v1 keys work on v2
 *   kpat_…      a personal access token: acts as its user across their apps
 *   dashboard   the dashboard's session token, same as a personal access token
 * A person picks the app with the Kor-App-Id header, or their active app.
 */
export async function authenticateV2(req: Request, res: Response, next: NextFunction): Promise<void> {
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
      touch('key', k._id, k.last_used_at);
      return next();
    }
    if (key.startsWith(PAT_PREFIX)) {
      const t = await AccessToken.findOne({ token_hash: sha256(key) });
      const user = t && (!t.expires_at || t.expires_at > new Date()) ? await User.findById(t.user_id) : null;
      if (!t || !user?.is_active) { v2Error(res, 403, 'invalid_api_key', 'Access token is invalid or expired.'); return; }
      req.v2User = user;
      touch('pat', t._id, t.last_used_at);
      return next();
    }
    if (key.split('.').length === 3) {
      const user = await userFromJwt(key);
      if (!user) { v2Error(res, 403, 'invalid_api_key', 'Session is invalid or expired. Sign in again.'); return; }
      req.v2User = user;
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

/** Routes for a person's own account: needs a session or personal access token, not an app key. */
export function requireUser(req: Request, res: Response, next: NextFunction): void {
  if (!req.v2User) {
    v2Error(res, 401, 'user_token_required', 'This route acts for a person. Use a personal access token (kpat_…) or a dashboard session, not an app key.');
    return;
  }
  next();
}

/** App-scoped routes: for a person, selects the app and loads their permissions on it. */
export async function requireApp(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (req.emailApp) return next();
  const user = req.v2User!;
  try {
    const header = req.headers[APP_HEADER];
    let appId = typeof header === 'string' && header ? header : typeof req.query.app_id === 'string' ? req.query.app_id : undefined;
    if (!appId) appId = (await UserSettings.findOne({ user_id: user._id }).lean())?.active_app_id ?? undefined;
    if (!appId) { v2Error(res, 400, 'app_required', 'Pick an app: send the Kor-App-Id header, or set an active app with PUT /v2/account/active-app.'); return; }
    const app = await EmailApp.findById(appId);
    const m = app && await AppMember.findOne({ app_id: app._id, user_id: user._id });
    if (!app || (!m && user.role !== 'superadmin')) { v2Error(res, 404, 'not_found', 'App not found, or you are not a member of it.'); return; }
    req.emailApp = app;
    req.v2Perms = m
      ? { read: canRead(m), write: canWrite(m), delete: canDelete(m), manage: canManage(m) }
      : { read: true, write: true, delete: true, manage: true };
    req.v2Key = { id: null, permission: 'full_access', domain_id: null };
    next();
  } catch {
    v2Error(res, 500, 'internal_server_error', 'Could not load the app.');
  }
}

/** A person's app permissions, by method: GET needs read, POST/PUT/PATCH write, DELETE delete. */
export function memberGuard(req: Request, res: Response, next: NextFunction): void {
  const p = req.v2Perms;
  if (!req.v2User || !p) return next();
  const need = req.method === 'GET' || req.method === 'HEAD' ? 'read' : req.method === 'DELETE' ? 'delete' : 'write';
  if (!p[need]) { v2Error(res, 403, 'forbidden', `You need ${need} permission on this app.`); return; }
  next();
}

/** Management routes need a full_access key; sending_access keys can only send. */
export function requireFullAccess(req: Request, res: Response, next: NextFunction): void {
  if (req.v2User) return next();
  if (req.v2Key?.permission !== 'full_access') {
    v2Error(res, 401, 'restricted_api_key', 'This API key can only send. Use a full access key for this route.');
    return;
  }
  next();
}

/** Keys, webhooks, domains, channels and devices: full_access keys, or people with manage permission. */
export function requireManage(req: Request, res: Response, next: NextFunction): void {
  if (req.v2User) {
    if (!req.v2Perms?.manage) { v2Error(res, 403, 'forbidden', 'You need manage permission on this app.'); return; }
    return next();
  }
  requireFullAccess(req, res, next);
}

/** Kept for BIMI, which has used this name since it shipped. */
export async function requireV2Key(req: Request, res: Response, next: NextFunction): Promise<void> {
  await authenticateV2(req, res, () => {
    if (req.emailApp) return next();
    if (req.v2User) { void requireApp(req, res, () => memberGuard(req, res, next)); return; }
  });
}
