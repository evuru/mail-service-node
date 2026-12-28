import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useRef } from 'react';
import { KORNEKT } from '../themes';
import { hexToRgb } from '../color';
import { cn } from './cn';

/**
 * The Kornekt K, traced from the Kornekt logo as four pills, and the Kor Send mark
 * (four dots). Both live in one coordinate space (viewBox 300 300 910 910), so each
 * pill can morph into its dot: lime → top left, teal → top right, pink → bottom left,
 * blue → bottom right.
 */

type Pt = [number, number];
interface Shape { a: Pt; b: Pt; w: number }

const VIEWBOX = '300 300 910 910';
const DOT_W = 341; // 9 of 24 units

// K, traced from the 1512 px Kornekt logo
export const K_SHAPES: Record<'lime' | 'teal' | 'pink' | 'blue', Shape> = {
  lime: { a: [525, 500], b: [525, 1010], w: 350 },
  pink: { a: [525, 500], b: [525, 1010], w: 350 }, // same column, clipped below the "/" arm
  blue: { a: [760, 760], b: [990, 1010], w: 350 },
  teal: { a: [990, 500], b: [760, 760], w: 350 },
};

// Four dots of the Kor Send mark (24-unit grid: centres at 6.5 and 17.5)
const u = (v: number) => 300 + (v * 910) / 24;
export const DOT_SHAPES: Record<keyof typeof K_SHAPES, Shape> = {
  lime: { a: [u(6.5), u(6.5)], b: [u(6.5), u(6.5)], w: DOT_W },
  teal: { a: [u(17.5), u(6.5)], b: [u(17.5), u(6.5)], w: DOT_W },
  pink: { a: [u(6.5), u(17.5)], b: [u(6.5), u(17.5)], w: DOT_W },
  blue: { a: [u(17.5), u(17.5)], b: [u(17.5), u(17.5)], w: DOT_W },
};

// Drawing order and the mark colour slot each pill becomes
const ORDER: Array<{ key: keyof typeof K_SHAPES; slot: 1 | 2 | 3 | 4; opacity: number }> = [
  { key: 'lime', slot: 1, opacity: 1 },
  { key: 'blue', slot: 4, opacity: 1 },
  { key: 'pink', slot: 3, opacity: 1 },
  { key: 'teal', slot: 2, opacity: 0.85 },
];

// The pink pill is the lower part of the column, below the upper edge of the "/" arm.
const PINK_CLIP = '1258,-39 -90,1439 -90,1600 1600,1600 1600,-39';

const lerp = (x: number, y: number, t: number) => x + (y - x) * t;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
// A zero-length round-capped line draws as a dot; keep a hair of length for every renderer.
const nudge = (s: Shape): Shape => (s.a[0] === s.b[0] && s.a[1] === s.b[1] ? { ...s, b: [s.b[0] + 0.01, s.b[1]] } : s);

function apply(el: SVGLineElement, s: Shape, rgb: [number, number, number], opacity: number) {
  const n = nudge(s);
  el.setAttribute('x1', String(n.a[0]));
  el.setAttribute('y1', String(n.a[1]));
  el.setAttribute('x2', String(n.b[0]));
  el.setAttribute('y2', String(n.b[1]));
  el.setAttribute('stroke-width', String(n.w));
  el.setAttribute('stroke', `rgb(${rgb.map(Math.round).join(' ')})`);
  el.setAttribute('stroke-opacity', String(opacity));
}

function cssChannels(el: Element, name: string, fallback: string): [number, number, number] {
  const v = getComputedStyle(el).getPropertyValue(name).trim();
  const parts = v.split(/\s+/).map(Number);
  return parts.length === 3 && parts.every((x) => !Number.isNaN(x)) ? (parts as [number, number, number]) : hexToRgb(fallback);
}

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export interface MorphHandle { play: () => void }

/**
 * Animated Kor Send mark. With `autoplay` it starts as the Kornekt K and morphs into
 * the four dots; `play()` (or hovering the parent and calling it) runs it again.
 * Under prefers-reduced-motion it always shows the dots.
 */
