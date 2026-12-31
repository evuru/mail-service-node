import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_THEME_ID } from './themes';

interface KorThemeState {
  themeId: string;
  setThemeId: (id: string) => void;
}

/** The brand theme picked on the public site (light/dark comes from the shared ui-store). */
export const useKorTheme = create<KorThemeState>()(
  persist(
    (set) => ({ themeId: DEFAULT_THEME_ID, setThemeId: (themeId) => set({ themeId }) }),
    { name: 'kor-brand-theme' },
  ),
);
