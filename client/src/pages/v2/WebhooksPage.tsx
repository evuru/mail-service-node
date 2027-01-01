import { useEffect, useState } from 'react';
import { Eye, Plus, RotateCw, Trash2, Webhook, Repeat } from 'lucide-react';
import { Header } from '../../components/Header';
import { Button } from '@/coss/components/button';
import { Card } from '@/coss/components/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/coss/components/table';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from '@/coss/components/dialog';
import { Sheet, SheetDescription, SheetHeader, SheetPanel, SheetPopup, SheetTitle } from '@/coss/components/sheet';
import { Field, FieldDescription, FieldLabel } from '@/coss/components/field';
import { Input } from '@/coss/components/input';
import { Checkbox } from '@/coss/components/checkbox';
import { Label } from '@/coss/components/label';
import { Switch } from '@/coss/components/switch';
import { toastManager } from '@/coss/components/toast';
import { v2 } from '../../api/v2';
import {
  CopyButton, EmptyState, ErrorNote, LoadMore, Mono, NeedsApp, Page, PageTitle, RowsSkeleton, StatusBadge, When,
  confirmAction, useQueryState, useV2List,
} from '../../shell/kit';

interface V2Webhook { id: string; endpoint: string; events: string[]; status: string; description: string; created_at: string }
interface Delivery { id: string; type: string; status: string; attempts: number; response_status: number | null; last_attempt_at: string | null; created_at: string; payload: unknown }

/** Same list as the server's WEBHOOK_EVENTS, grouped for the picker. */
const EVENT_GROUPS: { label: string; events: string[] }[] = [
  { label: 'Email', events: ['email.sent', 'email.delivered', 'email.delivery_delayed', 'email.bounced', 'email.complained', 'email.opened', 'email.clicked', 'email.failed', 'email.scheduled', 'email.suppressed', 'email.canceled'] },
  { label: 'Message', events: ['message.queued', 'message.sent', 'message.delivered', 'message.read', 'message.failed'] },
  { label: 'Contact', events: ['contact.created', 'contact.updated', 'contact.deleted'] },
  { label: 'Domain', events: ['domain.created', 'domain.updated', 'domain.deleted'] },
];

