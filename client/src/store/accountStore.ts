import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { User } from '../types';

/**
 * Accounts signed in on this browser, so people can switch between them the way
 * they switch Google accounts, without signing out. Each keeps its own token and
 * remembers the app that was last open in it.
 */
export interface SavedAccount {
  id: string;
  email: string;
  name?: string;
  avatar?: string;
  token: string;
  lastAppId?: string;
  addedAt: number;
}

interface AccountState {
  accounts: SavedAccount[];
  remember: (token: string, user: User) => void;
  setLastApp: (userId: string, appId: string) => void;
  forget: (userId: string) => void;
}

export const useAccountStore = create<AccountState>()(
  persist(
    (set) => ({
      accounts: [],
      remember: (token, user) => set((s) => {
        const rest = s.accounts.filter((a) => a.id !== user._id);
        const prev = s.accounts.find((a) => a.id === user._id);
        const next: SavedAccount = {
          id: user._id, email: user.email, name: user.name, token,
          avatar: user.profile_image_base64, lastAppId: prev?.lastAppId, addedAt: prev?.addedAt ?? Date.now(),
        };
        return { accounts: [...rest, next].sort((a, b) => a.addedAt - b.addedAt).slice(-6) };
      }),
      setLastApp: (userId, appId) => set((s) => ({
        accounts: s.accounts.map((a) => (a.id === userId ? { ...a, lastAppId: appId } : a)),
      })),
      forget: (userId) => set((s) => ({ accounts: s.accounts.filter((a) => a.id !== userId) })),
    }),
    { name: 'kor-accounts' },
  ),
);
