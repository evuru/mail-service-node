import { Link, NavLink, useLocation } from 'react-router-dom';
import { ReactNode, useEffect, useState } from 'react';
import { ArrowRight, Code2, Menu, X } from 'lucide-react';
import { KorRoot } from '../kor/KorRoot';
import { Badge, ButtonLink, Logo, ModeToggle, ThemePicker, cn } from '../kor/ui';

// ─── Navbar ───────────────────────────────────────────────────────────────────

const NAV = [
  { label: 'Docs', to: '/docs' },
  { label: 'Features', to: '/features' },
  { label: 'How it works', to: '/how-it-works' },
  { label: 'Pricing', to: '/pricing' },
  { label: 'Design', to: '/design' },
];

export function PublicNavbar() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => setOpen(false), [location.pathname]);

  return (
    <header
      className={cn(
        'sticky top-0 z-40 w-full border-b transition-colors',
        scrolled ? 'border-kor-border bg-kor-bg/85 backdrop-blur-md' : 'border-transparent bg-kor-bg',
      )}
    >
      <nav className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-5">
        <Link to="/" aria-label="Kor Send home" className="shrink-0">
          <Logo withByline animated />
        </Link>

        <div className="hidden items-center gap-1 md:flex">
          {NAV.map(({ label, to }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'rounded-md px-2.5 py-1.5 text-[13.5px] transition-colors',
                  isActive ? 'text-kor-fg' : 'text-kor-muted-fg hover:text-kor-fg',
                )
              }
            >
              {label}
            </NavLink>
          ))}
        </div>

        <div className="ml-auto hidden items-center gap-2 md:flex">
          <ThemePicker />
          <ModeToggle />
          <ButtonLink to="/login" variant="ghost" size="sm">Sign in</ButtonLink>
          <ButtonLink to="/register" size="sm">
            Get an API key <ArrowRight />
          </ButtonLink>
        </div>

        <button
          className="ml-auto inline-flex size-9 items-center justify-center rounded-md text-kor-fg hover:bg-kor-muted md:hidden"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </nav>

      {open && (
        <div className="border-t border-kor-border bg-kor-bg px-5 pb-5 pt-3 md:hidden">
          <div className="flex flex-col">
            {NAV.map(({ label, to }) => (
              <Link key={to} to={to} className="rounded-md px-2 py-2.5 text-[15px] text-kor-fg hover:bg-kor-muted">
                {label}
              </Link>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <ThemePicker align="left" />
            <ModeToggle />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <ButtonLink to="/login" variant="outline">Sign in</ButtonLink>
            <ButtonLink to="/register">Get an API key</ButtonLink>
          </div>
        </div>
      )}
    </header>
  );
}

// ─── Footer ───────────────────────────────────────────────────────────────────

const FOOTER: Record<string, { label: string; to: string }[]> = {
  Product: [
    { label: 'Email API', to: '/docs#send-email' },
    { label: 'Messages API', to: '/docs#messages' },
    { label: 'Features', to: '/features' },
    { label: 'Pricing', to: '/pricing' },
  ],
  Developers: [
    { label: 'Documentation', to: '/docs' },
    { label: 'API reference (v1)', to: '/api-docs' },
    { label: 'OpenAPI spec', to: '/v1/openapi.json' },
    { label: 'Migrate to v2', to: '/docs#migration' },
  ],
  Kornekt: [
    { label: 'Design system', to: '/design' },
    { label: 'How it works', to: '/how-it-works' },
    { label: 'Sign in', to: '/login' },
    { label: 'Create an account', to: '/register' },
  ],
};

export function PublicFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="border-t border-kor-border bg-kor-subtle">
      <div className="mx-auto max-w-6xl px-5 py-14">
        <div className="grid gap-10 md:grid-cols-[1.4fr_repeat(3,1fr)]">
          <div className="max-w-xs">
            <Logo withByline animated />
            <p className="mt-4 text-sm leading-relaxed text-kor-muted-fg">
              Email, SMS, WhatsApp, Telegram and Kornekt messages from one API. Built for developers by Kornekt.
            </p>
            <div className="mt-5 flex items-center gap-2">
              <ThemePicker align="left" />
              <ModeToggle />
            </div>
          </div>
          {Object.entries(FOOTER).map(([group, items]) => (
            <div key={group}>
              <p className="text-[13px] font-medium text-kor-fg">{group}</p>
              <ul className="mt-3 space-y-2.5">
                {items.map(({ label, to }) => (
                  <li key={label}>
                    {to.startsWith('/v1') || to.startsWith('/api-docs') ? (
                      <a href={to} className="text-[13.5px] text-kor-muted-fg hover:text-kor-fg">{label}</a>
                    ) : (
                      <Link to={to} className="text-[13.5px] text-kor-muted-fg hover:text-kor-fg">{label}</Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-12 flex flex-col items-start justify-between gap-3 border-t border-kor-border pt-6 text-[12.5px] text-kor-muted-fg sm:flex-row sm:items-center">
          <p>© {year} Kornekt. Kor Send is part of the Kornekt ecosystem.</p>
          <p className="inline-flex items-center gap-1.5">
            <Code2 className="size-3.5" /> Self-hostable and open source
          </p>
        </div>
      </div>
    </footer>
  );
}

// ─── Page shell ───────────────────────────────────────────────────────────────

export function PublicPage({ children }: { children: ReactNode }) {
  return (
    <KorRoot className="min-h-screen">
      <PublicNavbar />
      <main>{children}</main>
      <PublicFooter />
    </KorRoot>
  );
}

// ─── Shared page hero strip ───────────────────────────────────────────────────

interface PageHeroProps {
  badge: string;
  title: ReactNode;
  subtitle: string;
}

export function PageHero({ badge, title, subtitle }: PageHeroProps) {
  return (
    <section className="relative overflow-hidden border-b border-kor-border">
      <div className="pointer-events-none absolute inset-0 bg-kor-glow" />
      <div className="relative mx-auto max-w-3xl px-5 pb-16 pt-20 text-center">
        <Badge variant="brand" className="mb-5">{badge}</Badge>
        <h1 className="text-4xl font-semibold tracking-tight text-kor-fg sm:text-5xl">{title}</h1>
        <p className="mx-auto mt-4 max-w-2xl text-[17px] leading-relaxed text-kor-muted-fg">{subtitle}</p>
      </div>
    </section>
  );
}
