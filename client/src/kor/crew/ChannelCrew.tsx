import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { cn } from '../ui/cn';
import { useReducedMotion } from '../motion';
import './ChannelCrew.css';

/**
 * The channel crew: little stick people whose bodies are the channels Kor Send
 * delivers to. They live along the bottom of the hero, wander, sit, nap and
 * play-fight. Now and then an alarm goes off: someone is sending a message. The
 * awake ones line up, the message lands on one, two or all of them, and each one
 * called says where it is going, walks or runs to a rocket, salutes or waves,
 * and flies off. Later they come home, landing cleanly or crashing, and wipe off
 * the sweat or the dust.
 *
 * It is decoration only: aria-hidden, no pointer events, clipped to its own strip,
 * paused while the tab is hidden or the strip is off screen, and still for people
 * who ask for reduced motion.
 */

type Kind = 'mail' | 'sms' | 'whatsapp' | 'telegram' | 'kornekt';
type Pose =
  | 'stand' | 'walk' | 'run' | 'sit' | 'sleep' | 'wave' | 'salute' | 'fight' | 'alert' | 'hold'
  | 'wipe' | 'dust' | 'tumble' | 'rocket' | 'ignite' | 'landing' | 'crash';
type Busy = 'idle' | 'fight' | 'mission' | 'flying';

interface Char {
  id: number; kind: Kind; x: number; y: number; rot: number; dir: 1 | -1; pose: Pose;
  tx: string; busy: Busy; say?: string;
}
interface Packet { id: number; kind: Kind; from: number; to: number; go: boolean }
interface Parked { id: number; kind: Kind; x: number }
interface Burst { id: number; x: number; big: boolean }

const KIND_COLOUR: Record<Kind, string> = {
  mail: 'rgb(var(--kor-mark-4))',
  sms: 'rgb(var(--kor-mark-3))',
  whatsapp: '#25b866',
  telegram: '#2aa3e0',
  kornekt: 'rgb(var(--kor-mark-1))',
};

const CITIES = ['New York!', 'Lagos!', 'London!', 'Tokyo!', 'Nairobi!', 'Accra!', 'Dubai!', 'São Paulo!', 'Paris!', 'Toronto!', 'Abuja!', 'Berlin!'];

const LINEUP_X0 = 86;
const LINEUP_GAP = 46;
const BEACON_X = 26;
const FLY_Y = -300;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pickOne = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function rosterFor(width: number): Kind[] {
  if (width < 520) return ['mail', 'sms', 'whatsapp', 'kornekt'];
  if (width < 900) return ['mail', 'sms', 'whatsapp', 'telegram', 'kornekt', 'mail'];
  return ['mail', 'sms', 'whatsapp', 'telegram', 'kornekt', 'mail', 'sms', 'kornekt'];
}

