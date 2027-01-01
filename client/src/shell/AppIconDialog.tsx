import { useRef, useState } from 'react';
import { create } from 'zustand';
import { Upload, ImageUp, Trash2 } from 'lucide-react';
import {
  Dialog, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle,
} from '@/coss/components/dialog';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/coss/components/tabs';
import { Button } from '@/coss/components/button';
import { toastManager } from '@/coss/components/toast';
import { cn } from '@/coss/lib/utils';
import client from '../api/client';
import { useAppStore } from '../store/appStore';
import type { EmailApp } from '../types';
import {
  AppIcon, BACKGROUNDS, FOREGROUNDS, GLYPHS, ICON_MAX_BYTES, defaultFg, fallbackIcon, readIconFile,
  type AppIconValue,
} from './appIcon';

/** Icons kept on this browser while the server can't store them yet. */
const LOCAL_KEY = 'kor-app-icons';
export function localIcons(): Record<string, AppIconValue> {
  try { return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '{}'); } catch { return {}; }
}
function saveLocal(appId: string, icon: AppIconValue | null) {
  const all = localIcons();
  if (icon) all[appId] = icon; else delete all[appId];
  localStorage.setItem(LOCAL_KEY, JSON.stringify(all));
}

const useIconDialog = create<{ app: EmailApp | null }>(() => ({ app: null }));
export function openAppIconDialog(app: EmailApp) { useIconDialog.setState({ app }); }

export function AppIconDialog() {
  const app = useIconDialog((s) => s.app);
  return (
    <Dialog open={!!app} onOpenChange={(o) => { if (!o) useIconDialog.setState({ app: null }); }}>
      {app && <IconEditor key={app._id} app={app} onDone={() => useIconDialog.setState({ app: null })} />}
    </Dialog>
  );
}

