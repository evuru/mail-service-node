import { createHmac, timingSafeEqual } from 'node:crypto';

export type WebhookHeaders = Headers | Record<string, string | string[] | undefined>;

function header(h: WebhookHeaders, name: string): string | undefined {
  if (typeof (h as Headers).get === 'function') return (h as Headers).get(name) ?? undefined;
  const rec = h as Record<string, string | string[] | undefined>;
  const v = rec[name] ?? rec[name.toLowerCase()] ?? Object.entries(rec).find(([k]) => k.toLowerCase() === name)?.[1];
  return Array.isArray(v) ? v[0] : v;
}

/** Signs a payload the way Kor Send does (Standard Webhooks). Useful in tests. */
export function signWebhook(secret: string, id: string, timestamp: number, payload: string): string {
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  return `v1,${createHmac('sha256', key).update(`${id}.${timestamp}.${payload}`).digest('base64')}`;
}

/**
 * Checks that a webhook delivery came from Kor Send and was not replayed.
 * Pass the raw request body (the exact text, before JSON parsing), the headers,
 * and the webhook's signing secret (whsec_…). Returns the parsed event, or throws.
 */
export function verifyWebhook<T = { type: string; created_at: string; data: Record<string, unknown> }>(args: {
  payload: string | Buffer; headers: WebhookHeaders; secret: string; toleranceSec?: number; now?: Date;
}): T {
  const body = typeof args.payload === 'string' ? args.payload : args.payload.toString('utf8');
  const id = header(args.headers, 'webhook-id');
  const ts = Number(header(args.headers, 'webhook-timestamp'));
  const sigs = header(args.headers, 'webhook-signature');
  if (!id || !Number.isFinite(ts) || !sigs) throw new WebhookVerificationError('Missing webhook-id, webhook-timestamp or webhook-signature header.');
  const now = Math.floor((args.now?.getTime() ?? Date.now()) / 1000);
  if (Math.abs(now - ts) > (args.toleranceSec ?? 300)) throw new WebhookVerificationError('The webhook timestamp is too old or too new.');
  const expected = Buffer.from(signWebhook(args.secret, id, ts, body));
  const ok = sigs.split(' ').some((s) => {
    const b = Buffer.from(s);
    return b.length === expected.length && timingSafeEqual(b, expected);
  });
  if (!ok) throw new WebhookVerificationError('The webhook signature does not match.');
  return JSON.parse(body) as T;
}

export class WebhookVerificationError extends Error {
  override readonly name = 'WebhookVerificationError';
}
