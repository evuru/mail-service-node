import { cn } from './cn';

/** Kor Send mark: four squares in the theme's Kornekt colours. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn('size-6', className)}>
      <rect x="2" y="2" width="9" height="9" rx="2.5" fill="rgb(var(--kor-brand-1))" />
      <rect x="13" y="2" width="9" height="9" rx="4.5" fill="rgb(var(--kor-brand-2))" />
      <rect x="2" y="13" width="9" height="9" rx="4.5" fill="rgb(var(--kor-brand-3))" />
      <rect x="13" y="13" width="9" height="9" rx="2.5" fill="rgb(var(--kor-brand-4))" />
    </svg>
  );
}

export function Logo({ className, withByline = false }: { className?: string; withByline?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <LogoMark />
      <span className="flex flex-col leading-none">
        <span className="text-[15px] font-semibold tracking-tight">Kor Send</span>
        {withByline && <span className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.12em] text-kor-muted-fg">by Kornekt</span>}
      </span>
    </span>
  );
}
