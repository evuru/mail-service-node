import { useEffect, useMemo, useState } from 'react';
import { MessageSquare, Plus, RefreshCw, Send, Smartphone, Settings2, Trash2, Link2 } from 'lucide-react';
import { FaWhatsapp, FaTelegramPlane, FaSms } from 'react-icons/fa';
import { Header } from '../../components/Header';
import { Button } from '@/coss/components/button';
import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from '@/coss/components/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/coss/components/table';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/coss/components/tabs';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from '@/coss/components/dialog';
import { Field, FieldDescription, FieldLabel } from '@/coss/components/field';
import { Input } from '@/coss/components/input';
import { Textarea } from '@/coss/components/textarea';
import { Switch } from '@/coss/components/switch';
import { Badge } from '@/coss/components/badge';
import { toastManager } from '@/coss/components/toast';
import { v2 } from '../../api/v2';
import {
  CopyButton, EmptyState, ErrorNote, FilterSelect, LoadMore, Mono, NeedsApp, Page, PageTitle, RowsSkeleton, StatusBadge, When,
  confirmAction, useQueryState, useV2List,
} from '../../shell/kit';
import { useAppStore } from '../../store/appStore';

interface V2Message {
  id: string; channel: 'sms' | 'whatsapp' | 'telegram' | 'kornekt'; provider: string; to: string; text: string;
  segments?: { segments: number; encoding: string } | number; status: string; error: string | null; created_at: string;
  sent_at: string | null; delivered_at: string | null; read_at: string | null;
}
interface V2Channel { id: string; channel: string; provider: string; sender: string | null; enabled: boolean; receipt_url: string | null; updated_at: string }
interface Provider { id: string; label: string; channels: string[]; credential_fields: string[] }

export const CHANNELS = [
  { id: 'sms', label: 'SMS', icon: FaSms, hint: 'Phone number in international format, like +2348012345678' },
  { id: 'whatsapp', label: 'WhatsApp', icon: FaWhatsapp, hint: 'WhatsApp number in international format' },
  { id: 'telegram', label: 'Telegram', icon: FaTelegramPlane, hint: 'Telegram chat ID of someone who has started your bot' },
  { id: 'kornekt', label: 'Kornekt', icon: MessageSquare, hint: 'Kornekt handle', soon: true },
] as const;

export function ChannelIcon({ channel, className = 'size-3.5' }: { channel: string; className?: string }) {
  const C = CHANNELS.find((c) => c.id === channel)?.icon ?? MessageSquare;
  return <C className={className} />;
}

/** Rough SMS length check: GSM-7 fits 160 per part (153 when split), anything else 70 (67). */
function smsParts(text: string) {
  const gsm = /^[\n\r -~£¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ¡ÄÖÑÜ§¿äöñüà€^{}\\[~\]|]*$/.test(text);
  const one = gsm ? 160 : 70; const many = gsm ? 153 : 67;
  const n = text.length <= one ? 1 : Math.ceil(text.length / many);
  return { n: text.length ? n : 0, gsm, left: (text.length <= one ? one : n * many) - text.length };
}

