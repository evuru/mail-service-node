import { forwardRef, InputHTMLAttributes } from 'react';
import { cn } from './cn';
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...rest }, ref) => (
  <input
    ref={ref}
    className={cn(
      'h-9 w-full rounded-kor border border-kor-border bg-kor-bg px-3 text-sm text-kor-fg shadow-kor-xs placeholder:text-kor-muted-fg',
      'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-kor-ring/60 focus-visible:border-kor-ring',
      className,
    )}
    {...rest}
  />
));
Input.displayName = 'Input';
