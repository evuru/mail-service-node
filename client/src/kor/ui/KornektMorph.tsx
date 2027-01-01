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
/** A rounded rectangle along a centre line: covers pills (rx = w/2), dots and squares. */
interface Shape { c: Pt; len: number; w: number; angle: number; rx: number }

const VIEWBOX = '300 300 910 910';
const U = 910 / 24;           // one unit of the 24-unit mark grid
const DOT_W = 9 * U;          // dots are 9 units wide
const SQUARE_RX = 2.5 * U;    // the two square dots keep rx 2.5 of 24, like the original mark

/** A pill from cap centre a to cap centre b, width w. */
function pill(a: Pt, b: Pt, w: number): Shape {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  return { c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], len: Math.hypot(dx, dy) + w, w, angle: (Math.atan2(dy, dx) * 180) / Math.PI, rx: w / 2 };
}

// K, traced from the 1512 px Kornekt logo
export const K_SHAPES = {
  lime: pill([525, 500], [525, 1010], 350),
  pink: pill([525, 500], [525, 1010], 350), // same column, clipped below the "/" arm
  blue: pill([760, 760], [990, 1010], 350),
  teal: pill([760, 760], [990, 500], 350),
};

// Mark: squares top left and bottom right, circles top right and bottom left
const at = (v: number) => 300 + v * U;
const dot = (x: number, y: number, square: boolean, angle: number): Shape =>
  ({ c: [at(x), at(y)], len: DOT_W, w: DOT_W, angle, rx: square ? SQUARE_RX : DOT_W / 2 });
