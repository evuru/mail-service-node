import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ElementType, ReactNode } from 'react';
import { cn } from './ui/cn';

/** True when the visitor asked the OS for less motion. Updates live. */
export function useReducedMotion() {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return reduced;
}

/** Becomes true once the element scrolls into view, then stays true. */
export function useInView<T extends Element>(rootMargin = '0px 0px -10% 0px') {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || inView) return;
    if (typeof IntersectionObserver === 'undefined') { setInView(true); return; }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) { setInView(true); io.disconnect(); }
      },
      { rootMargin, threshold: 0.05 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [inView, rootMargin]);
  return [ref, inView] as const;
}

/**
 * Fades and lifts its children into place when they scroll into view.
 * `delay` (ms) staggers siblings. With reduced motion the content simply shows.
 */
export function Reveal({
  as: Tag = 'div', delay = 0, className, style, children, ...rest
}: {
  as?: ElementType; delay?: number; className?: string; style?: CSSProperties; children?: ReactNode;
} & Record<string, unknown>) {
  const [ref, inView] = useInView<HTMLElement>();
  return (
    <Tag
      ref={ref}
      className={cn('kor-reveal', inView && 'is-visible', className)}
      style={{ ...style, '--kor-delay': `${delay}ms` } as CSSProperties}
      {...rest}
    >
      {children}
    </Tag>
  );
}

/** Tracks the pointer so `.kor-spotlight` can paint a soft glow under it. */
export function spotlightHandlers() {
  return {
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const r = e.currentTarget.getBoundingClientRect();
      e.currentTarget.style.setProperty('--kor-x', `${e.clientX - r.left}px`);
      e.currentTarget.style.setProperty('--kor-y', `${e.clientY - r.top}px`);
    },
  };
}
