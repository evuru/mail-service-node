import { HTMLAttributes } from 'react';
import { cn } from './cn';
export function Kbd({ className, ...rest }: HTMLAttributes<HTMLElement>) {
  return <kbd className={cn('inline-flex h-5 min-w-5 items-center justify-center rounded-sm border border-kor-border bg-kor-muted px-1 font-mono text-[11px] text-kor-muted-fg', className)} {...rest} />;
}
