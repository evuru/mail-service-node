import { Fragment } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Search, Sun, Moon, Monitor } from 'lucide-react';
import { SidebarTrigger } from '@/coss/components/sidebar';
import { Separator } from '@/coss/components/separator';
import {
  Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from '@/coss/components/breadcrumb';
import { Button } from '@/coss/components/button';
import { Kbd } from '@/coss/components/kbd';
import { useUIStore } from '../store/uiStore';
import { ThemePicker } from '../kor/ui';
import { crumbsFor } from '../shell/nav';
import { useCommandMenu } from '../shell/CommandMenu';

const themeIcons = {
  light: { Icon: Sun, next: 'dark' as const, title: 'Switch to dark mode' },
  dark: { Icon: Moon, next: 'system' as const, title: 'Switch to system mode' },
  system: { Icon: Monitor, next: 'light' as const, title: 'Switch to light mode' },
};

interface HeaderProps {
  actions?: React.ReactNode;
  /** Replaces the last breadcrumb, e.g. a template's name. */
  title?: string;
}

/** The bar at the top of every signed-in page: where you are, search, theme and the page's own buttons. */
export function Header({ actions, title }: HeaderProps) {
  const { pathname } = useLocation();
  const { theme, setTheme } = useUIStore();
  const { Icon, next, title: modeTitle } = themeIcons[theme];
  const crumbs = crumbsFor(pathname);
  if (title) crumbs[crumbs.length - 1] = { label: title };
  const openMenu = () => useCommandMenu.getState().setOpen(true);

  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background/80 px-3 backdrop-blur-md sm:px-4">
      <SidebarTrigger className="-ms-1" />
      <Separator orientation="vertical" className="me-1 h-4 max-sm:hidden" />
      <Breadcrumb className="min-w-0 flex-1">
        <BreadcrumbList className="flex-nowrap">
          {crumbs.map((c, i) => {
            const last = i === crumbs.length - 1;
            return (
              <Fragment key={i}>
                <BreadcrumbItem className={last ? 'min-w-0' : 'max-md:hidden'}>
                  {last ? <BreadcrumbPage className="truncate font-medium">{c.label}</BreadcrumbPage>
                    : c.to ? <BreadcrumbLink render={<Link to={c.to} />}>{c.label}</BreadcrumbLink>
                    : <span>{c.label}</span>}
                </BreadcrumbItem>
                {!last && <BreadcrumbSeparator className="max-md:hidden" />}
              </Fragment>
            );
          })}
        </BreadcrumbList>
      </Breadcrumb>

      <div className="flex shrink-0 items-center gap-1.5">
        {actions}
        <Button variant="outline" size="sm" onClick={openMenu} className="text-muted-foreground max-md:hidden lg:w-52 lg:justify-start" aria-label="Search">
          <Search /> <span className="max-lg:hidden">Search or jump to…</span>
          <Kbd className="ms-auto max-lg:hidden">⌘K</Kbd>
        </Button>
        <Button variant="ghost" size="icon" onClick={openMenu} className="md:hidden" aria-label="Search"><Search /></Button>
        <span className="max-sm:hidden"><ThemePicker /></span>
        <Button variant="ghost" size="icon" onClick={() => setTheme(next)} title={modeTitle} aria-label={modeTitle}>
          <Icon />
        </Button>
      </div>
    </header>
  );
}
