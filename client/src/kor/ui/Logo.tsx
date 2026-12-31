import { cn } from './cn';
import { KornektMorph } from './KornektMorph';
import type { MorphCycle } from './KornektMorph';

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

/** Loop interval used by the design page's replay demo. */
export const LOGO_LOOP_MS = 10_000;

/** Site logo rhythm: the Kornekt K rests 3 to 5 s, the four dots rest 5 to 7 s. */
export const LOGO_CYCLE: MorphCycle = { k: [3000, 5000], dots: [5000, 7000] };

/** Morph time between the K and the dots, each way. */
export const LOGO_MORPH_MS = 1400;

/**
 * Wordmark with the animated mark: the Kornekt K and the four dots morph into each
 * other in a loop (see LOGO_CYCLE). Reduced motion shows the dots, still.
 */
export function Logo({ className, withByline = false, animated = false }: {
  className?: string; withByline?: boolean; animated?: boolean;
}) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      {animated ? <KornektMorph cycle={LOGO_CYCLE} duration={LOGO_MORPH_MS} /> : <LogoMark />}
      <span className="flex flex-col leading-none">
        <span className="text-[15px] font-semibold tracking-tight">Kor Send</span>
        {withByline && <span className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.12em] text-kor-muted-fg">by Kornekt</span>}
      </span>
    </span>
  );
}
