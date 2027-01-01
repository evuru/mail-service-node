import crypto from 'crypto';
import type { IIconPreset } from '../../models/AppIcon';
import { validation } from '../errors';

export const MAX_ICON_BYTES = 50 * 1024;
export const SHAPES = ['circle', 'rounded', 'square', 'hexagon'] as const;
export const PALETTE = ['#5f7aed', '#45a5b5', '#e1478f', '#ccef5f', '#111111', '#f97316', '#10b981', '#8b5cf6', '#f5f5f4'];

/** Built-in glyphs, drawn on a 24x24 grid as stroked paths (our own drawings). */
export const GLYPHS: Record<string, string> = {
  mail: 'M3 6h18v12H3z M3 7l9 6 9-6',
  chat: 'M4 5h16v11H9l-5 4z',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4z M10 20h4',
  bolt: 'M13 2 5 14h6l-1 8 8-12h-6z',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  cart: 'M3 4h2l2.4 11h10.2L20 8H6.2 M9 20h.01 M17 20h.01',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M3 12h18 M12 3c3 3.3 3 14.7 0 18 M12 3c-3 3.3-3 14.7 0 18',
  rocket: 'M12 2c3 2 5 6 5 10l-2 4H9l-2-4c0-4 2-8 5-10z M9 16l-3 4 M15 16l3 4 M12 9h.01',
  code: 'M8 7l-5 5 5 5 M16 7l5 5-5 5',
  send: 'M3 11l18-8-8 18-2-8z',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  spark: 'M12 3v6 M12 15v6 M3 12h6 M15 12h6',
  leaf: 'M5 19c0-9 5-14 14-14 0 9-5 14-14 14z M5 19l8-8',
};

const HEX = /^#[0-9a-f]{6}$/i;

export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const s = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? 'K').slice(0, 2);
  return s.toUpperCase();
}

/** The icon every app has until someone picks one: its initials on a Kornekt colour. */
export function defaultPreset(appId: string, appName: string): IIconPreset {
  const n = parseInt(crypto.createHash('sha1').update(appId).digest('hex').slice(0, 6), 16);
  const bg = PALETTE[n % 4];
  return { shape: 'rounded', glyph: 'initials', text: initialsOf(appName), background: bg, background_to: null, foreground: bg === '#ccef5f' ? '#111111' : '#ffffff' };
}

export function parsePreset(v: unknown, appName: string): IIconPreset {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw validation('preset must be an object');
  const p = v as Record<string, unknown>;
  const shape = (p.shape ?? 'rounded') as IIconPreset['shape'];
  if (!SHAPES.includes(shape)) throw validation(`preset.shape must be one of ${SHAPES.join(', ')}`);
  const glyph = String(p.glyph ?? 'initials');
  if (glyph !== 'initials' && !GLYPHS[glyph]) throw validation(`preset.glyph must be "initials" or one of ${Object.keys(GLYPHS).join(', ')}`);
  const text = p.text === undefined ? initialsOf(appName) : String(p.text);
  if (glyph === 'initials' && !/^[\p{L}\p{N}]{1,2}$/u.test(text)) throw validation('preset.text must be 1 or 2 letters or numbers');
  for (const f of ['background', 'foreground'] as const) if (p[f] !== undefined && (typeof p[f] !== 'string' || !HEX.test(p[f] as string))) throw validation(`preset.${f} must be a colour like #5f7aed`);
  if (p.background_to !== undefined && p.background_to !== null && (typeof p.background_to !== 'string' || !HEX.test(p.background_to))) throw validation('preset.background_to must be a colour like #45a5b5');
  return {
    shape, glyph, text: glyph === 'initials' ? text.toUpperCase() : '',
    background: ((p.background as string) ?? '#5f7aed').toLowerCase(),
    background_to: (p.background_to as string | undefined)?.toLowerCase() ?? null,
    foreground: ((p.foreground as string) ?? '#ffffff').toLowerCase(),
  };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Draws a preset as a 128x128 SVG. */
export function renderPreset(p: IIconPreset): string {
  const fill = p.background_to ? 'url(#g)' : p.background;
  const bg = {
    circle: `<circle cx="64" cy="64" r="64" fill="${fill}"/>`,
    rounded: `<rect width="128" height="128" rx="28" fill="${fill}"/>`,
    square: `<rect width="128" height="128" fill="${fill}"/>`,
    hexagon: `<path d="M64 2 118 33v62L64 126 10 95V33z" fill="${fill}"/>`,
  }[p.shape];
  const grad = p.background_to ? `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.background}"/><stop offset="1" stop-color="${p.background_to}"/></linearGradient></defs>` : '';
  const mark = p.glyph === 'initials'
    ? `<text x="64" y="64" dy=".35em" text-anchor="middle" font-family="Inter,Segoe UI,Helvetica,Arial,sans-serif" font-weight="600" font-size="${p.text.length > 1 ? 52 : 64}" fill="${p.foreground}">${esc(p.text)}</text>`
    : `<g transform="translate(28 28) scale(3)" fill="none" stroke="${p.foreground}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${GLYPHS[p.glyph]}"/></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">${grad}${bg}${mark}</svg>`;
}

// ─── Uploads ─────────────────────────────────────────────────────────────────

const FORBIDDEN_SVG = [
  /<script/i, /\son[a-z]+\s*=/i, /javascript:/i, /<foreignObject/i, /<!DOCTYPE/i, /<!ENTITY/i,
  /<iframe/i, /<embed/i, /<object/i, /<(?:set|animate)\b[^>]*\bhref/i,
  /\b(?:xlink:)?href\s*=\s*["']\s*(?!#)/i, /url\(\s*["']?\s*(?!#)/i, /@import/i,
];

/** Checks an uploaded logo. SVGs with anything active or external are refused, not cleaned. */
export function checkUpload(contentType: string, data: Buffer): string {
  if (data.length === 0) throw validation('The logo file is empty');
  if (data.length > MAX_ICON_BYTES) throw validation(`The logo is ${Math.ceil(data.length / 1024)} KB. The limit is 50 KB.`);
  const head = data.subarray(0, 16);
  if (contentType === 'image/png') {
    if (head.toString('hex', 0, 8) !== '89504e470d0a1a0a') throw validation('That file is not a PNG');
    const w = data.readUInt32BE(16); const h = data.readUInt32BE(20);
    if (w > 1024 || h > 1024) throw validation('The PNG can be at most 1024 x 1024 pixels');
    return contentType;
  }
  if (contentType === 'image/webp') {
    if (head.toString('ascii', 0, 4) !== 'RIFF' || head.toString('ascii', 8, 12) !== 'WEBP') throw validation('That file is not a WebP image');
    return contentType;
  }
  if (contentType === 'image/jpeg') {
    if (head.toString('hex', 0, 3) !== 'ffd8ff') throw validation('That file is not a JPEG');
    return contentType;
  }
  if (contentType === 'image/svg+xml') {
    const text = data.toString('utf8');
    if (!/<svg[\s>]/i.test(text)) throw validation('That file is not an SVG');
    const bad = FORBIDDEN_SVG.find((re) => re.test(text));
    if (bad) throw validation('The SVG has scripts, event handlers, links or outside files. Export a plain SVG and upload it again.');
    return contentType;
  }
  throw validation('content_type must be image/svg+xml, image/png, image/webp or image/jpeg');
}

export const etagOf = (data: Buffer | string) => crypto.createHash('sha1').update(data).digest('hex').slice(0, 16);