export const KornektMorph = forwardRef<MorphHandle, {
  className?: string; autoplay?: boolean; state?: 'k' | 'dots'; duration?: number; delay?: number; title?: string;
}>(({ className, autoplay = false, state = 'dots', duration = 1100, delay = 350, title }, ref) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const lines = useRef<Array<SVGLineElement | null>>([]);
  const clip = useRef<SVGPolygonElement>(null);
  const raf = useRef<number>();
  const rest = useRef(state === 'k' ? 0 : 1);
  const clipId = `kor-pink-clip-${useId().replace(/:/g, '')}`;

  const colours = useCallback(() => {
    const svg = svgRef.current!;
    return ORDER.map(({ key, slot }) => ({
      from: hexToRgb(KORNEKT[key].hex),
      to: cssChannels(svg, `--kor-mark-${slot}`, KORNEKT[key].hex),
    }));
  }, []);

  const draw = useCallback((t: number) => {
    const cs = colours();
    ORDER.forEach(({ key, opacity }, i) => {
      const el = lines.current[i];
      if (!el) return;
      // stagger: each pill starts a little later than the one before
      const local = ease(Math.min(1, Math.max(0, (t - i * 0.08) / 0.76)));
      const k = K_SHAPES[key];
      const d = DOT_SHAPES[key];
      const s: Shape = {
        a: [lerp(k.a[0], d.a[0], local), lerp(k.a[1], d.a[1], local)],
        b: [lerp(k.b[0], d.b[0], local), lerp(k.b[1], d.b[1], local)],
        w: lerp(k.w, d.w, local),
      };
      const c = cs[i];
      const rgb: [number, number, number] = [0, 1, 2].map((j) => lerp(c.from[j], c.to[j], local)) as [number, number, number];
      apply(el, s, rgb, lerp(opacity, 1, local));
      // The pink pill's clip edge slides away (up and left, along its normal) so the dot ends whole.
      if (key === 'pink' && clip.current) {
        const off = local * 260;
        clip.current.setAttribute('transform', `translate(${(-0.739 * off).toFixed(1)} ${(-0.674 * off).toFixed(1)})`);
      }
    });
  }, [colours]);

  const play = useCallback(() => {
    if (raf.current) cancelAnimationFrame(raf.current);
    rest.current = 1;
    if (prefersReducedMotion()) { draw(1); return; }
    draw(0);
    const start = performance.now() + delay;
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      draw(t);
      raf.current = t < 1 ? requestAnimationFrame(step) : undefined;
    };
    raf.current = requestAnimationFrame(step);
  }, [draw, duration, delay]);

  useImperativeHandle(ref, () => ({ play }), [play]);

  useEffect(() => {
    rest.current = state === 'k' && !prefersReducedMotion() ? 0 : 1;
    if (autoplay) play();
    else draw(rest.current);
    return () => { if (raf.current) cancelAnimationFrame(raf.current); };
  }, [autoplay, state, play, draw]);

  // Theme changes move the dot colours: redraw the resting state.
  useEffect(() => {
    const root = svgRef.current?.closest('.kor');
    if (!root) return;
    const obs = new MutationObserver(() => { if (!raf.current) draw(rest.current); });
    obs.observe(root, { attributes: true, attributeFilter: ['style'] });
    return () => obs.disconnect();
  }, [draw]);

  return (
    <svg ref={svgRef} viewBox={VIEWBOX} className={cn('overflow-visible', /\bsize-/.test(className ?? '') ? undefined : 'size-6', className)} role={title ? 'img' : undefined} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      <defs>
        <clipPath id={clipId}><polygon ref={clip} points={PINK_CLIP} /></clipPath>
      </defs>
      <g fill="none" strokeLinecap="round">
        {ORDER.map(({ key }, i) => (
          <line key={key} ref={(el) => { lines.current[i] = el; }} clipPath={key === 'pink' ? `url(#${clipId})` : undefined} />
        ))}
      </g>
    </svg>
  );
});
KornektMorph.displayName = 'KornektMorph';