export function ChannelCrew({ className }: { className?: string }) {
  const reduced = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [, setVersion] = useState(0);
  const chars = useRef<Char[]>([]);
  const els = useRef(new Map<number, HTMLDivElement>());
  const packets = useRef<Packet[]>([]);
  const parked = useRef<Parked[]>([]);
  const bursts = useRef<Burst[]>([]);
  const clouds = useRef<Array<{ id: number; x: number }>>([]);
  const [alarm, setAlarm] = useState(false);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const alive = useRef(true);
  const charTimers = useRef(new Map<number, number>());
  const timers = useRef(new Set<number>());
  const uid = useRef(1000);
  const widthRef = useRef(0);

  const commit = useCallback(() => setVersion((v) => v + 1), []);
  const get = (id: number) => chars.current.find((c) => c.id === id)!;
  const update = useCallback((id: number, patch: Partial<Char>) => {
    chars.current = chars.current.map((c) => (c.id === id ? { ...c, ...patch } : c));
    commit();
  }, [commit]);
  const minX = () => 70;
  const maxX = () => Math.max(120, widthRef.current - 36);

  // ─── timers ─────────────────────────────────────────────────────────────
  const after = (ms: number, fn: () => void) => {
    const t = window.setTimeout(() => { timers.current.delete(t); if (alive.current) fn(); }, ms);
    timers.current.add(t);
  };
  const charLater = (id: number, ms: number, fn: () => void) => {
    const prev = charTimers.current.get(id);
    if (prev) window.clearTimeout(prev);
    charTimers.current.set(id, window.setTimeout(() => { charTimers.current.delete(id); if (alive.current) fn(); }, ms));
  };
  const clearChar = (id: number) => {
    const prev = charTimers.current.get(id);
    if (prev) window.clearTimeout(prev);
    charTimers.current.delete(id);
  };
  const nextFrame = (fn: () => void) => requestAnimationFrame(() => requestAnimationFrame(() => { if (alive.current) fn(); }));

  /** Where a character really is right now (it may be mid-walk). */
  const freeze = (id: number) => {
    const el = els.current.get(id);
    if (!el) return;
    const m = new DOMMatrix(getComputedStyle(el).transform);
    update(id, { x: m.m41 + 23, tx: 'none' });
  };

  // ─── moves ──────────────────────────────────────────────────────────────
  const walkTo = (id: number, x: number, speed: number, then?: () => void, run = false) => {
    const c = get(id);
    const tx = clamp(x, minX(), maxX());
    const dist = Math.abs(tx - c.x);
    const dur = clamp((dist / speed) * 1000, 250, 7000);
    update(id, { pose: run ? 'run' : 'walk', dir: tx >= c.x ? 1 : -1, x: tx, tx: `transform ${dur}ms linear` });
    charLater(id, dur, () => { update(id, { pose: 'stand' }); then?.(); });
    return dur;
  };

  const idle = (id: number) => {
    const c = get(id);
    if (!c || c.busy !== 'idle') return;
    if (pausedRef.current) { charLater(id, 1200, () => idle(id)); return; }
    const back = (ms: number) => charLater(id, ms, () => { update(id, { pose: 'stand' }); charLater(id, rand(500, 1500), () => idle(id)); });
    const r = Math.random();
    if (r < 0.34) {
      walkTo(id, rand(minX(), maxX()), rand(40, 60), () => charLater(id, rand(600, 2000), () => idle(id)));
    } else if (r < 0.5) {
      update(id, { pose: 'stand' }); back(rand(1800, 3500));
    } else if (r < 0.65) {
      update(id, { pose: 'sit' }); back(rand(4000, 8000));
    } else if (r < 0.78) {
      update(id, { pose: 'sleep' }); back(rand(7000, 14000));
    } else if (r < 0.86) {
      update(id, { pose: 'wave' }); back(1600);
    } else if (r < 0.92) {
      update(id, { pose: 'salute' }); back(1200);
    } else {
      startFight(id) || walkTo(id, rand(minX(), maxX()), 50, () => charLater(id, 800, () => idle(id)));
    }
  };

  const startFight = (id: number) => {
    const c = get(id);
    const partner = chars.current
      .filter((o) => o.id !== id && o.busy === 'idle' && o.pose !== 'sleep' && Math.abs(o.x - c.x) < 280)
      .sort((a, b) => Math.abs(a.x - c.x) - Math.abs(b.x - c.x))[0];
    if (!partner) return false;
    clearChar(partner.id); freeze(partner.id);
    update(id, { busy: 'fight', pose: 'stand' });
    update(partner.id, { busy: 'fight' });
    const side = partner.x >= c.x ? 1 : -1;
    update(id, { dir: side as 1 | -1 });
    walkTo(partner.id, c.x + side * 30, 70, () => {
      if (get(id).busy !== 'fight' || get(partner.id).busy !== 'fight') return;
      update(partner.id, { dir: (side * -1) as 1 | -1, pose: 'fight' });
      update(id, { pose: 'fight' });
      const cloud = { id: uid.current++, x: c.x + side * 15 };
      clouds.current = [...clouds.current, cloud]; commit();
      charLater(id, rand(2000, 3000), () => {
        clouds.current = clouds.current.filter((k) => k.id !== cloud.id);
        const [loser, winner] = Math.random() < 0.5 ? [id, partner.id] : [partner.id, id];
        update(loser, { pose: 'dust' });
        update(winner, { pose: 'wave' });
        charLater(winner, 1300, () => { update(winner, { pose: 'stand', busy: 'idle' }); charLater(winner, 900, () => idle(winner)); });
        charLater(loser, 1800, () => { update(loser, { pose: 'sit', busy: 'idle' }); charLater(loser, rand(2500, 4000), () => idle(loser)); });
      });
    });
    return true;
  };

  // ─── the send sequence ─────────────────────────────────────────────────
  const scheduleMission = (ms: number) => after(ms, mission);

  const mission = () => {
    if (pausedRef.current) { scheduleMission(1500); return; }
    const pool = chars.current.filter((c) => c.busy !== 'flying');
    if (!pool.length) { scheduleMission(4000); return; }
    clouds.current = []; commit();
    setAlarm(true);

    const awake: number[] = [];
    pool.forEach((c) => {
      clearChar(c.id);
      if (c.pose === 'sleep' && Math.random() < 0.55) {
        // replicas keep sleeping through it
        update(c.id, { busy: 'idle' });
        charLater(c.id, rand(4000, 9000), () => { update(c.id, { pose: 'stand' }); idle(c.id); });
        return;
      }
      freeze(c.id);
      update(c.id, { busy: 'mission', pose: 'alert', say: undefined });
      awake.push(c.id);
    });
    if (!awake.length) {
      const c = pool[0]; clearChar(c.id);
      update(c.id, { busy: 'mission', pose: 'alert' }); awake.push(c.id);
    }

    after(700, () => {
      const order = [...awake].sort((a, b) => get(a).x - get(b).x);
      let longest = 0;
      order.forEach((id, i) => {
        const d = walkTo(id, LINEUP_X0 + i * LINEUP_GAP, 170, () => update(id, { dir: -1 }), true);
        longest = Math.max(longest, d);
      });
      after(longest + 450, () => fire(order));
    });
  };

  const fire = (lineup: number[]) => {
    setAlarm(false);
    const r = Math.random();
    const n = r < 0.45 ? 1 : r < 0.8 ? Math.min(2, lineup.length) : lineup.length;
    const shuffled = [...lineup].sort(() => Math.random() - 0.5);
    const targets = shuffled.slice(0, n);
    const rest = lineup.filter((id) => !targets.includes(id));

    targets.forEach((id, i) => {
      after(i * 320, () => {
        const p: Packet = { id: uid.current++, kind: get(id).kind, from: BEACON_X, to: get(id).x, go: false };
        packets.current = [...packets.current, p]; commit();
        nextFrame(() => { packets.current = packets.current.map((q) => (q.id === p.id ? { ...q, go: true } : q)); commit(); });
        after(720, () => {
          packets.current = packets.current.filter((q) => q.id !== p.id);
          update(id, { pose: 'hold', dir: 1 });
          after(900, () => depart(id, i));
        });
      });
    });

    after(targets.length * 320 + 1100, () => {
      rest.forEach((id) => {
        update(id, { pose: 'stand', busy: 'idle' });
        charLater(id, rand(300, 1400), () => idle(id));
      });
    });

    let home = 0;
    const landed = () => { home += 1; if (home === targets.length) scheduleMission(rand(15000, 26000)); };
    flightsDone.current = landed;
  };
  const flightsDone = useRef<() => void>(() => {});

  /** Says where it is going, walks or runs to a rocket, salutes or waves, boards, flies off. */
  const depart = (id: number, i: number) => {
    update(id, { say: pickOne(CITIES), pose: 'stand' });
    after(1300, () => {
      const c = get(id);
      const side = c.x + 120 + i * 50 < maxX() ? 1 : -1;
      const rx = clamp(c.x + side * rand(70, 130) + i * 40, minX() + 20, maxX() - 10);
      const rocket: Parked = { id: uid.current++, kind: c.kind, x: rx };
      parked.current = [...parked.current, rocket];
      bursts.current = [...bursts.current, { id: uid.current++, x: rx, big: false }];
      update(id, { say: undefined });
      after(500, () => {
        const run = Math.random() < 0.5;
        walkTo(id, rx, run ? 150 : 70, () => {
          const flourish = Math.random();
          const board = () => {
            parked.current = parked.current.filter((p) => p.id !== rocket.id);
            update(id, { pose: 'ignite', busy: 'flying', x: rx, tx: 'none' });
            after(700, () => {
              update(id, { pose: 'rocket', y: FLY_Y, tx: 'transform 1.6s cubic-bezier(.55,0,.9,.45)' });
              after(1600 + rand(2200, 4200), () => land(id));
            });
          };
          if (flourish < 0.4) { update(id, { pose: 'salute', dir: 1 }); after(900, board); }
          else if (flourish < 0.75) { update(id, { pose: 'wave', dir: 1 }); after(1000, board); }
          else board();
        }, run);
      });
    });
  };

  /** Coming home: a clean landing, or a crash and a dust-off. */
  const land = (id: number) => {
    if (pausedRef.current) { after(1500, () => land(id)); return; }
    const crash = Math.random() < 0.38;
    const x = rand(minX() + 30, maxX() - 30);
    const tilt = Math.random() < 0.5 ? -1 : 1;
    update(id, { x, y: FLY_Y, rot: crash ? 28 * tilt : 0, tx: 'none', pose: crash ? 'crash' : 'landing' });
    nextFrame(() => {
      if (crash) {
        update(id, { y: 0, rot: 78 * tilt, tx: 'transform .9s cubic-bezier(.5,0,1,1)' });
        after(900, () => {
          bursts.current = [...bursts.current, { id: uid.current++, x, big: true }];
          update(id, { rot: 0, tx: 'none', pose: 'tumble' });
          after(750, () => update(id, { pose: 'dust' }));
          after(2600, () => { update(id, { pose: 'stand', busy: 'idle' }); flightsDone.current(); charLater(id, 900, () => idle(id)); });
        });
      } else {
        update(id, { y: 0, tx: 'transform 2.1s cubic-bezier(.15,.75,.3,1)' });
        after(2150, () => {
          update(id, { pose: 'stand' });
          after(400, () => update(id, { pose: 'wipe' }));
          after(2600, () => { update(id, { pose: 'stand', busy: 'idle' }); flightsDone.current(); charLater(id, 900, () => idle(id)); });
        });
      }
    });
  };

  // ─── setup ─────────────────────────────────────────────────────────────
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => { widthRef.current = el.clientWidth; setWidth(el.clientWidth); };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Build the roster once we know the width.
  const built = useRef(false);
  useEffect(() => {
    if (!width || built.current) return;
    built.current = true;
    const kinds = rosterFor(width);
    const span = Math.max(1, maxX() - minX());
    chars.current = kinds.map((kind, i) => {
      const x = minX() + (span * (i + 0.5)) / kinds.length + rand(-20, 20);
      const pose: Pose = reduced ? (['stand', 'sit', 'stand', 'sleep'] as Pose[])[i % 4] : (i >= 5 ? 'sleep' : i % 3 === 1 ? 'sit' : 'stand');
      return { id: i + 1, kind, x, y: 0, rot: 0, dir: Math.random() < 0.5 ? 1 : -1, pose, tx: 'none', busy: 'idle' as Busy };
    });
    commit();
  }, [width, reduced, commit]);

  // Keep everyone inside the strip when it resizes.
  useEffect(() => {
    if (!width) return;
    chars.current = chars.current.map((c) => (c.busy === 'flying' ? c : { ...c, x: clamp(c.x, minX(), maxX()) }));
    commit();
  }, [width, commit]);

  // Pause when the tab is hidden or the strip is off screen.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let inView = true;
    const sync = () => { const p = document.hidden || !inView; pausedRef.current = p; setPaused(p); };
    const io = new IntersectionObserver((es) => { inView = es.some((e) => e.isIntersecting); sync(); });
    io.observe(el);
    document.addEventListener('visibilitychange', sync);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', sync); };
  }, []);

  // Start living.
  useEffect(() => {
    if (reduced || !chars.current.length) return;
    alive.current = true;
    chars.current.forEach((c) => charLater(c.id, rand(600, 3500), () => idle(c.id)));
    scheduleMission(rand(5000, 8000));
    const ct = charTimers.current;
    const ts = timers.current;
    return () => {
      alive.current = false;
      ct.forEach((t) => window.clearTimeout(t)); ct.clear();
      ts.forEach((t) => window.clearTimeout(t)); ts.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced, chars.current.length > 0]);

  return (
    <div
      ref={box}
      aria-hidden
      className={cn('kor-crew pointer-events-none relative h-[150px] select-none overflow-hidden', paused && 'crew-paused', reduced && 'crew-still', className)}
    >
      <div className="crew-ground" />
      <Beacon on={alarm} />
      <span className={cn('crew-label', alarm && 'is-on')}>POST /v2/messages</span>

      {clouds.current.map((k) => (
        <span key={k.id} className="crew-cloud" style={{ left: k.x - 18 }} />
      ))}

      {parked.current.map((p) => (
        <div key={p.id} className="crew-parked" style={{ transform: `translateX(${p.x - 23}px)` }}>
          <svg viewBox="0 0 60 84" width="46" height="64"><Rocket kind={p.kind} flame={false} /></svg>
        </div>
      ))}

      {bursts.current.map((b) => (
        <span
          key={b.id}
          className={cn('crew-burst', b.big && 'is-big')}
          style={{ left: b.x - (b.big ? 30 : 18) }}
          onAnimationEnd={() => { bursts.current = bursts.current.filter((x) => x.id !== b.id); commit(); }}
        />
      ))}

      {chars.current.map((c) => (
        <div
          key={c.id}
          ref={(el) => { if (el) els.current.set(c.id, el); else els.current.delete(c.id); }}
          className={cn('crew', `pose-${c.pose}`)}
          style={{
            transform: `translate3d(${c.x - 23}px, ${c.y}px, 0) rotate(${c.rot}deg)`,
            transition: c.tx,
            '--blink': `${(c.id * 1.7) % 5}s`,
          } as CSSProperties}
        >
          <div className="crew-flip" style={{ transform: `scaleX(${c.dir})` }}>
            <svg viewBox="0 0 60 84" width="46" height="64">
              <Figure kind={c.kind} />
              <Rocket kind={c.kind} flame />
            </svg>
          </div>
          <span className="crew-zz"><i>z</i><i>z</i><i>z</i></span>
          <span className="crew-bang">!</span>
          <span className="crew-held" style={{ background: KIND_COLOUR[c.kind] }} />
          <span className="crew-sweat"><i /><i /></span>
          <span className="crew-puffs"><i /><i /><i /></span>
          {c.say && <span className="crew-say">{c.say}</span>}
        </div>
      ))}

      {packets.current.map((p) => (
        <span
          key={p.id}
          className={cn('crew-packet', p.go && 'is-going')}
          style={{ transform: `translateX(${(p.go ? p.to : p.from) - 8}px)` }}
        >
          <i style={{ background: KIND_COLOUR[p.kind] }} className={p.kind === 'mail' ? 'is-mail' : undefined} />
        </span>
      ))}
    </div>
  );
}

