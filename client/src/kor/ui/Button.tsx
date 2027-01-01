import { forwardRef, ButtonHTMLAttributes, AnchorHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { cn } from './cn';

type Variant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'brand';
type Size = 'sm' | 'md' | 'lg';

const base =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-kor font-medium transition-colors ' +
  'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-kor-ring focus-visible:ring-offset-2 focus-visible:ring-offset-kor-bg ' +
  'disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0';

const variants: Record<Variant, string> = {
  // coss ui primary: the foreground colour, calm and neutral
  primary: 'bg-kor-fg text-kor-bg hover:bg-kor-fg/90 shadow-kor-xs',
  // brand: the theme's first Kornekt colour
  brand: 'bg-kor-primary text-kor-primary-fg hover:bg-kor-primary/90 shadow-kor-xs',
  secondary: 'bg-kor-muted text-kor-fg hover:bg-kor-muted/70',
  outline: 'border border-kor-border bg-kor-bg text-kor-fg hover:bg-kor-muted shadow-kor-xs',
  ghost: 'text-kor-fg hover:bg-kor-muted',
};

const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-[13px]',
  md: 'h-9 px-4 text-sm',
  lg: 'h-11 px-5 text-[15px]',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant; size?: Size;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'md', className, ...rest }, ref) => (
    <button ref={ref} className={cn(base, variants[variant], sizes[size], className)} {...rest} />
  ),
);
Button.displayName = 'Button';

/** A link styled as a button. Internal paths use the router; others are plain anchors. */
export function ButtonLink({ to, variant = 'primary', size = 'md', className, children, ...rest }: {
  to: string; variant?: Variant; size?: Size; className?: string; children: ReactNode;
} & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  const cls = cn(base, variants[variant], sizes[size], className);
  if (to.startsWith('/') && !to.startsWith('/v1') && !to.startsWith('/api-docs')) {
    return <Link to={to} className={cls} {...rest}>{children}</Link>;
  }
  return <a href={to} className={cls} {...rest}>{children}</a>;
}
