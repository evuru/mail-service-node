import { channels, mix, readableOn, textOn } from './color';

/** Kornekt brand colours, from the Kornekt logo. */
export const KORNEKT = {
  lime: { name: 'Lime', hex: '#ccef5f' },
  teal: { name: 'Teal', hex: '#45a5b5' },
  pink: { name: 'Pink', hex: '#e1478f' },
  blue: { name: 'Blue', hex: '#5f7aed' },
} as const;

export type BrandKey = keyof typeof KORNEKT;
export const BRAND_KEYS: BrandKey[] = ['lime', 'teal', 'pink', 'blue'];

export type ThemeFamily = 'single' | 'pair' | 'trio' | 'all';

export interface KorTheme {
  id: string;            // e.g. "teal-pink"
  name: string;          // e.g. "Teal + Pink"
  family: ThemeFamily;
  colors: BrandKey[];    // 1–4 brand colours, primary first
}

function combos(keys: BrandKey[], n: number): BrandKey[][] {
  if (n === 0) return [[]];
  const out: BrandKey[][] = [];
  keys.forEach((k, i) => combos(keys.slice(i + 1), n - 1).forEach((rest) => out.push([k, ...rest])));
  return out;
}

const make = (colors: BrandKey[], family: ThemeFamily): KorTheme => ({
  id: colors.join('-'),
  name: colors.map((c) => KORNEKT[c].name).join(' + '),
  family,
  colors,
});

/** All 15 themes: 4 single, 6 pairs, 4 trios, and Kornekt (all four). */
export const THEMES: KorTheme[] = [
  { id: 'kornekt', name: 'Kornekt', family: 'all', colors: ['blue', 'lime', 'pink', 'teal'] },
  ...BRAND_KEYS.map((k) => make([k], 'single')),
  ...combos(BRAND_KEYS, 2).map((c) => make(c, 'pair')),
  ...combos(BRAND_KEYS, 3).map((c) => make(c, 'trio')),
];

export const DEFAULT_THEME_ID = 'kornekt';

export function getTheme(id: string | null | undefined): KorTheme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

// Neutral surfaces in the coss ui spirit: zinc-like greys, hairline borders.
const NEUTRAL = {
  light: { bg: '#ffffff', fg: '#09090b', muted: '#f4f4f5', mutedFg: '#71717a', border: '#e4e4e7', card: '#ffffff', subtle: '#fafafa' },
  dark:  { bg: '#09090b', fg: '#fafafa', muted: '#18181b', mutedFg: '#a1a1aa', border: '#27272a', card: '#0f0f12', subtle: '#0c0c0e' },
};

/**
 * CSS variables for a theme in one mode. Values are "R G B" channels so Tailwind
 * alpha modifiers work (e.g. bg-kor-primary/10).
 */
export function themeVars(theme: KorTheme, mode: 'light' | 'dark'): Record<string, string> {
  const n = NEUTRAL[mode];
  const hexes = theme.colors.map((c) => KORNEKT[c].hex);
  const [c1, c2 = c1, c3 = c2, c4 = c3] = hexes;

  // Fills keep the true brand colour; text on it is whichever of near-black/white reads better.
  const primary = c1;
  const accent = c2;
  // Text-coloured uses (links, icons on white) are darkened until they pass 4.5:1 on the page.
  const primaryText = mode === 'light' ? readableOn(c1, n.bg) : readableOn(c1, n.bg, 4.5, '#ffffff');
  const accentText = mode === 'light' ? readableOn(c2, n.bg) : readableOn(c2, n.bg, 4.5, '#ffffff');

  const stops = hexes.length === 1 ? [c1, mix(c1, mode === 'light' ? '#ffffff' : '#000000', 0.35)] : hexes;
  const gradient = `linear-gradient(135deg, ${stops.map((h, i) => `${h} ${Math.round((i / (stops.length - 1)) * 100)}%`).join(', ')})`;

  // Gradient for text: each stop darkened (light mode) or lightened (dark mode) to stay readable.
  const textStops = stops.map((h) => (mode === 'light' ? readableOn(h, n.bg, 3) : readableOn(h, n.bg, 3, '#ffffff')));
  const gradientText = `linear-gradient(135deg, ${textStops.map((h, i) => `${h} ${Math.round((i / (textStops.length - 1)) * 100)}%`).join(', ')})`;

  // Same stops with the first repeated at the end, so it can slide across text with no seam.
  const loopStops = [...textStops, textStops[0]];
  const gradientTextLoop = `linear-gradient(90deg, ${loopStops.map((h, i) => `${h} ${Math.round((i / (loopStops.length - 1)) * 100)}%`).join(', ')})`;

  // A fixed primary ramp (50 to 900) for the signed-in app, where Tailwind's brand-* classes
  // are used with light and dark variants. 600 is always readable as text on white.
  const p600 = readableOn(c1, '#ffffff', 4.5);
  const ramp: Record<string, string> = {
    50: mix(c1, '#ffffff', 0.92), 100: mix(c1, '#ffffff', 0.84), 200: mix(c1, '#ffffff', 0.68), 300: mix(c1, '#ffffff', 0.46),
    400: mix(c1, '#ffffff', 0.2), 500: c1, 600: p600, 700: mix(p600, '#000000', 0.16), 800: mix(p600, '#000000', 0.32), 900: mix(p600, '#000000', 0.48),
  };
  const rampVars = Object.fromEntries(Object.entries(ramp).map(([k, v]) => [`--kor-p-${k}`, channels(v)]));

  return {
    ...rampVars,
    '--kor-gradient-text': gradientText,
    '--kor-gradient-text-loop': gradientTextLoop,
    '--kor-bg': channels(n.bg),
    '--kor-fg': channels(n.fg),
    '--kor-card': channels(n.card),
    '--kor-subtle': channels(n.subtle),
    '--kor-muted': channels(n.muted),
    '--kor-muted-fg': channels(n.mutedFg),
    '--kor-border': channels(n.border),
    '--kor-primary': channels(primary),
    '--kor-primary-fg': channels(textOn(primary)),
    '--kor-primary-text': channels(primaryText),
    '--kor-accent': channels(accent),
    '--kor-accent-fg': channels(textOn(accent)),
    '--kor-accent-text': channels(accentText),
    '--kor-ring': channels(primary),
    '--kor-brand-1': channels(c1),
    '--kor-brand-2': channels(c2),
    '--kor-brand-3': channels(c3),
    '--kor-brand-4': channels(c4),
    // Mark (logo dots): the Kornekt theme keeps the K's own placement so the morph lands
    // each colour where its pill was; other themes use the theme colours in order.
    ...markVars(theme, [c1, c2, c3, c4]),
    '--kor-gradient': gradient,
    '--kor-glow': `radial-gradient(60% 60% at 50% 0%, ${c1}${mode === 'light' ? '26' : '33'} 0%, transparent 70%)`,
  };
}

function markVars(theme: KorTheme, slots: string[]): Record<string, string> {
  const hexes = theme.id === 'kornekt'
    ? [KORNEKT.lime.hex, KORNEKT.teal.hex, KORNEKT.pink.hex, KORNEKT.blue.hex]
    : slots;
  return Object.fromEntries(hexes.map((h, i) => [`--kor-mark-${i + 1}`, channels(h)]));
}
