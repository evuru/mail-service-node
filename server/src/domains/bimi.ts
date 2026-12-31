import { promises as dns } from 'dns';

/**
 * BIMI (Brand Indicators for Message Identification): show a sending domain's logo
 * next to its emails in supporting inboxes. This module holds the open-source steps
 * of the v2 domain setup:
 *
 *   1. checkDmarc      DMARC must be p=quarantine or p=reject, pct=100, sp not none
 *   2. toSvgTinyPs     convert an uploaded SVG logo to SVG Tiny Portable/Secure
 *   3. (bimiRouter)    host the logo over HTTPS
 *   4. buildBimiRecord the exact TXT record to publish, then checkBimiRecord to verify it
 *
 * Gmail and Apple Mail also require a Verified Mark Certificate (VMC) or Common Mark
 * Certificate (CMC) whose PEM is referenced by a=. Yahoo, Fastmail and others do not.
 */

export type TxtResolver = (host: string) => Promise<string[][]>;
const defaultResolver: TxtResolver = (host) => dns.resolveTxt(host);

const DOMAIN_RE = /^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/i;
export const isDomain = (d: string) => DOMAIN_RE.test(d);
const SELECTOR_RE = /^[a-z0-9-]{1,63}$/i;

async function lookupTxt(host: string, resolve: TxtResolver): Promise<string[]> {
  try {
    return (await resolve(host)).map((chunks) => chunks.join(''));
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === 'ENOTFOUND' || code === 'ENODATA') return [];
    throw err;
  }
}

/** Parses "k=v; k2=v2" tag lists (DMARC, BIMI). Keys are lower-cased. */
export function parseTags(record: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of record.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim().toLowerCase();
    if (k) out[k] = part.slice(i + 1).trim();
  }
  return out;
}

// ─── 1. DMARC ────────────────────────────────────────────────────────────────

export interface DmarcCheck {
  domain: string;
  record: string | null;
  policy: string | null;
  subdomainPolicy: string | null;
  pct: number;
  ready: boolean;
  problems: string[];
  /** A record that would pass, to show when the current one does not. */
  suggested: string;
}

export async function checkDmarc(domain: string, resolve: TxtResolver = defaultResolver): Promise<DmarcCheck> {
  if (!isDomain(domain)) throw new Error('domain must be a domain name, such as acme.com');
  const host = `_dmarc.${domain.toLowerCase()}`;
  const records = (await lookupTxt(host, resolve)).filter((r) => /^v=DMARC1\b/i.test(r.trim()));
  const problems: string[] = [];
  const record = records[0] ?? null;
  if (records.length > 1) problems.push('There is more than one DMARC record; mail providers ignore all of them. Keep one.');

  const tags = record ? parseTags(record) : {};
  const policy = tags.p?.toLowerCase() ?? null;
  const subdomainPolicy = tags.sp?.toLowerCase() ?? null;
  const pct = tags.pct !== undefined ? Number(tags.pct) : 100;

  if (!record) problems.push(`No DMARC record found at ${host}.`);
  else {
    if (policy !== 'quarantine' && policy !== 'reject') problems.push(`DMARC policy is "${policy ?? 'missing'}"; BIMI needs p=quarantine or p=reject.`);
    if (pct !== 100) problems.push(`DMARC pct is ${tags.pct}; BIMI needs pct=100 (or no pct tag).`);
    if (subdomainPolicy === 'none') problems.push('DMARC subdomain policy is sp=none; BIMI needs it to be quarantine or reject, or left out.');
  }

  const rua = tags.rua ? `; rua=${tags.rua}` : '';
  return {
    domain, record, policy, subdomainPolicy, pct,
    ready: problems.length === 0,
    problems,
    suggested: `v=DMARC1; p=quarantine; pct=100${rua}`,
  };
}

// ─── 2. SVG Tiny PS ──────────────────────────────────────────────────────────

export const MAX_BIMI_SVG_BYTES = 32 * 1024;

export interface SvgConversion {
  ok: boolean;
  svg: string | null;
  changes: string[];   // what was fixed, in plain words
  errors: string[];    // why it can't be used
}

