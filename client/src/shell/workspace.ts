import { useEffect } from 'react';
import client from '../api/client';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { useAccountStore, type SavedAccount } from '../store/accountStore';
import type { EmailApp, User } from '../types';
import { localIcons } from './AppIconDialog';

/**
 * Loads the signed-in account's apps and keeps one selected. It runs in the app
 * shell, so an app is selected on phones too, where the sidebar starts closed.
 * A selected app left over from another account is replaced.
 */
export function useWorkspace() {
  const user = useAuthStore((s) => s.user);
  const { selectedApp, setApps, setSelectedApp } = useAppStore();

  useEffect(() => {
    if (!user) return;
    let gone = false;
    client.get<EmailApp[]>('/apps').then(({ data: raw }) => {
      if (gone) return;
      const local = localIcons();
      const data = raw.map((a) => (a.icon || !local[a._id] ? a : { ...a, icon: local[a._id] }));
      setApps(data);
      const current = useAppStore.getState().selectedApp;
      const fresh = current && data.find((a) => a._id === current._id);
      if (fresh) { setSelectedApp(fresh); return; }
      const last = useAccountStore.getState().accounts.find((a) => a.id === user._id)?.lastAppId;
      setSelectedApp(data.find((a) => a._id === last) ?? data[0] ?? null);
    }).catch(() => undefined);
    return () => { gone = true; };
  }, [user?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (user && selectedApp) useAccountStore.getState().setLastApp(user._id, selectedApp._id);
  }, [user?._id, selectedApp?._id]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Where to land after a switch: the same section, or the dashboard. */
function landing(): string {
  const top = '/' + (window.location.pathname.split('/')[1] ?? '');
  return ['/templates', '/schemas', '/logs', '/emails', '/messages', '/domains', '/webhooks', '/contacts', '/api-keys', '/versions', '/settings', '/profile', '/apps']
    .includes(top) ? top : '/dashboard';
}

/**
 * Switches to another signed-in account. The page reloads on purpose, so nothing
 * that was loaded for the last account (templates, logs, members) stays on screen.
 */
export async function switchAccount(acc: SavedAccount): Promise<'ok' | 'expired'> {
  try {
    const { data } = await client.get<User>('/auth/me', { headers: { Authorization: `Bearer ${acc.token}` } });
    useAuthStore.getState().setAuth(acc.token, data);
    useAppStore.setState({ apps: [], selectedApp: null });
    window.location.assign(landing());
    return 'ok';
  } catch {
    return 'expired';
  }
}

/** Signs out of this account only, and moves to another signed-in one if there is one. */
export async function signOutCurrent(): Promise<void> {
  const me = useAuthStore.getState().user;
  if (me) useAccountStore.getState().forget(me._id);
  useAppStore.setState({ apps: [], selectedApp: null });
  const next = useAccountStore.getState().accounts.slice(-1)[0];
  if (next && (await switchAccount(next)) === 'ok') return;
  useAuthStore.getState().clearAuth();
  window.location.assign('/login');
}

export function signOutAll(): void {
  useAccountStore.setState({ accounts: [] });
  useAppStore.setState({ apps: [], selectedApp: null });
  useAuthStore.getState().clearAuth();
  window.location.assign('/login');
}
