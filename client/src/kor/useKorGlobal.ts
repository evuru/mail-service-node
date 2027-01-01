import { useEffect } from 'react';
import { getTheme, themeVars } from './themes';
import { useKorTheme } from './useKorTheme';
import { useDarkClass } from './KorRoot';

/**
 * Puts the active Kor theme's CSS variables on <html>, so every screen (the signed-in
 * app, modals rendered outside the page, toasts) can use the kor-* tokens, in light and
 * dark. Public pages still wrap themselves in <KorRoot>, which sets the same values.
 */
export function useKorGlobal() {
  const themeId = useKorTheme((s) => s.themeId);
  const dark = useDarkClass();
  useEffect(() => {
    const root = document.documentElement;
    const vars = themeVars(getTheme(themeId), dark ? 'dark' : 'light');
    Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
    root.style.colorScheme = dark ? 'dark' : 'light';
  }, [themeId, dark]);
}