/** One API for SMS, WhatsApp, Telegram and, later, Kornekt: sent messages, channel setup and a test send. */
export function MessagesPage() {
  const [tab, setTab] = useQueryState('tab', 'messages');
  const [channel, setChannel] = useQueryState('channel', 'all');
  const [compose, setCompose] = useQueryState('compose', '');
  const list = useV2List<V2Message>('/messages', { channel: channel === 'all' ? undefined : channel });

  return (
    <>
      <Header actions={
        <Button size="sm" onClick={() => setCompose('1')}><Send /> <span className="max-sm:hidden">Send a message</span></Button>
      } />
      <Page>
        <PageTitle
          title="Messages"
          description={<>SMS, WhatsApp and Telegram through one call, <Mono>POST /v2/messages</Mono>. Connect a provider for each channel, or send SMS from phones you own with the device gateway.</>}
        />
        <NeedsApp>
          <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
            <TabsList variant="underline" className="mb-4">
              <TabsTab value="messages">Sent messages</TabsTab>
              <TabsTab value="channels">Channels</TabsTab>
            </TabsList>

            <TabsPanel value="messages" className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <FilterSelect label="Channel" value={channel} onChange={setChannel}
                  options={[{ value: 'all', label: 'All channels' }, ...CHANNELS.filter((c) => !('soon' in c)).map((c) => ({ value: c.id, label: c.label }))]} />
                <Button variant="ghost" size="icon-sm" onClick={list.reload} aria-label="Refresh"><RefreshCw className={list.loading ? 'animate-spin' : ''} /></Button>
              </div>
              {list.error && <ErrorNote error={list.error} onRetry={list.reload} />}
              <Card className="overflow-hidden p-0">
                {list.loading && list.rows.length === 0 ? <RowsSkeleton /> : list.rows.length === 0 ? (
                  <EmptyState icon={MessageSquare} title="No messages yet"
                    description="Connect a channel, then send a test message to see it here."
                    action={<div className="flex gap-2"><Button variant="outline" onClick={() => setTab('channels')}><Settings2 /> Set up channels</Button><Button onClick={() => setCompose('1')}><Send /> Send a test</Button></div>} />
                ) : (
                  <Table>
                    <TableHeader><TableRow><TableHead>Channel</TableHead><TableHead>To</TableHead><TableHead>Message</TableHead><TableHead>Status</TableHead><TableHead className="text-end">Created</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {list.rows.map((m) => (
                        <TableRow key={m.id}>
                          <TableCell><span className="inline-flex items-center gap-1.5"><ChannelIcon channel={m.channel} /> {CHANNELS.find((c) => c.id === m.channel)?.label ?? m.channel}</span></TableCell>
                          <TableCell className="font-mono text-xs">{m.to}</TableCell>
                          <TableCell className="max-w-80 truncate text-muted-foreground" title={m.error ?? m.text}>{m.text}</TableCell>
                          <TableCell><StatusBadge status={m.status} /></TableCell>
                          <TableCell className="text-end"><When at={m.created_at} /></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
                <LoadMore hasMore={list.hasMore} loading={list.loading} onClick={list.more} />
              </Card>
            </TabsPanel>

            <TabsPanel value="channels"><ChannelsPanel /></TabsPanel>
          </Tabs>
        </NeedsApp>
      </Page>
      <ComposeDialog open={compose === '1'} onClose={() => setCompose('')} onSent={() => { setTab('messages'); list.reload(); }} />
    </>
  );
}

function ChannelsPanel() {
  const appId = useAppStore((s) => s.selectedApp?._id);
  const [channels, setChannels] = useState<V2Channel[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<string | null>(null);

  const load = () => v2.get<{ data: V2Channel[]; providers: Provider[] }>('/channels')
    .then(({ data }) => { setChannels(data.data); setProviders(data.providers); setError(''); })
    .catch((e: Error) => setError(e.message));
  useEffect(() => { void load(); }, [appId]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = async (c: V2Channel, enabled: boolean) => {
    try { await v2.patch(`/channels/${c.channel}`, { enabled }); void load(); }
    catch (e) { toastManager.add({ title: 'Could not change the channel', description: (e as Error).message, type: 'error' }); }
  };
  const remove = async (c: V2Channel) => {
    if (!(await confirmAction({ title: `Disconnect ${c.channel}?`, description: 'Messages on this channel will fail until you connect a provider again. Saved credentials are deleted.', action: 'Disconnect', danger: true }))) return;
    await v2.delete(`/channels/${c.channel}`).then(load).catch((e: Error) => toastManager.add({ title: 'Could not disconnect', description: e.message, type: 'error' }));
  };

  return (
    <div className="flex flex-col gap-4">
      {error && <ErrorNote error={error} onRetry={load} />}
      <div className="grid gap-4 md:grid-cols-2">
        {CHANNELS.map((ch) => {
          const c = channels.find((x) => x.channel === ch.id);
          const provider = providers.find((p) => p.id === c?.provider);
          const soon = 'soon' in ch;
          return (
            <Card key={ch.id}>
              <CardHeader className="flex-row items-start gap-3">
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl border bg-muted"><ch.icon className="size-4.5" /></span>
                <div className="min-w-0 flex-1">
                  <CardTitle className="flex items-center gap-2">{ch.label}
                    {soon ? <Badge variant="outline">Coming soon</Badge> : c ? <Badge variant={c.enabled ? 'success' : 'secondary'}>{c.enabled ? 'On' : 'Off'}</Badge> : <Badge variant="outline">Not connected</Badge>}
                  </CardTitle>
                  <CardDescription>
                    {soon ? 'Message people inside Kornekt. It arrives with the Kornekt SDK.'
                      : c ? <>Through {provider?.label ?? c.provider}{c.sender ? <> as <Mono>{c.sender}</Mono></> : null}</>
                      : `Connect a provider to send ${ch.label} messages.`}
                  </CardDescription>
                </div>
                {c && !soon && <Switch checked={c.enabled} onCheckedChange={(v) => void toggle(c, v)} aria-label={`${ch.label} on or off`} />}
              </CardHeader>
              {!soon && (
                <CardPanel className="flex flex-wrap items-center gap-2 pt-0">
                  <Button size="sm" variant={c ? 'outline' : 'default'} onClick={() => setEditing(ch.id)}>{c ? <><Settings2 /> Change provider</> : <><Plus /> Connect</>}</Button>
                  {c && <Button size="sm" variant="ghost" onClick={() => void remove(c)}><Trash2 /> Disconnect</Button>}
                  {c?.receipt_url && (
                    <span className="flex min-w-0 items-center gap-1 text-muted-foreground text-xs" title="Paste this in your provider's status callback setting">
                      <Link2 className="size-3.5 shrink-0" /> Delivery receipts URL <CopyButton value={c.receipt_url} label="Copy receipts URL" />
                    </span>
                  )}
                </CardPanel>
              )}
            </Card>
          );
        })}
      </div>
      <DevicesCard />
      {editing && <ChannelDialog channel={editing} providers={providers.filter((p) => p.channels.includes(editing))} current={channels.find((c) => c.channel === editing)} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }} />}
    </div>
  );
}

function ChannelDialog({ channel, providers, current, onClose, onSaved }: {
  channel: string; providers: Provider[]; current?: V2Channel; onClose: () => void; onSaved: () => void;
}) {
  const [provider, setProvider] = useState(current?.provider ?? providers[0]?.id ?? '');
  const [sender, setSender] = useState(current?.sender ?? '');
  const [creds, setCreds] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const p = providers.find((x) => x.id === provider);
  const label = CHANNELS.find((c) => c.id === channel)?.label ?? channel;

  const save = async () => {
    setSaving(true); setError('');
    try {
      await v2.post('/channels', { channel, provider, sender: sender || undefined, credentials: creds });
      toastManager.add({ title: `${label} connected`, type: 'success' });
      onSaved();
    } catch (e) { setError((e as Error).message); } finally { setSaving(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>Connect {label}</DialogTitle>
          <DialogDescription>Credentials are encrypted before they are stored, and never shown again.</DialogDescription>
        </DialogHeader>
        <DialogPanel className="flex flex-col gap-4">
          <Field>
            <FieldLabel>Provider</FieldLabel>
            <FilterSelect label="Provider" className="w-full" value={provider} onChange={(v) => { setProvider(v); setCreds({}); }}
              options={providers.map((x) => ({ value: x.id, label: x.label }))} />
          </Field>
          {p?.credential_fields.map((f) => (
            <Field key={f}>
              <FieldLabel>{f.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())}</FieldLabel>
              <Input type={/token|secret|key|password/i.test(f) ? 'password' : 'text'} autoComplete="off" value={creds[f] ?? ''} onChange={(e) => setCreds({ ...creds, [f]: e.target.value })} />
            </Field>
          ))}
          {provider !== 'device' && (
            <Field>
              <FieldLabel>Sender</FieldLabel>
              <Input value={sender} onChange={(e) => setSender(e.target.value)} placeholder={channel === 'sms' ? '+15551234567 or KORSEND' : 'Sender number or ID'} />
              <FieldDescription>The number or name people see. Some providers need one.</FieldDescription>
            </Field>
          )}
          {error && <p className="text-destructive-foreground text-sm">{error}</p>}
        </DialogPanel>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={save} loading={saving} disabled={!provider}>Connect</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function ComposeDialog({ open, onClose, onSent }: { open: boolean; onClose: () => void; onSent: () => void }) {
  const [channel, setChannel] = useState('sms');
  const [to, setTo] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const parts = useMemo(() => smsParts(text), [text]);
  const hint = CHANNELS.find((c) => c.id === channel)?.hint;

  const send = async () => {
    setSending(true); setError('');
    try {
      const { data } = await v2.post<{ id: string; status: string }>('/messages', { channel, to, text });
      toastManager.add({ title: 'Message queued', description: `Status: ${data.status}`, type: 'success' });
      setText(''); onSent(); onClose();
    } catch (e) { setError((e as Error).message); } finally { setSending(false); }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>Send a message</DialogTitle>
          <DialogDescription>A real message, sent through the channel's provider. Use your own number to test.</DialogDescription>
        </DialogHeader>
        <DialogPanel className="flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-2">
            {CHANNELS.filter((c) => !('soon' in c)).map((c) => (
              <button key={c.id} type="button" onClick={() => setChannel(c.id)}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors ${channel === c.id ? 'border-foreground bg-accent font-medium' : 'text-muted-foreground hover:bg-accent/50'}`}>
                <c.icon className="size-4" /> {c.label}
              </button>
            ))}
          </div>
          <Field>
            <FieldLabel>To</FieldLabel>
            <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder={channel === 'telegram' ? '123456789' : '+2348012345678'} />
            <FieldDescription>{hint}</FieldDescription>
          </Field>
          <Field>
            <FieldLabel>Message</FieldLabel>
            <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder="Your code is 482913" />
            {channel === 'sms' && (
              <FieldDescription>{text.length} characters · {parts.n} SMS part{parts.n === 1 ? '' : 's'}{!parts.gsm && text ? ' · has emoji or special letters, so each part is shorter' : ''}</FieldDescription>
            )}
          </Field>
          {error && <p className="text-destructive-foreground text-sm">{error}</p>}
        </DialogPanel>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={send} loading={sending} disabled={!to || !text}><Send /> Send</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

interface V2Device { id: string; name: string; phone_number: string; enabled: boolean; online: boolean; last_seen_at: string | null }

/** Phones you own that send SMS for this app (the device gateway). */
function DevicesCard() {
  const appId = useAppStore((s) => s.selectedApp?._id);
  const [devices, setDevices] = useState<V2Device[]>([]);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const load = () => v2.get<{ data: V2Device[] }>('/devices').then(({ data }) => setDevices(data.data)).catch(() => undefined);
  useEffect(() => { void load(); }, [appId]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = async () => {
    setError('');
    try {
      const { data } = await v2.post<V2Device & { token: string }>('/devices', { name, phone_number: phone });
      setToken(data.token); void load();
    } catch (e) { setError((e as Error).message); }
  };
  const remove = async (d: V2Device) => {
    if (!(await confirmAction({ title: `Remove ${d.name}?`, description: 'Messages waiting on this phone will be marked failed.', action: 'Remove phone', danger: true }))) return;
    await v2.delete(`/devices/${d.id}`).then(load).catch((e: Error) => toastManager.add({ title: 'Could not remove', description: e.message, type: 'error' }));
  };

  return (
    <Card>
      <CardHeader className="flex-row items-start gap-3">
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl border bg-muted"><Smartphone className="size-4.5" /></span>
        <div className="min-w-0 flex-1">
          <CardTitle>Phones you own</CardTitle>
          <CardDescription>Send SMS from Android phones with your own SIM, no provider needed. Pick "Phones you own" as the SMS provider to use them.</CardDescription>
        </div>
        <Button size="sm" variant="outline" onClick={() => { setAdding(true); setToken(''); setName(''); setPhone(''); }}><Plus /> Pair a phone</Button>
      </CardHeader>
      {devices.length > 0 && (
        <CardPanel className="pt-0">
          <Table>
            <TableBody>
              {devices.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="font-medium">{d.name}</TableCell>
                  <TableCell className="font-mono text-xs">{d.phone_number}</TableCell>
                  <TableCell><Badge variant={d.online ? 'success' : 'secondary'}>{d.online ? 'Online' : 'Offline'}</Badge></TableCell>
                  <TableCell className="text-muted-foreground text-xs">Seen <When at={d.last_seen_at} /></TableCell>
                  <TableCell className="text-end"><Button size="icon-xs" variant="ghost" aria-label="Remove phone" onClick={() => void remove(d)}><Trash2 /></Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardPanel>
      )}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>{token ? 'Phone paired' : 'Pair a phone'}</DialogTitle>
            <DialogDescription>{token ? 'Enter this device token in the Kor Send gateway app on the phone. It is shown once.' : 'The phone sends SMS from its own SIM, so normal carrier charges apply.'}</DialogDescription>
          </DialogHeader>
          <DialogPanel className="flex flex-col gap-4">
            {token ? (
              <div className="flex items-center gap-2 rounded-lg border bg-muted p-3"><code className="min-w-0 flex-1 break-all font-mono text-xs">{token}</code><CopyButton value={token} label="Copy device token" /></div>
            ) : (
              <>
                <Field><FieldLabel>Name</FieldLabel><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Office Android" /></Field>
                <Field><FieldLabel>Phone number</FieldLabel><Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+2348012345678" /></Field>
                {error && <p className="text-destructive-foreground text-sm">{error}</p>}
              </>
            )}
          </DialogPanel>
          <DialogFooter>
            {token ? <Button onClick={() => setAdding(false)}>Done</Button> : <><Button variant="ghost" onClick={() => setAdding(false)}>Cancel</Button><Button onClick={add} disabled={!name || !phone}>Pair phone</Button></>}
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </Card>
  );
}
