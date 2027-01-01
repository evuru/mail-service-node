import { ReactNode, useId } from 'react';
import { cn } from './cn';

/** Segmented tabs in the coss ui style. Controlled: pass `value` and `onChange`. */
export function Tabs<T extends string>({ items, value, onChange, className, size = 'md' }: {
  items: { value: T; label: ReactNode }[]; value: T; onChange: (v: T) => void; className?: string; size?: 'sm' | 'md';
}) {
  const id = useId();
  return (
    <div role="tablist" className={cn('inline-flex items-center gap-0.5 rounded-lg bg-kor-muted p-0.5', className)}>
      {items.map((it) => {
        const active = it.value === value;
        return (
          <button
            key={it.value}
            role="tab"
            id={`${id}-${it.value}`}
            aria-selected={active}
            onClick={() => onChange(it.value)}
            className={cn(
              'rounded-md font-medium transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-kor-ring',
              size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-[13px]',
              active ? 'bg-kor-bg text-kor-fg shadow-kor-sm' : 'text-kor-muted-fg hover:text-kor-fg',
            )}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}