export function WebhooksPage() {
  const list = useV2List<V2Webhook>('/webhooks');
  const [adding, setAdding] = useQueryState('new', '');
  const [openId, setOpenId] = useQueryState('webhook', '');
  const [secret, setSecret] = useState('');

  return (
    <>
      <Header actions={<Button size="sm" onClick={() => setAdding('1')}><Plus /> <span className="max-sm:hidden">Add endpoint</span></Button>} />
      <Page>
        <PageTitle title="Webhooks" description="Get a signed POST to your server when emails and messages are delivered, opened, bounced or fail. Failed deliveries are retried, and you can replay any of them." />
        <NeedsApp>
          {list.error && <ErrorNote error={list.error} onRetry={list.reload} />}
          <Card className="overflow-hidden p-0">
            {list.loading && list.rows.length === 0 ? <RowsSkeleton cols={3} /> : list.rows.length === 0 ? (
              <EmptyState icon={Webhook} title="No endpoints yet" description="Add the URL on your server that should hear about deliveries."
                action={<Button onClick={() => setAdding('1')}><Plus /> Add endpoint</Button>} />
            ) : (
              <Table>
                <TableHeader><TableRow><TableHead>Endpoint</TableHead><TableHead>Events</TableHead><TableHead>Status</TableHead><TableHead className="text-end">Added</TableHead></TableRow></TableHeader>
                <TableBody>
                  {list.rows.map((w) => (
                    <TableRow key={w.id} onClick={() => setOpenId(w.id)} className="cursor-pointer">
                      <TableCell className="max-w-80"><div className="truncate font-mono text-xs">{w.endpoint}</div>{w.description && <div className="truncate text-muted-foreground text-xs">{w.description}</div>}</TableCell>
                      <TableCell className="text-muted-foreground">{w.events.length} event{w.events.length === 1 ? '' : 's'}</TableCell>
                      <TableCell><StatusBadge status={w.status} /></TableCell>
                      <TableCell className="text-end"><When at={w.created_at} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            <LoadMore hasMore={list.hasMore} loading={list.loading} onClick={list.more} />
          </Card>
        </NeedsApp>
      </Page>
      <AddWebhook open={adding === '1'} onClose={() => setAdding('')} onAdded={(w, s) => { setAdding(''); list.reload(); setSecret(s); setOpenId(w.id); }} />
      <WebhookSheet id={openId} freshSecret={secret} onClose={() => { setOpenId(''); setSecret(''); }} onChange={list.reload} />
    </>
  );
}

function EventPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const toggle = (e: string) => onChange(value.includes(e) ? value.filter((x) => x !== e) : [...value, e]);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {EVENT_GROUPS.map((g) => {
        const all = g.events.every((e) => value.includes(e));
        return (
          <div key={g.label} className="rounded-xl border p-3">
            <Label className="mb-2 flex items-center gap-2 font-medium">
              <Checkbox checked={all} indeterminate={!all && g.events.some((e) => value.includes(e))}
                onCheckedChange={() => onChange(all ? value.filter((e) => !g.events.includes(e)) : [...new Set([...value, ...g.events])])} />
              {g.label}
            </Label>
            <div className="flex flex-col gap-1.5 ps-6">
              {g.events.map((e) => (
                <Label key={e} className="flex items-center gap-2 font-normal text-muted-foreground text-xs">
                  <Checkbox checked={value.includes(e)} onCheckedChange={() => toggle(e)} /> <span className="font-mono">{e.split('.')[1]}</span>
                </Label>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function AddWebhook({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (w: V2Webhook, secret: string) => void }) {
  const [endpoint, setEndpoint] = useState('https://');
  const [description, setDescription] = useState('');
  const [events, setEvents] = useState<string[]>(['email.delivered', 'email.bounced', 'email.complained', 'message.delivered', 'message.failed']);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const add = async () => {
    setSaving(true); setError('');
    try { const { data } = await v2.post<V2Webhook & { signing_secret: string }>('/webhooks', { endpoint, events, description: description || undefined }); onAdded(data, data.signing_secret); }
    catch (e) { setError((e as Error).message); } finally { setSaving(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogPopup className="max-w-2xl">
        <DialogHeader><DialogTitle>Add a webhook endpoint</DialogTitle><DialogDescription>It must be a public https URL that answers with a 2xx within 10 seconds.</DialogDescription></DialogHeader>
        <DialogPanel className="flex flex-col gap-4">
          <Field><FieldLabel>Endpoint URL</FieldLabel><Input value={endpoint} onChange={(e) => setEndpoint(e.target.value)} placeholder="https://api.yourapp.com/webhooks/korsend" /></Field>
          <Field><FieldLabel>Description</FieldLabel><Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Production receiver" /><FieldDescription>Optional, to tell endpoints apart.</FieldDescription></Field>
          <Field><FieldLabel>Events</FieldLabel><EventPicker value={events} onChange={setEvents} /></Field>
          {error && <p className="text-destructive-foreground text-sm">{error}</p>}
        </DialogPanel>
        <DialogFooter><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={add} loading={saving} disabled={!endpoint || events.length === 0}>Add endpoint</Button></DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function WebhookSheet({ id, freshSecret, onClose, onChange }: { id: string; freshSecret: string; onClose: () => void; onChange: () => void }) {
  const [w, setW] = useState<V2Webhook | null>(null);
  const [secret, setSecret] = useState('');
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [error, setError] = useState('');

  const load = () => Promise.all([v2.get<V2Webhook>(`/webhooks/${id}`), v2.get<{ data: Delivery[] }>(`/webhooks/${id}/events`, { params: { limit: 50 } })])
    .then(([a, b]) => { setW(a.data); setDeliveries(b.data.data); })
    .catch((e: Error) => setError(e.message));
  useEffect(() => { if (id) { setW(null); setError(''); setSecret(freshSecret); void load(); } }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const reveal = () => v2.get<{ signing_secret: string }>(`/webhooks/${id}/signing-secret`).then(({ data }) => setSecret(data.signing_secret));
  const rotate = async () => {
    if (!(await confirmAction({ title: 'Rotate the signing secret?', description: 'Your receiver must use the new secret right away, or it will reject deliveries.', action: 'Rotate secret', danger: true }))) return;
    const { data } = await v2.post<{ signing_secret: string }>(`/webhooks/${id}/signing-secret/rotate`);
    setSecret(data.signing_secret);
    toastManager.add({ title: 'Signing secret rotated', type: 'success' });
  };
  const setEnabled = async (on: boolean) => {
    const { data } = await v2.patch<V2Webhook>(`/webhooks/${id}`, { status: on ? 'enabled' : 'disabled' });
    setW(data); onChange();
  };
  const replay = async (d: Delivery) => {
    try { await v2.post(`/webhooks/${id}/events/${d.id}/replay`); toastManager.add({ title: 'Delivery sent again', type: 'success' }); void load(); }
    catch (e) { toastManager.add({ title: 'Could not replay', description: (e as Error).message, type: 'error' }); }
  };
  const remove = async () => {
    if (!(await confirmAction({ title: 'Delete this endpoint?', description: 'It stops getting events, and its delivery history is deleted.', action: 'Delete endpoint', danger: true }))) return;
    await v2.delete(`/webhooks/${id}`); onChange(); onClose();
  };

  return (
    <Sheet open={!!id} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetPopup side="right" className="w-full max-w-2xl">
        <SheetHeader>
          <SheetTitle className="truncate pe-8 font-mono text-sm">{w?.endpoint ?? 'Webhook'}</SheetTitle>
          <SheetDescription>{w ? `${w.events.length} events${w.description ? ` · ${w.description}` : ''}` : ''}</SheetDescription>
        </SheetHeader>
        <SheetPanel className="flex flex-col gap-6">
          {error && <ErrorNote error={error} />}
          {w && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Label className="me-auto flex items-center gap-2"><Switch checked={w.status === 'enabled'} onCheckedChange={(v) => void setEnabled(v)} /> {w.status === 'enabled' ? 'Receiving events' : 'Paused'}</Label>
                <Button variant="ghost" size="sm" onClick={remove}><Trash2 /> Delete</Button>
              </div>
              <div className="rounded-xl border p-3">
                <div className="mb-2 flex items-center gap-2 font-medium text-sm">Signing secret {freshSecret && secret === freshSecret && <span className="text-success-foreground text-xs">New, copy it now</span>}</div>
                <div className="flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded-md bg-muted px-2 py-1.5 font-mono text-xs">{secret || 'whsec_••••••••••••••••••••••••'}</code>
                  {secret ? <CopyButton value={secret} label="Copy secret" /> : <Button size="xs" variant="outline" onClick={() => void reveal()}><Eye /> Show</Button>}
                  <Button size="xs" variant="ghost" onClick={() => void rotate()}><RotateCw /> Rotate</Button>
                </div>
                <p className="mt-2 text-muted-foreground text-xs">Check the <Mono>webhook-signature</Mono> header with this secret before trusting a delivery.</p>
              </div>
              <div>
                <h3 className="mb-2 font-medium text-sm">Recent deliveries</h3>
                {deliveries.length === 0 ? <p className="text-muted-foreground text-sm">Nothing delivered yet.</p> : (
                  <Table>
                    <TableBody>
                      {deliveries.map((d) => (
                        <TableRow key={d.id}>
                          <TableCell className="font-mono text-xs">{d.type}</TableCell>
                          <TableCell><StatusBadge status={d.status} /></TableCell>
                          <TableCell className="text-muted-foreground text-xs">{d.response_status ?? '—'} · {d.attempts} tr{d.attempts === 1 ? 'y' : 'ies'}</TableCell>
                          <TableCell className="text-xs"><When at={d.last_attempt_at ?? d.created_at} /></TableCell>
                          <TableCell className="text-end"><Button size="xs" variant="ghost" onClick={() => void replay(d)}><Repeat /> Replay</Button></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </div>
            </>
          )}
          {!w && !error && <RowsSkeleton rows={4} cols={3} />}
        </SheetPanel>
      </SheetPopup>
    </Sheet>
  );
}
