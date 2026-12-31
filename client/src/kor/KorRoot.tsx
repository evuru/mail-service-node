import { CSSProperties, ReactNode, useEffect, useMemo, useState } from 'react';
import { getTheme, themeVars } from './themes';
import { useKorTheme } from './useKorTheme';

/** Watches the shared `.dark` class on <html> (set by the ui-store) so public pages follow it. */
export function useDarkClass(): boolean {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    const obs = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  return dark;
}

/**
 * Wraps a public page in the Kor Send design system: sets the theme's CSS variables
 * and the neutral background. `themeId` overrides the saved theme (used by previews).
 */
export function KorRoot({ children, themeId, mode, className = '' }: {
  children: ReactNode; themeId?: string; mode?: 'light' | 'dark'; className?: string;
}) {
  const saved = useKorTheme((s) => s.themeId);
  const dark = useDarkClass();
  const resolvedMode = mode ?? (dark ? 'dark' : 'light');
  const vars = useMemo(() => themeVars(getTheme(themeId ?? saved), resolvedMode), [themeId, saved, resolvedMode]);
  return (
    <div
      data-kor-mode={resolvedMode}
      style={{ ...(vars as CSSProperties), colorScheme: resolvedMode }}
      className={`kor bg-kor-bg text-kor-fg antialiased ${className}`}
    >
      {children}
    </div>
  );
}