// ─── drawings ─────────────────────────────────────────────────────────────

function Eyes({ y = 44, x1 = 25, x2 = 35 }: { y?: number; x1?: number; x2?: number }) {
  return (
    <>
      <g className="eyes">
        <circle cx={x1} cy={y} r="2.7" fill="#fff" /><circle cx={x2} cy={y} r="2.7" fill="#fff" />
        <circle cx={x1 + 0.8} cy={y + 0.2} r="1.35" fill="#111" /><circle cx={x2 + 0.8} cy={y + 0.2} r="1.35" fill="#111" />
      </g>
      <g className="eyes-shut">
        <path d={`M${x1 - 2.4} ${y} h4.8 M${x2 - 2.4} ${y} h4.8`} stroke="#111" strokeWidth="1.4" strokeLinecap="round" />
      </g>
    </>
  );
}

function Body({ kind }: { kind: Kind }) {
  const fill = KIND_COLOUR[kind];
  switch (kind) {
    case 'mail':
      return (
        <g className="body">
          <rect x="14" y="30" width="32" height="25" rx="3.5" fill={fill} />
          <path d="M15 32 L30 43 L45 32" fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="1.8" strokeLinejoin="round" />
          <Eyes y={48} />
        </g>
      );
    case 'sms':
      return (
        <g className="body">
          <rect x="14" y="29" width="32" height="24" rx="9" fill={fill} />
          <path d="M19 51 L16 58 L26 52 Z" fill={fill} />
          <g fill="#fff" fillOpacity=".8"><circle cx="24" cy="35.5" r="1.3" /><circle cx="30" cy="35.5" r="1.3" /><circle cx="36" cy="35.5" r="1.3" /></g>
          <Eyes y={44} />
        </g>
      );
    case 'whatsapp':
      return (
        <g className="body">
          <circle cx="30" cy="42" r="14.5" fill={fill} />
          <path d="M18 50 L15 58 L24 54 Z" fill={fill} />
          <path d="M24.5 33.5 q-1.5 4 2.5 7.5 q3 3 6.5 2 l1.6 -1.8 l-2.6 -1.6 l-1.3 1 q-2.2 -1 -3.4 -3.3 l1 -1.3 l-1.6 -2.6 Z" fill="#fff" fillOpacity=".85" />
          <Eyes y={47} x1={25.5} x2={35.5} />
        </g>
      );
    case 'telegram':
      return (
        <g className="body">
          <circle cx="30" cy="42" r="14.5" fill={fill} />
          <path d="M21 39.5 L39 32.5 L35.5 45 L30.5 41.5 Z M30.5 41.5 L29.5 45.5 L31.8 42.4" fill="#fff" fillOpacity=".88" strokeLinejoin="round" />
          <Eyes y={48.5} x1={25.5} x2={34.5} />
        </g>
      );
    case 'kornekt':
      return (
        <g className="body">
          <rect x="14.5" y="27" width="14" height="14" rx="3.5" fill="rgb(var(--kor-mark-1))" />
          <rect x="31.5" y="27" width="14" height="14" rx="7" fill="rgb(var(--kor-mark-2))" />
          <rect x="14.5" y="43" width="14" height="14" rx="7" fill="rgb(var(--kor-mark-3))" />
          <rect x="31.5" y="43" width="14" height="14" rx="3.5" fill="rgb(var(--kor-mark-4))" />
          <Eyes y={34} x1={21.5} x2={38.5} />
        </g>
      );
  }
}

