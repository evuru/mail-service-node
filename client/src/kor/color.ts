// Small colour helpers used to derive readable shades from the Kornekt brand colours.

export type Rgb = [number, number, number];

export function hexToRgb(hex: string): Rgb {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}

export function rgbToHex([r, g, b]: Rgb): string {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

/** "R G B" channels for Tailwind's `rgb(var(--x) / <alpha-value>)` form. */
export function channels(hex: string): string {
  return hexToRgb(hex).join(' ');
}

export function mix(a: string, b: string, t: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * t) as Rgb);
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Darken (or lighten) `hex` towards `toward` until it reaches `min` contrast against `bg`. */
export function readableOn(hex: string, bg: string, min = 4.5, toward = '#000000'): string {
  let t = 0;
  let out = hex;
  while (contrast(out, bg) < min && t < 1) {
    t += 0.04;
    out = mix(hex, toward, t);
  }
  return out;
}

/** Near-black or white, whichever reads better on `bg`. */
export function textOn(bg: string, dark = '#0a0a0b', light = '#ffffff'): string {
  return contrast(bg, dark) >= contrast(bg, light) ? dark : light;
}
