import { useRef } from 'react';
import { cn } from './cn';
import { KornektMorph, MorphHandle } from './KornektMorph';

/** Kor Send mark (static): squares top left and bottom right, circles top right and bottom left. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn(/\bsize-/.test(className ?? '') ? undefined : 'size-6', className)}>
      <rect x="2" y="2" width="9" height="9" rx="2.5" fill="rgb(var(--kor-mark-1))" />
      <rect x="13" y="2" width="9" height="9" rx="4.5" fill="rgb(var(--kor-mark-2))" />
      <rect x="2" y="13" width="9" height="9" rx="4.5" fill="rgb(var(--kor-mark-3))" />
      <rect x="13" y="13" width="9" height="9" rx="2.5" fill="rgb(var(--kor-mark-4))" />
    </svg>
  );
}

/** Loop interval for the header logo. */
export const LOGO_LOOP_MS = 10_000;

/**
 * Wordmark with the animated mark: the Kornekt K morphs into the four dots on load,
 * again every 10 seconds, and on hover.
 */
export function Logo({ className, withByline = false, animated = false }: {
  className?: string; withByline?: boolean; animated?: boolean;
}) {
  const ref = useRef<MorphHandle>(null);
  return (
    <span className={cn('inline-flex items-center gap-2', className)} onMouseEnter={animated ? () => ref.current?.play() : undefined}>
      {animated ? <KornektMorph ref={ref} autoplay loop={LOGO_LOOP_MS} /> : <LogoMark />}
      <span className="flex flex-col leading-none">
        <span className="text-[15px] font-semibold tracking-tight">Kor Send</span>
        {withByline && <span className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.12em] text-kor-muted-fg">by Kornekt</span>}
      </span>
    </span>
  );
}