function Figure({ kind }: { kind: Kind }) {
  return (
    <g className="figure">
      <line className="limb leg-l" x1="26" y1="56" x2="23" y2="80" />
      <line className="limb leg-r" x1="34" y1="56" x2="37" y2="80" />
      <line className="limb arm-l" x1="16" y1="43" x2="9" y2="55" />
      <line className="limb arm-r" x1="44" y1="43" x2="51" y2="55" />
      <Body kind={kind} />
    </g>
  );
}

function Rocket({ kind, flame }: { kind: Kind; flame: boolean }) {
  const fill = KIND_COLOUR[kind];
  return (
    <g className="rocket">
      {flame && (
        <g className="flame">
          <path d="M23.5 66 Q30 94 36.5 66 Z" fill="#f59e0b" />
          <path d="M26.5 66 Q30 84 33.5 66 Z" fill="#fde68a" />
        </g>
      )}
      <path d="M21 55 L12 71 L21 67 Z M39 55 L48 71 L39 67 Z" fill={fill} />
      <path d="M30 12 C40.5 24 41.5 45 39.5 67 L20.5 67 C18.5 45 19.5 24 30 12 Z" fill="rgb(var(--kor-card))" stroke="rgb(var(--kor-fg) / .55)" strokeWidth="1.6" />
      <circle cx="30" cy="38" r="6.5" fill={fill} stroke="rgb(var(--kor-fg) / .55)" strokeWidth="1.4" />
      <path d="M26 19 Q30 14 34 19" fill="none" stroke={fill} strokeWidth="2.4" strokeLinecap="round" />
    </g>
  );
}

function Beacon({ on }: { on: boolean }) {
  return (
    <div className={cn('crew-beacon', on && 'is-on')}>
      <svg viewBox="0 0 24 48" width="24" height="48">
        <rect x="11" y="18" width="2" height="26" rx="1" fill="rgb(var(--kor-fg) / .45)" />
        <rect x="5" y="43" width="14" height="4" rx="2" fill="rgb(var(--kor-fg) / .45)" />
        <path className="dome" d="M5 18 a7 7 0 0 1 14 0 Z" />
        <rect x="4" y="17" width="16" height="3" rx="1.5" fill="rgb(var(--kor-fg) / .55)" />
      </svg>
      <span className="glow" />
    </div>
  );
}
