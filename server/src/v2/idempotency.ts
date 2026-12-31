import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { IdempotencyRecord } from '../models/IdempotencyRecord';
import { v2Error } from './errors';

const stable = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v);
};

/**
 * Idempotency-Key on POSTs that send. The first request runs; a repeat with the
 * same key and body within 24 hours gets the first response back. The same key
 * with a different body is refused.
 */
export async function idempotency(req: Request, res: Response, next: NextFunction): Promise<void> {
  const key = req.headers['idempotency-key'];
  if (key === undefined) return next();
  if (typeof key !== 'string' || !key.trim() || key.length > 256) {
    v2Error(res, 400, 'invalid_idempotency_key', 'Idempotency-Key must be 1 to 256 characters.');
    return;
  }
  const appId = req.emailApp!._id;
  const route = `${req.method} ${req.baseUrl}${req.path}`;
  const hash = crypto.createHash('sha256').update(stable(req.body ?? null)).digest('hex');

  let record;
  try {
    record = await IdempotencyRecord.create({ app_id: appId, key, route, request_hash: hash });
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err;
    const existing = await IdempotencyRecord.findOne({ app_id: appId, route, key });
    if (!existing) return next();
    if (existing.request_hash !== hash) {
      v2Error(res, 409, 'invalid_idempotent_request', 'This Idempotency-Key was already used with a different request body.');
      return;
    }
    if (existing.state === 'in_progress') {
      v2Error(res, 409, 'concurrent_idempotent_requests', 'A request with this Idempotency-Key is still being handled. Try again shortly.');
      return;
    }
    res.status(existing.status_code ?? 200).json(existing.response);
    return;
  }

  // Store the response once it is ready. A failed request frees the key for a retry.
  const json = res.json.bind(res);
  res.json = (body: unknown) => {
    if (res.statusCode < 500) {
      IdempotencyRecord.updateOne({ _id: record._id }, { $set: { state: 'done', status_code: res.statusCode, response: body } }).catch(() => undefined);
    } else {
      IdempotencyRecord.deleteOne({ _id: record._id }).catch(() => undefined);
    }
    return json(body);
  };
  next();
}
