import { Request, Response, NextFunction, RequestHandler } from 'express';
import { V2Error, v2Error, validation } from './errors';

/** Wraps an async v2 handler: V2Error becomes its response, anything else a 500. */
export function wrap(fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler {
  return (req: Request, res: Response, _next: NextFunction) => {
    fn(req, res).catch((err: unknown) => {
      if (err instanceof V2Error) return v2Error(res, err.statusCode, err.errName, err.message);
      const e = err as { name?: string; message?: string; code?: number };
      if (e?.name === 'ValidationError' || e?.name === 'CastError') return v2Error(res, 422, 'validation_error', e.message ?? 'Invalid input');
      if (e?.code === 11000) return v2Error(res, 409, 'conflict', 'A resource with these details already exists.');
      console.error('[v2]', err);
      v2Error(res, 500, 'internal_server_error', 'Something went wrong on our side.');
    });
  };
}

export function publicBase(req: Request): string {
  const env = (process.env.PUBLIC_API_URL || process.env.SERVER_URL || '').replace(/\/$/, '');
  return env || `${req.protocol}://${req.get('host')}`;
}

/** Base URL used where no request is at hand (queue workers). */
export function publicBaseNoReq(): string {
  return (process.env.PUBLIC_API_URL || process.env.SERVER_URL || 'http://localhost:4001').replace(/\/$/, '');
}

// ─── Input helpers ───────────────────────────────────────────────────────────

export function str(v: unknown, field: string, opts: { required?: boolean; max?: number } = {}): string | undefined {
  if (v === undefined || v === null || v === '') {
    if (opts.required) throw validation(`${field} is required`);
    return undefined;
  }
  if (typeof v !== 'string') throw validation(`${field} must be a string`);
  if (opts.max && v.length > opts.max) throw validation(`${field} must be at most ${opts.max} characters`);
  return v;
}

export function bool(v: unknown, field: string): boolean | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'boolean') throw validation(`${field} must be true or false`);
  return v;
}

export function obj(v: unknown, field: string): Record<string, unknown> | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'object' || Array.isArray(v)) throw validation(`${field} must be an object`);
  return v as Record<string, unknown>;
}

const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;
export const isEmail = (s: string) => EMAIL_RE.test(s);

/** Accepts "a@b.com", "Name <a@b.com>", or a list of them; returns bare lower-case addresses. */
export function addressList(v: unknown, field: string, opts: { required?: boolean; max?: number } = {}): string[] {
  if (v === undefined || v === null || (Array.isArray(v) && v.length === 0)) {
    if (opts.required) throw validation(`${field} is required`);
    return [];
  }
  const list = Array.isArray(v) ? v : [v];
  if (opts.max && list.length > opts.max) throw validation(`${field} can hold at most ${opts.max} addresses`);
  return list.map((x) => {
    if (typeof x !== 'string') throw validation(`${field} must be an email address or a list of them`);
    const addr = parseAddress(x)?.email;
    if (!addr) throw validation(`${field} has an invalid email address: ${x}`);
    return addr;
  });
}

/** "Name <a@b.com>" → { name, email }. */
export function parseAddress(s: string): { name: string | null; email: string } | null {
  const m = s.trim().match(/^(?:"?([^"<]*?)"?\s*)?<([^>]+)>$/);
  const email = (m ? m[2] : s).trim().toLowerCase();
  if (!isEmail(email)) return null;
  return { name: m?.[1]?.trim() || null, email };
}

export const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);
