import type { LucideIcon } from 'lucide-react';
import {
  Mail, Send, Rocket, MessageSquare, Bell, ShoppingBag, Sparkles, Heart, Zap, Globe, Briefcase,
  GraduationCap, Utensils, Car, Music, Camera, Leaf, Star, Shield, Gamepad2, Building2, Stethoscope,
  Wallet, Code2,
} from 'lucide-react';
import { cn } from '@/coss/lib/utils';
import type { EmailApp } from '../types';

/**
 * App icons. An app either has a designed icon, picked from the presets below
 * (a glyph or its initials on Kornekt colours), or an uploaded logo of up to 50 KB.
 * The stored value only ever names preset ids, so nothing from the server is put
 * into styles as raw CSS.
 */
export type AppIconValue =
  | { kind: 'preset'; glyph: string; bg: string; fg: string }
  | { kind: 'upload'; data_url: string; mime: string; bytes: number };

export const ICON_MAX_BYTES = 50 * 1024;
export const ICON_TYPES = ['image/svg+xml', 'image/png', 'image/webp'] as const;

export const GLYPHS: Record<string, LucideIcon | null> = {
  initials: null, mail: Mail, send: Send, rocket: Rocket, chat: MessageSquare, bell: Bell,
  shop: ShoppingBag, sparkles: Sparkles, heart: Heart, zap: Zap, globe: Globe, work: Briefcase,
  school: GraduationCap, food: Utensils, ride: Car, music: Music, camera: Camera, leaf: Leaf,
  star: Star, shield: Shield, games: Gamepad2, company: Building2, health: Stethoscope,
  money: Wallet, code: Code2,
};

const K = { blue: '#5f7aed', lime: '#ccef5f', pink: '#e1478f', teal: '#45a5b5', ink: '#18181b', paper: '#fafafa' };

/** Backgrounds: single Kornekt colours, mixes of two, of three, and all four. */
export const BACKGROUNDS: Record<string, { label: string; css: string }> = {
  blue: { label: 'Blue', css: K.blue },
  lime: { label: 'Lime', css: K.lime },
  pink: { label: 'Pink', css: K.pink },
  teal: { label: 'Teal', css: K.teal },
  ink: { label: 'Ink', css: K.ink },
  paper: { label: 'Paper', css: K.paper },
  'blue-pink': { label: 'Blue and pink', css: `linear-gradient(135deg, ${K.blue}, ${K.pink})` },
  'lime-teal': { label: 'Lime and teal', css: `linear-gradient(135deg, ${K.lime}, ${K.teal})` },
  'teal-blue': { label: 'Teal and blue', css: `linear-gradient(135deg, ${K.teal}, ${K.blue})` },
  'pink-lime': { label: 'Pink and lime', css: `linear-gradient(135deg, ${K.pink}, ${K.lime})` },
  'blue-teal-lime': { label: 'Blue, teal and lime', css: `linear-gradient(135deg, ${K.blue}, ${K.teal}, ${K.lime})` },
  'pink-blue-teal': { label: 'Pink, blue and teal', css: `linear-gradient(135deg, ${K.pink}, ${K.blue}, ${K.teal})` },
  all: { label: 'All four', css: `conic-gradient(from 210deg, ${K.blue}, ${K.teal}, ${K.lime}, ${K.pink}, ${K.blue})` },
};

export const FOREGROUNDS: Record<string, { label: string; css: string }> = {
  white: { label: 'White', css: '#ffffff' },
  ink: { label: 'Ink', css: K.ink },
};

/** The colour that reads best on a background, for new presets. */
export function defaultFg(bg: string): string {
  return ['lime', 'paper', 'lime-teal', 'pink-lime'].includes(bg) ? 'ink' : 'white';
}

export function initialsOf(name: string): string {
  const words = name.trim().split(/[\s_-]+/).filter(Boolean);
  const two = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2);
  return two.toUpperCase();
}

/** A stable preset for apps that have no icon yet, so each app still looks different. */
export function fallbackIcon(name: string): AppIconValue {
  const keys = ['blue', 'teal', 'pink', 'blue-pink', 'teal-blue', 'blue-teal-lime'];
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const bg = keys[h % keys.length];
  return { kind: 'preset', glyph: 'initials', bg, fg: defaultFg(bg) };
}

export function iconOf(app: Pick<EmailApp, 'app_name'> & { icon?: AppIconValue | null }): AppIconValue {
  return app.icon ?? fallbackIcon(app.app_name);
}

const SIZES = { xs: 'size-5 rounded-md text-[9px]', sm: 'size-7 rounded-lg text-[11px]', md: 'size-9 rounded-xl text-xs', lg: 'size-14 rounded-2xl text-lg', xl: 'size-20 rounded-3xl text-2xl' };
const GLYPH_SIZES = { xs: 'size-3', sm: 'size-3.5', md: 'size-4.5', lg: 'size-7', xl: 'size-10' };

export function AppIcon({
  name, icon, size = 'sm', className,
}: { name: string; icon?: AppIconValue | null; size?: keyof typeof SIZES; className?: string }) {
  const v = icon ?? fallbackIcon(name);
  if (v.kind === 'upload' && /^data:image\/(svg\+xml|png|webp);base64,/.test(v.data_url)) {
    return (
      <span className={cn('relative inline-flex shrink-0 overflow-hidden bg-white ring-1 ring-black/8 dark:ring-white/10', SIZES[size], className)}>
        <img src={v.data_url} alt="" className="size-full object-contain" draggable={false} />
      </span>
    );
  }
  const p = v.kind === 'preset' ? v : fallbackIcon(name) as Extract<AppIconValue, { kind: 'preset' }>;
  const Glyph = GLYPHS[p.glyph] ?? null;
  return (
    <span
      aria-hidden
      className={cn('relative inline-flex shrink-0 items-center justify-center font-semibold tracking-tight shadow-[inset_0_1px_0_rgb(255_255_255/0.25)]', SIZES[size], className)}
      style={{ background: (BACKGROUNDS[p.bg] ?? BACKGROUNDS.blue).css, color: (FOREGROUNDS[p.fg] ?? FOREGROUNDS.white).css }}
    >
      {Glyph ? <Glyph className={GLYPH_SIZES[size]} strokeWidth={2.2} /> : initialsOf(name)}
    </span>
  );
}

/** Reads a picked file and checks it against the 50 KB and file type limits. */
export async function readIconFile(file: File): Promise<AppIconValue> {
  if (!(ICON_TYPES as readonly string[]).includes(file.type)) throw new Error('Use an SVG, PNG or WebP file.');
  if (file.size > ICON_MAX_BYTES) throw new Error(`That file is ${Math.ceil(file.size / 1024)} KB. The limit is 50 KB.`);
  if (file.type === 'image/svg+xml') {
    const text = await file.text();
    if (/<script|<foreignObject|\son\w+\s*=|href\s*=\s*["']?(?!#|data:image)/i.test(text)) {
      throw new Error('That SVG has scripts or outside links. Export a plain SVG and try again.');
    }
  }
  const data_url = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Could not read that file.'));
    r.readAsDataURL(file);
  });
  return { kind: 'upload', data_url, mime: file.type, bytes: file.size };
}
