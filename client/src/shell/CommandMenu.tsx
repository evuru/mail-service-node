import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { create } from 'zustand';
import { ArrowDownIcon, ArrowUpIcon, CornerDownLeftIcon, Moon, Sun, Plus, Send, BookOpen, UserPlus, Palette } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAutocompleteFilter } from '@/coss/components/autocomplete';
import {
  Command, CommandCollection, CommandDialog, CommandDialogPopup, CommandEmpty, CommandFooter,
  CommandGroup, CommandGroupLabel, CommandInput, CommandItem, CommandList, CommandPanel,
  CommandSeparator, CommandShortcut,
} from '@/coss/components/command';
import { Kbd, KbdGroup } from '@/coss/components/kbd';
import { toastManager } from '@/coss/components/toast';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { useUIStore } from '../store/uiStore';
import { useAccountStore } from '../store/accountStore';
import { NAV } from './nav';
import { AppIcon } from './appIcon';
import { usePlan } from './usePlan';
import { switchAccount } from './workspace';
import { openAppIconDialog } from './AppIconDialog';

interface Item { value: string; label: string; keywords?: string[]; icon?: LucideIcon; node?: React.ReactNode; shortcut?: string; run: () => void }
interface Group { value: string; items: Item[] }

export const useCommandMenu = create<{ open: boolean; setOpen: (o: boolean) => void }>((set) => ({
  open: false, setOpen: (open) => set({ open }),
}));

/**
 * Ctrl/Cmd K: go to any page, switch app or account, and run common actions.
 * Alt+1..9 switches straight to an app, and "g" then a letter jumps to a page.
 */
