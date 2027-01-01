import type { LucideIcon } from 'lucide-react';
import {
  LayoutDashboard, Mail, MessageSquare, Inbox, FileText, Braces, Globe, Webhook, KeyRound,
  GitBranch, Users, ScrollText, Package, Shield, CreditCard, UserCog, Settings2, AppWindow,
  Megaphone, Send,
} from 'lucide-react';

/**
 * One list of every signed-in page. The sidebar, the header's breadcrumbs and the
 * command menu (Ctrl/Cmd K) all read it, so a page added here shows up everywhere.
 */
export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Words the command menu also matches. */
  keywords?: string;
  /** Shown as a small badge, e.g. "v2" or "Soon". */
  badge?: string;
  /** Only for superadmins. */
  admin?: boolean;
  /** Needs a plan with bulk sending (Pro). */
  pro?: boolean;
  /** Needs an app to be selected. */
  app?: boolean;
}

export interface NavGroup { label: string; items: NavItem[] }

export const NAV: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, keywords: 'home stats usage', app: true },
    ],
  },
  {
    label: 'Send',
    items: [
      { to: '/emails', label: 'Emails', icon: Mail, keywords: 'sent delivered bounced opened', badge: 'v2', app: true },
      { to: '/messages', label: 'Messages', icon: MessageSquare, keywords: 'sms whatsapp telegram kornekt channels', badge: 'v2', app: true },
      { to: '/inbox', label: 'Inbox', icon: Inbox, keywords: 'reverse messaging replies inbound customers', badge: 'Soon', app: true },
      { to: '/logs', label: 'Send logs', icon: ScrollText, keywords: 'v1 history errors', app: true },
    ],
  },
  {
    label: 'Build',
    items: [
      { to: '/templates', label: 'Templates', icon: FileText, keywords: 'layouts versions html', app: true },
      { to: '/schemas', label: 'Payload schemas', icon: Braces, keywords: 'types variables json', app: true },
      { to: '/domains', label: 'Domains', icon: Globe, keywords: 'dns dkim spf dmarc bimi verify', badge: 'v2', app: true },
      { to: '/webhooks', label: 'Webhooks', icon: Webhook, keywords: 'events signing replay', badge: 'v2', app: true },
    ],
  },
  {
    label: 'Audience',
    items: [
      { to: '/contacts', label: 'Contacts', icon: Users, keywords: 'segments topics properties import csv unsubscribe', badge: 'v2', app: true },
      { to: '/marketing', label: 'Marketing', icon: Megaphone, keywords: 'broadcasts campaigns bulk newsletter', pro: true, app: true },
    ],
  },
  {
    label: 'Developers',
    items: [
      { to: '/api-keys', label: 'API keys', icon: KeyRound, keywords: 'tokens access sending full', app: true },
      { to: '/versions', label: 'API versions', icon: GitBranch, keywords: 'v1 v2 migrate compatibility', },
      { to: '/sdk-export', label: 'SDKs', icon: Package, keywords: 'npm client typescript export', app: true },
    ],
  },
  {
    label: 'Admin',
    items: [
      { to: '/admin', label: 'Admin dashboard', icon: Shield, admin: true },
      { to: '/admin/plans', label: 'Plans', icon: CreditCard, admin: true },
      { to: '/users', label: 'Users', icon: UserCog, admin: true },
      { to: '/platform-settings', label: 'Platform settings', icon: Settings2, admin: true },
    ],
  },
];

/** Pages that are not in the sidebar but have a title. */
const EXTRA: { match: RegExp; label: string; parent?: string }[] = [
  { match: /^\/templates\/new$/, label: 'New template', parent: '/templates' },
  { match: /^\/templates\/[^/]+$/, label: 'Edit template', parent: '/templates' },
  { match: /^\/apps\/[^/]+\/settings$/, label: 'App settings', parent: '/apps' },
  { match: /^\/apps$/, label: 'Apps' },
  { match: /^\/settings$/, label: 'Settings' },
  { match: /^\/profile$/, label: 'Profile' },
  { match: /^\/send$/, label: 'Send a test' },
];

export const ALL_ITEMS: NavItem[] = NAV.flatMap((g) => g.items);

export function findItem(pathname: string): NavItem | undefined {
  return ALL_ITEMS.find((i) => i.to === pathname);
}

/** Breadcrumb trail for a path: [{label, to}] from the section down to the page. */
export function crumbsFor(pathname: string): { label: string; to?: string }[] {
  for (const g of NAV) {
    const item = g.items.find((i) => pathname === i.to || pathname.startsWith(i.to + '/'));
    if (item && pathname === item.to) return [{ label: g.label }, { label: item.label }];
  }
  const extra = EXTRA.find((e) => e.match.test(pathname));
  if (extra) {
    const parent = extra.parent ? ALL_ITEMS.find((i) => i.to === extra.parent) : undefined;
    const label = parent?.label ?? (extra.parent === '/apps' ? 'Apps' : undefined);
    return label ? [{ label, to: extra.parent }, { label: extra.label }] : [{ label: extra.label }];
  }
  for (const g of NAV) {
    const item = g.items.find((i) => pathname.startsWith(i.to + '/'));
    if (item) return [{ label: g.label }, { label: item.label, to: item.to }, { label: 'Details' }];
  }
  return [{ label: 'Kor Send' }];
}

export { AppWindow, Send };
