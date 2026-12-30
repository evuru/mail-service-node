import { Request, Response, NextFunction } from 'express';
import { EmailApp } from '../models/EmailApp';
import { v2Error } from './errors';

/** v2 auth: `Authorization: Bearer <key>`, with `X-API-KEY` still accepted so v1 keys work. */
export async function requireV2Key(req: Request, res: Response, next: NextFunction): Promise<void> {
  const bearer = req.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  const key = bearer ?? (req.headers['x-api-key'] as string | undefined);
  if (!key) { v2Error(res, 401, 'missing_api_key', 'Missing API key. Send Authorization: Bearer <key>.'); return; }
  try {
    const app = await EmailApp.findOne({ api_key: key });
    if (!app) { v2Error(res, 403, 'invalid_api_key', 'API key is invalid.'); return; }
    req.emailApp = app;
    next();
  } catch {
    v2Error(res, 500, 'internal_server_error', 'Could not check the API key.');
  }
}
