import crypto from 'crypto';
import { promises as dns } from 'dns';
import type { IDomainRecord, DomainStatus } from '../models/Domain';
import type { TxtResolver } from './bimi';

/**
 * Sending domains for v2: a DKIM key per domain that Kor Send signs with, plus the
 * SPF and DMARC records we recommend. DKIM is what turns a domain "verified";
 * SPF and DMARC are checked and shown but do not block sending.
 */
export const DKIM_SELECTOR = 'korsend';

const defaultResolver: TxtResolver = (host) => dns.resolveTxt(host);

export function generateDkimKey(): { publicKey: string; privateKeyPem: string } {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  return {
    publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    privateKeyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  };
}

/** SPF include for the SMTP server an app relays through, when we know it. */
const SPF_BY_HOST: [RegExp, string][] = [
  [/(^|\.)gmail\.com$|(^|\.)google\.com$/, '_spf.google.com'],
  [/(^|\.)office365\.com$|(^|\.)outlook\.com$/, 'spf.protection.outlook.com'],
  [/(^|\.)sendgrid\.net$/, 'sendgrid.net'],
  [/(^|\.)mailgun\.org$/, 'mailgun.org'],
  [/(^|\.)amazonaws\.com$/, 'amazonses.com'],
  [/(^|\.)brevo\.com$|(^|\.)sendinblue\.com$/, 'spf.brevo.com'],
  [/(^|\.)zoho\.(com|eu|in)$/, 'zoho.com'],
  [/(^|\.)hostinger\.com$/, '_spf.mail.hostinger.com'],
  [/(^|\.)secureserver\.net$/, 'secureserver.net'],
  [/(^|\.)privateemail\.com$/, 'spf.privateemail.com'],
  [/(^|\.)postmarkapp\.com$/, 'spf.mtasv.net'],
];

export function spfIncludeFor(smtpHost: string | undefined): string | null {
  if (process.env.KORSEND_SPF_INCLUDE) return process.env.KORSEND_SPF_INCLUDE;
  const host = (smtpHost || '').toLowerCase();
  return SPF_BY_HOST.find(([re]) => re.test(host))?.[1] ?? null;
}

export function buildDomainRecords(domain: string, dkimPublicKey: string, spfInclude: string | null): IDomainRecord[] {
  const records: IDomainRecord[] = [
    { record: 'DKIM', name: `${DKIM_SELECTOR}._domainkey.${domain}`, type: 'TXT', value: `v=DKIM1; k=rsa; p=${dkimPublicKey}`, required: true, status: 'not_started' },
  ];
  if (spfInclude) {
    records.push({ record: 'SPF', name: domain, type: 'TXT', value: `v=spf1 include:${spfInclude} ~all`, required: false, status: 'not_started' });
  }
  records.push({ record: 'DMARC', name: `_dmarc.${domain}`, type: 'TXT', value: 'v=DMARC1; p=none;', required: false, status: 'not_started' });
  return records;
}

async function txt(host: string, resolve: TxtResolver): Promise<string[]> {
  try {
    return (await resolve(host)).map((chunks) => chunks.join(''));
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === 'ENOTFOUND' || code === 'ENODATA') return [];
    throw err;
  }
}

const squash = (s: string) => s.replace(/\s+/g, '').replace(/;$/, '');

/** Checks each record in DNS and works out the domain's status. */
export async function verifyDomainRecords(
  records: IDomainRecord[], createdAt: Date, resolve: TxtResolver = defaultResolver, now = new Date(),
): Promise<{ records: IDomainRecord[]; status: DomainStatus }> {
  const checked: IDomainRecord[] = [];
  for (const r of records) {
    const found = await txt(r.name, resolve);
    let ok = false;
    if (r.record === 'DKIM') {
      const want = r.value.match(/p=([A-Za-z0-9+/=]+)/)?.[1];
      ok = found.some((f) => squash(f).includes(`p=${want}`));
    } else if (r.record === 'SPF') {
      const include = r.value.match(/include:(\S+)/)?.[1];
      ok = found.some((f) => f.startsWith('v=spf1') && f.includes(`include:${include}`));
    } else {
      ok = found.some((f) => /^v=DMARC1/i.test(f.trim()));
    }
    const withinWindow = now.getTime() - createdAt.getTime() < 72 * 3600_000;
    checked.push({ record: r.record, name: r.name, type: r.type, value: r.value, required: r.required, status: ok ? 'verified' : withinWindow ? 'pending' : 'failed' });
  }
  const dkim = checked.find((r) => r.record === 'DKIM')!;
  return { records: checked, status: dkim.status === 'verified' ? 'verified' : dkim.status === 'failed' ? 'failed' : 'pending' };
}

export const domainOf = (email: string) => email.slice(email.lastIndexOf('@') + 1).toLowerCase();
