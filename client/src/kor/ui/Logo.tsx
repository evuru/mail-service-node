import { useEffect, useRef } from 'react';
import { cn } from './cn';
import { KornektMorph, MorphHandle } from './KornektMorph';

/** Kor Send mark: four dots in the theme's Kornekt colours (static). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn(/\bsize-/.test(className ?? '') ? undefined : 'size-6', className)}>
      <circle cx="6.5" cy="6.5" r="4.5" fill="rgb(var(--kor-mark-1))" />
      <circle cx="17.5" cy="6.5" r="4.5" fill="rgb(var(--kor-mark-2))" />
      <circle cx="6.5" cy="17.5" r="4.5" fill="rgb(var(--kor-mark-3))" />
      <circle cx="17.5" cy="17.5" r="4.5" fill="rgb(var(--kor-mark-4))" />
    </svg>
  );
}

const PLAYED_KEY = 'kor-logo-played';

/**
 * Wordmark with the animated mark. The Kornekt K morphs into the four dots the first
 * time a visitor sees it in a session, and again on hover.
 */
export function Logo({ className, withByline = false, animated = false }: {
  className?: string; withByline?: boolean; animated?: boolean;
}) {
  const ref = useRef<MorphHandle>(null);
  const firstVisit = useRef(false);
  if (animated && !firstVisit.current) {
    try { firstVisit.current = !sessionStorage.getItem(PLAYED_KEY); } catch { firstVisit.current = false; }
  }
  useEffect(() => {
    if (animated && firstVisit.current) { try { sessionStorage.setItem(PLAYED_KEY, '1'); } catch { /* storage blocked */ } }
  }, [animated]);

  return (
    <span className={cn('inline-flex items-center gap-2', className)} onMouseEnter={animated ? () => ref.current?.play() : undefined}>
      {animated ? <KornektMorph ref={ref} autoplay={firstVisit.current} /> : <LogoMark />}
      <span className="flex flex-col leading-none">
        <span className="text-[15px] font-semibold tracking-tight">Kor Send</span>
        {withByline && <span className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.12em] text-kor-muted-fg">by Kornekt</span>}
      </span>
    </span>
  );
}