export function CommandMenu() {
  const { open, setOpen } = useCommandMenu();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const { apps, selectedApp, setSelectedApp } = useAppStore();
  const accounts = useAccountStore((s) => s.accounts);
  const { theme, setTheme } = useUIStore();
  const { isPro } = usePlan();
  const [query, setQuery] = useState('');

  const pickApp = useCallback((i: number) => {
    const app = apps[i];
    if (!app) return;
    setSelectedApp(app);
    toastManager.add({ title: `Switched to ${app.app_name}`, type: 'success', timeout: 2000 });
  }, [apps, setSelectedApp]);

  useEffect(() => {
    let leader = 0;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(!useCommandMenu.getState().open); return; }
      if (e.altKey && /^Digit[1-9]$/.test(e.code)) { e.preventDefault(); pickApp(Number(e.code.slice(5)) - 1); return; }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'g') { leader = Date.now(); return; }
      if (Date.now() - leader < 900) {
        const jump: Record<string, string> = { d: '/dashboard', e: '/emails', m: '/messages', t: '/templates', l: '/logs', k: '/api-keys', w: '/webhooks', c: '/contacts', s: '/settings' };
        if (jump[e.key]) { e.preventDefault(); navigate(jump[e.key]); }
        leader = 0;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate, pickApp, setOpen]);

  const groups = useMemo<Group[]>(() => {
    const go = (to: string) => () => navigate(to);
    const pages: Group[] = NAV.map((g) => ({
      value: g.label,
      items: g.items
        .filter((i) => !i.admin || user?.role === 'superadmin')
        .map((i) => ({
          value: i.to, label: i.pro && !isPro ? `${i.label} (Pro)` : i.label, icon: i.icon,
          keywords: [g.label, ...(i.keywords?.split(' ') ?? [])], run: go(i.to),
        })),
    })).filter((g) => g.items.length);

    const appItems: Item[] = apps.map((a, i) => ({
      value: `app:${a._id}`, label: `Switch to ${a.app_name}`, keywords: ['app', 'switch', a.app_name],
      node: <AppIcon name={a.app_name} icon={a.icon} size="xs" />, shortcut: i < 9 ? `⌥${i + 1}` : undefined,
      run: () => pickApp(i),
    })).filter((i) => i.value !== `app:${selectedApp?._id}`);

    const accountItems: Item[] = accounts.filter((a) => a.id !== user?._id).map((a) => ({
      value: `acct:${a.id}`, label: `Switch account to ${a.email}`, keywords: ['account', 'switch', 'user', a.name ?? ''],
      icon: UserPlus, run: () => void switchAccount(a).then((r) => { if (r === 'expired') navigate(`/login?add=1&email=${encodeURIComponent(a.email)}`); }),
    }));

    const actions: Item[] = [
      { value: 'new-template', label: 'New template', icon: Plus, keywords: ['create', 'email'], run: go('/templates/new') },
      { value: 'send-message', label: 'Send a message', icon: Send, keywords: ['sms', 'whatsapp', 'telegram', 'compose'], run: go('/messages?compose=1') },
      { value: 'new-key', label: 'Create an API key', icon: Plus, keywords: ['token'], run: go('/api-keys?new=1') },
      { value: 'add-domain', label: 'Add a domain', icon: Plus, keywords: ['dns', 'verify'], run: go('/domains?new=1') },
      ...(selectedApp ? [{ value: 'app-icon', label: 'Change app icon', icon: Palette, keywords: ['logo', 'image'], run: () => openAppIconDialog(selectedApp) }] : []),
      { value: 'add-account', label: 'Add another account', icon: UserPlus, keywords: ['login', 'sign in'], run: go('/login?add=1') },
      { value: 'theme', label: theme === 'dark' ? 'Use light mode' : 'Use dark mode', icon: theme === 'dark' ? Sun : Moon, keywords: ['theme', 'appearance'], run: () => setTheme(theme === 'dark' ? 'light' : 'dark') },
      { value: 'docs', label: 'Open the docs', icon: BookOpen, keywords: ['help', 'api', 'reference'], run: go('/docs') },
    ];

    return [
      ...pages,
      { value: 'Actions', items: actions },
      ...(appItems.length ? [{ value: 'Apps', items: appItems }] : []),
      ...(accountItems.length ? [{ value: 'Accounts', items: accountItems }] : []),
    ];
  }, [apps, selectedApp, accounts, user, theme, isPro, navigate, pickApp, setTheme]);

  const { contains } = useAutocompleteFilter({ sensitivity: 'base' });
  const filterItem = useCallback((v: unknown, q: string) => {
    const it = v as Item;
    return contains(it.label, q) || !!it.keywords?.some((k) => contains(k, q));
  }, [contains]);

  return (
    <CommandDialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setQuery(''); }}>
      <CommandDialogPopup aria-label="Go to or do anything">
        <Command filter={filterItem} items={groups}>
          <CommandInput placeholder="Go to a page, switch app, or run an action…" value={query} onChange={(e) => setQuery(e.target.value)} />
          <CommandPanel>
            <CommandEmpty className="not-empty:py-10">{query.trim() && <p>Nothing matches “{query}”.</p>}</CommandEmpty>
            <CommandList>
              {(group: Group) => (
                <Fragment key={group.value}>
                  <CommandGroup items={group.items}>
                    <CommandGroupLabel>{group.value}</CommandGroupLabel>
                    <CommandCollection>
                      {(item: Item) => (
                        <CommandItem key={item.value} value={item} className="gap-2.5" onClick={() => { setOpen(false); setQuery(''); item.run(); }}>
                          {item.node ?? (item.icon ? <item.icon className="size-4 opacity-70" /> : null)}
                          <span className="flex-1">{item.label}</span>
                          {item.shortcut && <CommandShortcut>{item.shortcut}</CommandShortcut>}
                        </CommandItem>
                      )}
                    </CommandCollection>
                  </CommandGroup>
                  <CommandSeparator />
                </Fragment>
              )}
            </CommandList>
          </CommandPanel>
          <CommandFooter>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2"><KbdGroup><Kbd><ArrowUpIcon /></Kbd><Kbd><ArrowDownIcon /></Kbd></KbdGroup><span>Move</span></div>
              <div className="flex items-center gap-2"><Kbd><CornerDownLeftIcon /></Kbd><span>Open</span></div>
            </div>
            <div className="flex items-center gap-2"><Kbd>G</Kbd><span>then a letter to jump</span><Kbd className="ms-2">Esc</Kbd></div>
          </CommandFooter>
        </Command>
      </CommandDialogPopup>
    </CommandDialog>
  );
}
