import { useEffect, useRef, useState } from 'react';
import { Check, Monitor, Moon, Palette, Sun } from 'lucide-react';
import { THEMES, KORNEKT, ThemeFamily, KorTheme, getTheme } from '../themes';
import { useKorTheme } from '../useKorTheme';
import { useUIStore } from '../../store/uiStore';
import { cn } from './cn';

const FAMILY_LABEL: Record<ThemeFamily, string> = { all: 'All four', single: 'Single colour', pair: 'Pairs', trio: 'Trios' };
const FAMILIES: ThemeFamily[] = ['all', 'single', 'pair', 'trio'];

export function Swatch({ theme, className }: { theme: KorTheme; className?: string }) {
  const hexes = theme.colors.map((c) => KORNEKT[c].hex);
  const bg = hexes.length === 1 ? hexes[0] : `linear-gradient(135deg, ${hexes.join(', ')})`;
  return <span className={cn('inline-block size-4 rounded-full ring-1 ring-black/10', className)} style={{ background: bg }} />;
}

/** Brand theme picker: 15 Kornekt themes grouped by family. */
export function ThemePicker({ align = 'right' }: { align?: 'left' | 'right' }) {
  const { themeId, setThemeId } = useKorTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = getTheme(themeId);

  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-8 items-center gap-2 rounded-kor border border-kor-border px-2.5 text-[13px] text-kor-fg hover:bg-kor-muted"
      >
        <Swatch theme={current} />
        <span className="hidden sm:inline">{current.name}</span>
        <Palette className="size-3.5 text-kor-muted-fg" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Choose a theme"
          className={cn(
            'absolute z-50 mt-2 w-72 rounded-xl border border-kor-border bg-kor-card p-2 shadow-modal animate-fade-in',
            align === 'right' ? 'right-0' : 'left-0',
            'bottom-auto',
          )}
        >
          {FAMILIES.map((fam) => (
            <div key={fam} className="py-1">
              <p className="px-2 pb-1 text-[11px] font-medium uppercase tracking-wider text-kor-muted-fg">{FAMILY_LABEL[fam]}</p>
              <div className="grid grid-cols-2 gap-0.5">
                {THEMES.filter((t) => t.family === fam).map((t) => (
                  <button
                    key={t.id}
                    onClick={() => { setThemeId(t.id); setOpen(false); }}
                    className={cn('flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-kor-muted', t.id === current.id && 'bg-kor-muted')}
                  >
                    <Swatch theme={t} />
                    <span className="flex-1 truncate">{t.name}</span>
                    {t.id === current.id && <Check className="size-3.5" />}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Light / dark / system, shared with the dashboard. */
export function ModeToggle() {
  const { theme, setTheme } = useUIStore();
  const next = theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light';
  const Icon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;
  return (
    <button
      type="button"
      aria-label={`Colour mode: ${theme}. Switch to ${next}`}
      title={`Mode: ${theme}`}
      onClick={() => setTheme(next)}
      className="inline-flex size-8 items-center justify-center rounded-kor border border-kor-border text-kor-fg hover:bg-kor-muted"
    >
      <Icon className="size-4" />
    </button>
  );
}