function IconEditor({ app, onDone }: { app: EmailApp; onDone: () => void }) {
  const start = app.icon ?? fallbackIcon(app.app_name);
  const [tab, setTab] = useState<'design' | 'upload'>(start.kind === 'upload' ? 'upload' : 'design');
  const [preset, setPreset] = useState(start.kind === 'preset' ? start : fallbackIcon(app.app_name) as Extract<AppIconValue, { kind: 'preset' }>);
  const [upload, setUpload] = useState<Extract<AppIconValue, { kind: 'upload' }> | null>(start.kind === 'upload' ? start : null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const updateApp = useAppStore((s) => s.updateApp);

  const value: AppIconValue | null = tab === 'upload' ? upload : preset;

  const pick = async (file?: File) => {
    setError('');
    if (!file) return;
    try { setUpload(await readIconFile(file) as Extract<AppIconValue, { kind: 'upload' }>); }
    catch (e) { setError((e as Error).message); }
  };

  const save = async (icon: AppIconValue | null) => {
    setSaving(true);
    try {
      const { data } = await client.put<EmailApp>(`/apps/${app._id}`, { icon });
      if (data && 'icon' in data) {
        saveLocal(app._id, null);
        updateApp({ ...app, ...data });
        toastManager.add({ title: icon ? 'App icon saved' : 'App icon removed', type: 'success' });
      } else {
        // The server ignored the field: keep it on this browser until it can store icons.
        saveLocal(app._id, icon);
        updateApp({ ...app, icon });
        toastManager.add({ title: 'Icon saved on this browser', description: 'The server does not store app icons yet.', type: 'info' });
      }
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <DialogPopup className="max-w-xl">
      <DialogHeader>
        <DialogTitle>App icon</DialogTitle>
        <DialogDescription>
          Shown in the app switcher, the apps list and the account menu. Design one, or upload a logo of up to 50 KB.
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-5 sm:flex-row">
          <div className="flex shrink-0 flex-col items-center gap-3 rounded-xl border bg-muted/40 p-4 sm:w-40">
            {value ? <AppIcon name={app.app_name} icon={value} size="xl" /> : (
              <span className="inline-flex size-20 items-center justify-center rounded-3xl border border-dashed text-muted-foreground"><ImageUp className="size-6" /></span>
            )}
            <div className="flex items-center gap-1.5">
              {value && (['lg', 'md', 'sm', 'xs'] as const).map((s) => <AppIcon key={s} name={app.app_name} icon={value} size={s} />)}
            </div>
            <div className="max-w-full truncate font-medium text-sm">{app.app_name}</div>
          </div>

          <Tabs value={tab} onValueChange={(v) => setTab(v as 'design' | 'upload')} className="min-w-0 flex-1">
            <TabsList className="w-full">
              <TabsTab value="design">Design</TabsTab>
              <TabsTab value="upload">Upload logo</TabsTab>
            </TabsList>

            <TabsPanel value="design" className="mt-4 flex flex-col gap-4">
              <div>
                <div className="mb-2 font-medium text-muted-foreground text-xs">Symbol</div>
                <div className="grid grid-cols-9 gap-1.5">
                  {Object.entries(GLYPHS).map(([id, G]) => (
                    <button key={id} type="button" title={id} onClick={() => setPreset({ ...preset, glyph: id })}
                      className={cn('inline-flex aspect-square items-center justify-center rounded-lg border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground',
                        preset.glyph === id && 'border-foreground bg-accent text-foreground')}>
                      {G ? <G className="size-4" /> : <span className="font-semibold text-[10px]">Aa</span>}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-2 font-medium text-muted-foreground text-xs">Colour</div>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(BACKGROUNDS).map(([id, b]) => (
                    <button key={id} type="button" title={b.label} aria-label={b.label}
                      onClick={() => setPreset({ ...preset, bg: id, fg: defaultFg(id) })}
                      className={cn('size-7 rounded-full ring-1 ring-black/10 ring-offset-2 ring-offset-popover transition-shadow dark:ring-white/15',
                        preset.bg === id && 'ring-2 ring-foreground dark:ring-foreground')}
                      style={{ background: b.css }} />
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-medium text-muted-foreground text-xs">Symbol colour</span>
                {Object.entries(FOREGROUNDS).map(([id, f]) => (
                  <Button key={id} size="xs" variant={preset.fg === id ? 'default' : 'outline'} onClick={() => setPreset({ ...preset, fg: id })}>
                    <span className="size-3 rounded-full ring-1 ring-black/15" style={{ background: f.css }} /> {f.label}
                  </Button>
                ))}
              </div>
            </TabsPanel>

            <TabsPanel value="upload" className="mt-4 flex flex-col gap-3">
              <button type="button" onClick={() => fileRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); void pick(e.dataTransfer.files[0]); }}
                className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-8 text-center transition-colors hover:bg-accent/50">
                <Upload className="size-5 text-muted-foreground" />
                <span className="font-medium text-sm">Drop a logo here or choose a file</span>
                <span className="text-muted-foreground text-xs">SVG, PNG or WebP, up to {ICON_MAX_BYTES / 1024} KB. Square works best.</span>
              </button>
              <input ref={fileRef} type="file" accept="image/svg+xml,image/png,image/webp" className="hidden"
                onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
              {upload && (
                <div className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                  <AppIcon name={app.app_name} icon={upload} size="xs" />
                  <span className="truncate">{upload.mime.replace('image/', '').replace('+xml', '').toUpperCase()} · {(upload.bytes / 1024).toFixed(1)} KB</span>
                  <Button size="icon-xs" variant="ghost" className="ms-auto" aria-label="Remove file" onClick={() => setUpload(null)}><Trash2 /></Button>
                </div>
              )}
            </TabsPanel>
          </Tabs>
        </div>
        {error && <p className="mt-3 text-destructive-foreground text-sm">{error}</p>}
      </DialogPanel>
      <DialogFooter>
        {app.icon && <Button variant="ghost" className="sm:me-auto" onClick={() => void save(null)} disabled={saving}>Use default</Button>}
        <Button variant="outline" onClick={onDone}>Cancel</Button>
        <Button onClick={() => void save(value)} loading={saving} disabled={!value}>Save icon</Button>
      </DialogFooter>
    </DialogPopup>
  );
}