export const DOT_SHAPES: Record<keyof typeof K_SHAPES, Shape> = {
  lime: dot(6.5, 6.5, true, 90),
  teal: dot(17.5, 6.5, false, 0),
  pink: dot(6.5, 17.5, false, 90),
  blue: dot(17.5, 17.5, true, 0),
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

function apply(el: SVGRectElement, s: Shape, rgb: [number, number, number], opacity: number) {
  el.setAttribute('x', (s.c[0] - s.len / 2).toFixed(2));
  el.setAttribute('y', (s.c[1] - s.w / 2).toFixed(2));
  el.setAttribute('width', s.len.toFixed(2));
  el.setAttribute('height', s.w.toFixed(2));
  el.setAttribute('rx', s.rx.toFixed(2));
  el.setAttribute('transform', `rotate(${s.angle.toFixed(2)} ${s.c[0].toFixed(2)} ${s.c[1].toFixed(2)})`);
  el.setAttribute('fill', `rgb(${rgb.map(Math.round).join(' ')})`);
  el.setAttribute('fill-opacity', String(opacity));
}

function cssChannels(el: Element, name: string, fallback: string): [number, number, number] {
  const v = getComputedStyle(el).getPropertyValue(name).trim();
  const parts = v.split(/\s+/).map(Number);
  return parts.length === 3 && parts.every((x) => !Number.isNaN(x)) ? (parts as [number, number, number]) : hexToRgb(fallback);
}

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export interface MorphHandle { play: () => void }

/** How long each form rests, in ms, as [shortest, longest]. A fresh value is picked every loop. */
export interface MorphCycle { k: [number, number]; dots: [number, number] }

const pick = ([lo, hi]: [number, number]) => lo + Math.random() * Math.max(0, hi - lo);

/**
 * Animated Kor Send mark. With `autoplay` it starts as the Kornekt K and morphs into
 * the four dots; with `loop` (ms) it goes back to the K and morphs again on that interval.
 * With `cycle` it rests as the K, morphs into the dots, rests as the dots, morphs back,
 * and repeats, with each rest drawn from the ranges given; it pauses while the tab is hidden.
 * `play()` runs it on demand, for example on hover.
 * Under prefers-reduced-motion it shows the dots and never moves.
 */
export const KornektMorph = forwardRef<MorphHandle, {
  className?: string; autoplay?: boolean; loop?: number; cycle?: MorphCycle; state?: 'k' | 'dots'; duration?: number; delay?: number; title?: string;
}>(({ className, autoplay = false, loop, cycle, state = 'dots', duration = 1100, delay = 350, title }, ref) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const lines = useRef<Array<SVGRectElement | null>>([]);
  const clip = useRef<SVGPolygonElement>(null);
  const raf = useRef<number | undefined>(undefined);
  const rest = useRef(state === 'k' ? 0 : 1);
  const runToken = useRef(0);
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
        c: [lerp(k.c[0], d.c[0], local), lerp(k.c[1], d.c[1], local)],
        len: lerp(k.len, d.len, local),
        w: lerp(k.w, d.w, local),
        angle: lerp(k.angle, d.angle, local),
        rx: lerp(k.rx, d.rx, local),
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

  // Runs t from `from` to `to`; resolves when done or when a newer run starts.
  const run = useCallback((from: number, to: number, ms: number, wait = 0) => new Promise<void>((resolve) => {
    if (raf.current) cancelAnimationFrame(raf.current);
    const token = ++runToken.current;
    const start = performance.now() + wait;
    const step = (now: number) => {
      if (token !== runToken.current) { resolve(); return; }
      const p = Math.min(1, Math.max(0, (now - start) / ms));
      rest.current = lerp(from, to, p);
      draw(rest.current);
      if (p < 1) raf.current = requestAnimationFrame(step);
      else { raf.current = undefined; resolve(); }
    };
    raf.current = requestAnimationFrame(step);
  }), [draw]);

  /** Morph to the dots; from the dots it goes back to the K first, then forward again. */
  const play = useCallback(async () => {
    if (prefersReducedMotion()) { rest.current = 1; draw(1); return; }
    const token = runToken.current + 1;
    if (rest.current > 0.5) {
      await run(rest.current, 0, duration * 0.8);
      if (runToken.current !== token) return;
      await run(0, 1, duration, delay + 250);
    } else {
      await run(rest.current, 1, duration, delay);
    }
  }, [draw, run, duration, delay]);

  useImperativeHandle(ref, () => ({ play }), [play]);

  // Cycle mode: K rests, morphs to dots, dots rest, morphs back, again and again.
  const cycleK0 = cycle?.k[0]; const cycleK1 = cycle?.k[1];
  const cycleD0 = cycle?.dots[0]; const cycleD1 = cycle?.dots[1];
  useEffect(() => {
    if (cycleK0 === undefined || cycleK1 === undefined || cycleD0 === undefined || cycleD1 === undefined) return;
    if (prefersReducedMotion()) { rest.current = 1; draw(1); return; }
    let alive = true;
    let timer: number | undefined;
    let wake: (() => void) | undefined;
    // Waits ms of visible time; a hidden tab pauses the clock.
    const rest_ = (ms: number) => new Promise<void>((resolve) => {
      let left = ms;
      let since = performance.now();
      const tick = () => {
        if (!alive) { resolve(); return; }
        if (document.hidden) { since = performance.now(); timer = window.setTimeout(tick, 250); return; }
        const now = performance.now();
        left -= now - since; since = now;
        if (left <= 0) resolve(); else timer = window.setTimeout(tick, Math.min(left, 250));
      };
      wake = resolve;
      timer = window.setTimeout(tick, Math.min(left, 250));
    });
    (async () => {
      rest.current = 0; draw(0);
      while (alive) {
        await rest_(pick([cycleK0, cycleK1]));
        if (!alive) break;
        await run(0, 1, duration);
        if (!alive) break;
        await rest_(pick([cycleD0, cycleD1]));
        if (!alive) break;
        await run(1, 0, duration);
      }
    })();
    return () => {
      alive = false;
      wake?.();
      if (timer) window.clearTimeout(timer);
      runToken.current++;
      if (raf.current) cancelAnimationFrame(raf.current);
    };
  }, [cycleK0, cycleK1, cycleD0, cycleD1, duration, run, draw]);

  useEffect(() => {
    if (cycleK0 !== undefined) return; // the cycle effect above drives it
    rest.current = state === 'k' && !prefersReducedMotion() ? 0 : 1;
    draw(rest.current);
    if (autoplay) { rest.current = 0; draw(0); play(); }
    let timer: number | undefined;
    if (loop && !prefersReducedMotion()) {
      timer = window.setInterval(() => { if (!document.hidden) play(); }, loop);
    }
    return () => {
      runToken.current++;
      if (raf.current) cancelAnimationFrame(raf.current);
      if (timer) window.clearInterval(timer);
    };
  }, [autoplay, loop, state, play, draw, cycleK0]);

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
      {ORDER.map(({ key }, i) => (
        <g key={key} clipPath={key === 'pink' ? `url(#${clipId})` : undefined}>
          <rect ref={(el) => { lines.current[i] = el; }} />
        </g>
      ))}
    </svg>
  );
});
KornektMorph.displayName = 'KornektMorph';
