import { promises as dns } from 'dns';
import net from 'net';

/**
 * Checks a URL that Kor Send will call on a customer's behalf (webhooks, HTTP SMS
 * gateways). In production it must be https and must not point at a private,
 * loopback or link-local address, so a customer cannot make the server call its
 * own network. Set KORSEND_ALLOW_PRIVATE_URLS=true for local development.
 */
export function allowPrivate(): boolean {
  return process.env.KORSEND_ALLOW_PRIVATE_URLS === 'true';
}

export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith('::ffff:')) return isPrivateIp(v6.slice(7));
  return v6 === '::1' || v6 === '::' || v6.startsWith('fc') || v6.startsWith('fd') || v6.startsWith('fe80');
}

/** Returns a problem to show the caller, or null when the URL is fine. */
export function checkUrlShape(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return 'endpoint must be a URL';
  let u: URL;
  try { u = new URL(raw); } catch { return 'endpoint must be a valid URL'; }
  if (u.username || u.password) return 'endpoint must not contain a user name or password';
  if (u.protocol === 'https:') return null;
  if (u.protocol === 'http:' && allowPrivate()) return null;
  return 'endpoint must use https';
}

/** Resolves the host and refuses private addresses (unless allowed). */
export async function assertPublicHost(raw: string): Promise<void> {
  if (allowPrivate()) return;
  const host = new URL(raw).hostname.replace(/^\[|\]$/g, '');
  const addrs = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true })).map((a) => a.address);
  if (addrs.length === 0 || addrs.some(isPrivateIp)) throw new Error('endpoint resolves to a private address');
}