const RASTER_MAGIC: Array<[string, RegExp]> = [
  ['PNG', /^\x89PNG/],
  ['JPEG', /^\xff\xd8\xff/],
  ['GIF', /^GIF8/],
  ['WebP', /^RIFF....WEBP/s],
];

const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Converts an SVG logo to SVG Tiny Portable/Secure as BIMI requires. It removes what
 * the profile forbids and fixes the root element; it refuses raster images, since a
 * bitmap can't be turned into a vector logo here.
 */
export function toSvgTinyPs(input: string | Buffer, brandName: string): SvgConversion {
  const changes: string[] = [];
  const errors: string[] = [];
  const raw = Buffer.isBuffer(input) ? input.toString('latin1') : input;

  for (const [kind, re] of RASTER_MAGIC) {
    if (re.test(raw)) {
      return { ok: false, svg: null, changes, errors: [`This is a ${kind} image. BIMI needs a vector logo: upload an SVG version.`] };
    }
  }

  let svg = (Buffer.isBuffer(input) ? input.toString('utf8') : input).replace(/^\uFEFF/, '').trim();
  const before = svg;
  svg = svg.replace(/<\?xml[^>]*\?>/gi, '').replace(/<!DOCTYPE[^>]*>/gi, '').replace(/<!--[\s\S]*?-->/g, '').trim();
  if (svg !== before) changes.push('Removed the XML declaration, doctype and comments.');

  const rootMatch = svg.match(/^<svg\b([^>]*)>/i);
  if (!rootMatch || !/<\/svg>\s*$/i.test(svg)) {
    return { ok: false, svg: null, changes, errors: ['This file is not an SVG image.'] };
  }

  if (/<image\b/i.test(svg)) errors.push('The SVG contains an embedded bitmap (<image>). BIMI logos must be pure vector shapes.');

  const strip = (re: RegExp, what: string) => {
    const next = svg.replace(re, '');
    if (next !== svg) { changes.push(what); svg = next; }
  };
  strip(/<script\b[\s\S]*?<\/script>/gi, 'Removed scripts.');
  strip(/<script\b[^>]*\/>/gi, 'Removed scripts.');
  strip(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, 'Removed embedded HTML (foreignObject).');
  strip(/<(animate|animateMotion|animateTransform|animateColor|set)\b[\s\S]*?(\/>|<\/\1>)/gi, 'Removed animation.');
  strip(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, 'Removed event handlers.');
  // Links: keep the content, drop the <a> wrapper
  const unwrapped = svg.replace(/<a\b[^>]*>/gi, '').replace(/<\/a>/gi, '');
  if (unwrapped !== svg) { changes.push('Removed links.'); svg = unwrapped; }
  // External references (remote hrefs, @import, url(http...))
  strip(/\s+(xlink:)?href\s*=\s*("(?!#)[^"]*"|'(?!#)[^']*')/gi, 'Removed references to outside files.');
  strip(/@import[^;]+;/gi, 'Removed stylesheet imports.');
  if (/url\(\s*['"]?(?!#)/i.test(svg)) errors.push('The SVG refers to outside files with url(...). Use only shapes inside the file.');

  // Root element
  let attrs = svg.match(/^<svg\b([^>]*)>/i)![1];
  const getAttr = (name: string) => attrs.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1];
  const dropAttr = (name: string) => { attrs = attrs.replace(new RegExp(`\\s${name}\\s*=\\s*("[^"]*"|'[^']*')`, 'gi'), ''); };

  let viewBox = getAttr('viewBox');
  if (!viewBox) {
    const w = parseFloat(getAttr('width') ?? '');
    const h = parseFloat(getAttr('height') ?? '');
    if (w > 0 && h > 0) { viewBox = `0 0 ${w} ${h}`; changes.push('Added a viewBox from the width and height.'); }
    else errors.push('The SVG has no viewBox, width or height, so its size is unknown.');
  }
  if (viewBox) {
    const [, , vw, vh] = viewBox.trim().split(/[\s,]+/).map(Number);
    if (!(vw > 0 && vh > 0)) errors.push('The viewBox is not valid.');
    else if (Math.abs(vw - vh) / Math.max(vw, vh) > 0.01) errors.push(`The logo must be square; its viewBox is ${vw} by ${vh}. Centre it on a square canvas.`);
  }

  for (const a of ['x', 'y', 'version', 'baseProfile', 'width', 'height', 'viewBox', 'xmlns', 'zoomAndPan', 'preserveAspectRatio']) {
    if (a === 'x' || a === 'y') { if (getAttr(a) !== undefined) changes.push(`Removed ${a} from the root element.`); }
    dropAttr(a);
  }
  const newRoot = `<svg xmlns="http://www.w3.org/2000/svg" version="1.2" baseProfile="tiny-ps"${viewBox ? ` viewBox="${viewBox.trim()}"` : ''}${attrs.replace(/\s+$/, '')}>`;
  svg = svg.replace(/^<svg\b[^>]*>/i, newRoot);
  changes.push('Set the SVG Tiny PS profile on the root element.');

  if (!/^<svg\b[^>]*>\s*<title\b/i.test(svg)) {
    if (/<title\b[\s\S]*?<\/title>/i.test(svg)) {
      // title exists elsewhere: move the first one to the top
      const t = svg.match(/<title\b[\s\S]*?<\/title>/i)![0];
      svg = svg.replace(t, '').replace(newRoot, `${newRoot}${t}`);
      changes.push('Moved the title to the top.');
    } else {
      svg = svg.replace(newRoot, `${newRoot}<title>${escapeXml(brandName || 'Logo')}</title>`);
      changes.push('Added a title with the brand name.');
    }
  }

  const bytes = Buffer.byteLength(svg, 'utf8');
  if (bytes > MAX_BIMI_SVG_BYTES) errors.push(`The logo is ${Math.ceil(bytes / 1024)} KB; BIMI allows 32 KB. Simplify its paths.`);

  return { ok: errors.length === 0, svg: errors.length === 0 ? svg : null, changes: [...new Set(changes)], errors };
}

// ─── 4. Record ───────────────────────────────────────────────────────────────

export interface BimiRecord { host: string; type: 'TXT'; value: string }

/** The exact DNS record to publish. `certificateUrl` is the hosted VMC/CMC PEM, if any. */
export function buildBimiRecord(input: { domain: string; logoUrl: string; certificateUrl?: string; selector?: string }): BimiRecord {
  const selector = input.selector ?? 'default';
  if (!isDomain(input.domain)) throw new Error('domain must be a domain name, such as acme.com');
  if (!SELECTOR_RE.test(selector)) throw new Error('selector may only hold letters, digits and hyphens');
  for (const [name, url] of [['logoUrl', input.logoUrl], ['certificateUrl', input.certificateUrl]] as const) {
    if (url !== undefined && !/^https:\/\/[^\s;]+$/i.test(url)) throw new Error(`${name} must be an https address`);
  }
  if (!/\.svg$/i.test(new URL(input.logoUrl).pathname)) throw new Error('logoUrl must point to an .svg file');
  return {
    host: `${selector}._bimi.${input.domain.toLowerCase()}`,
    type: 'TXT',
    value: `v=BIMI1; l=${input.logoUrl}; a=${input.certificateUrl ?? ''};`,
  };
}

export interface BimiRecordCheck { host: string; found: string | null; matches: boolean; problems: string[] }

/** Checks the published record against the one Kor Send gave. */
export async function checkBimiRecord(expected: BimiRecord, resolve: TxtResolver = defaultResolver): Promise<BimiRecordCheck> {
  const records = (await lookupTxt(expected.host, resolve)).filter((r) => /^v=BIMI1\b/i.test(r.trim()));
  const problems: string[] = [];
  if (records.length === 0) problems.push(`No BIMI record found at ${expected.host} yet. DNS changes can take a while to appear.`);
  if (records.length > 1) problems.push('There is more than one BIMI record at this host. Keep one.');
  const found = records[0] ?? null;
  let matches = false;
  if (found) {
    const want = parseTags(expected.value);
    const got = parseTags(found);
    matches = got.l === want.l && (got.a ?? '') === (want.a ?? '');
    if (got.l !== want.l) problems.push(`The l= address is "${got.l ?? ''}", expected "${want.l}".`);
    if ((got.a ?? '') !== (want.a ?? '')) problems.push(`The a= address is "${got.a ?? ''}", expected "${want.a ?? ''}".`);
  }
  return { host: expected.host, found, matches: matches && records.length === 1, problems };
}
