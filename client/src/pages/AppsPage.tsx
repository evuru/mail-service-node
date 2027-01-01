import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Boxes, Palette, Settings, Check, ArrowRight } from 'lucide-react';
import { Header } from '../components/Header';
import { useAppStore } from '../store/appStore';
import client from '../api/client';
import type { EmailApp } from '../types';
import { Button } from '@/coss/components/button';
import { Badge } from '@/coss/components/badge';
import { Card } from '@/coss/components/card';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from '@/coss/components/dialog';
import { Field, FieldDescription, FieldLabel } from '@/coss/components/field';
import { Input } from '@/coss/components/input';
import { toastManager } from '@/coss/components/toast';
import { AppIcon } from '../shell/appIcon';
import { openAppIconDialog } from '../shell/AppIconDialog';
import { EmptyState, Page, PageTitle, RowsSkeleton, useQueryState } from '../shell/kit';

/** All apps in this account. Each app has its own key, templates, domains and logs. */
export function AppsPage() {
  const { apps, setApps, setSelectedApp, selectedApp } = useAppStore();
  const [adding, setAdding] = useQueryState('new', '');
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const loading = apps.length === 0 && !selectedApp;

  const create = async () => {
    setCreating(true); setError('');
    try {
      const res = await client.post<EmailApp>('/apps', { app_name: newName });
      setApps([...apps, res.data]);
      setSelectedApp(res.data);
      setNewName(''); setAdding('');
      toastManager.add({ title: `${res.data.app_name} created`, description: 'Give it an icon and connect its sending settings next.', type: 'success' });
      navigate(`/apps/${res.data._id}/settings`);
    } catch (err) { setError((err as Error).message); } finally { setCreating(false); }
  };

  return (
    <>
      <Header actions={<Button size="sm" onClick={() => setAdding('1')}><Plus /> New app</Button>} />
      <Page>
        <PageTitle title="Apps" description="One app per product or environment. Each has its own API key, templates, domains, contacts and logs. Switch apps from the top of the sidebar, or with Alt and a number." />
        {loading ? <Card><RowsSkeleton rows={3} cols={3} /></Card> : apps.length === 0 ? (
          <Card><EmptyState icon={Boxes} title="No apps yet" description="Create your first app to get an API key." action={<Button onClick={() => setAdding('1')}><Plus /> New app</Button>} /></Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {apps.map((app, i) => {
              const active = selectedApp?._id === app._id;
              return (
                <Card key={app._id} className={`flex flex-col gap-4 p-4 transition-shadow ${active ? 'ring-2 ring-foreground/80' : ''}`}>
                  <div className="flex items-start gap-3">
                    <button type="button" onClick={() => openAppIconDialog(app)} className="group relative rounded-xl" aria-label={`Change ${app.app_name} icon`}>
                      <AppIcon name={app.app_name} icon={app.icon} size="lg" />
                      <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100"><Palette className="size-4" /></span>
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 truncate font-medium">{app.app_name} {active && <Badge variant="success">Active</Badge>}</div>
                      <div className="mt-0.5 truncate font-mono text-muted-foreground text-xs">{app.smtp_host || 'Sending not set up yet'}</div>
                      <div className="mt-1 text-muted-foreground text-xs capitalize">{app.my_role ?? 'owner'}{i < 9 ? ` · Alt+${i + 1}` : ''}</div>
                    </div>
                  </div>
                  <div className="mt-auto flex gap-2">
                    {active ? (
                      <Button size="sm" variant="secondary" className="flex-1" onClick={() => navigate('/dashboard')}><Check /> Working in it <ArrowRight /></Button>
                    ) : (
                      <Button size="sm" variant="outline" className="flex-1" onClick={() => { setSelectedApp(app); toastManager.add({ title: `Switched to ${app.app_name}`, type: 'success', timeout: 2000 }); }}>Switch to this app</Button>
                    )}
                    <Button size="icon-sm" variant="ghost" aria-label={`${app.app_name} settings`} onClick={() => navigate(`/apps/${app._id}/settings`)}><Settings /></Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </Page>

      <Dialog open={adding === '1'} onOpenChange={(o) => { if (!o) setAdding(''); }}>
        <DialogPopup>
          <DialogHeader><DialogTitle>New app</DialogTitle><DialogDescription>It gets its own API key straight away.</DialogDescription></DialogHeader>
          <DialogPanel className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <AppIcon name={newName || 'New app'} size="lg" />
              <Field className="flex-1">
                <FieldLabel>Name</FieldLabel>
                <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Acme production" autoFocus onKeyDown={(e) => { if (e.key === 'Enter' && newName) void create(); }} />
                <FieldDescription>You can design an icon or upload a logo after.</FieldDescription>
              </Field>
            </div>
            {error && <p className="text-destructive-foreground text-sm">{error}</p>}
          </DialogPanel>
          <DialogFooter><Button variant="ghost" onClick={() => setAdding('')}>Cancel</Button><Button onClick={create} loading={creating} disabled={!newName}>Create app</Button></DialogFooter>
        </DialogPopup>
      </Dialog>
    </>
  );
}
