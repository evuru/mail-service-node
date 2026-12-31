import { HTMLAttributes } from 'react';
import { cn } from './cn';

type Variant = 'outline' | 'muted' | 'brand' | 'accent' | 'success' | 'warning';

const variants: Record<Variant, string> = {
  outline: 'border border-kor-border text-kor-fg',
  muted: 'bg-kor-muted text-kor-muted-fg',
  brand: 'bg-kor-primary/15 text-kor-primary-text',
  accent: 'bg-kor-accent/15 text-kor-accent-text',
  success: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  warning: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
};

export function Badge({ variant = 'outline', className, ...rest }: HTMLAttributes<HTMLSpanElement> & { variant?: Variant }) {
  return (
    <span
      className={cn('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium [&_svg]:size-3', variants[variant], className)}
      {...rest}
    />
  );
}
