import crypto from 'crypto';

/**
 * Encrypts small secrets at rest (DKIM private keys, provider credentials) with
 * AES-256-GCM. The key comes from KORSEND_SECRET_KEY, or from JWT_SECRET when that
 * is not set. Rotating the key makes existing secrets unreadable, so set
 * KORSEND_SECRET_KEY once and keep it.
 */
function key(): Buffer {
  const material = process.env.KORSEND_SECRET_KEY || process.env.JWT_SECRET;
  if (!material) throw new Error('KORSEND_SECRET_KEY or JWT_SECRET must be set to store secrets');
  return crypto.createHash('sha256').update(`korsend:${material}`).digest();
}

export function seal(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), ct.toString('base64')].join(':');
}

export function open(sealed: string): string {
  const [v, iv, tag, ct] = sealed.split(':');
  if (v !== 'v1' || !iv || !tag || ct === undefined) throw new Error('Unreadable secret');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(ct, 'base64')), decipher.final()]).toString('utf8');
}

export const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

/** Constant-time string compare. */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}
