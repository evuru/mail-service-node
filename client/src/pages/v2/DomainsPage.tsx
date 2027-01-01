import { useEffect, useState } from 'react';
import { Globe, Plus, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { Header } from '../../components/Header';
import { Button } from '@/coss/components/button';
import { Card } from '@/coss/components/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/coss/components/table';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from '@/coss/components/dialog';
import { Sheet, SheetDescription, SheetHeader, SheetPanel, SheetPopup, SheetTitle } from '@/coss/components/sheet';
import { Field, FieldDescription, FieldLabel } from '@/coss/components/field';
import { Input } from '@/coss/components/input';
import { Switch } from '@/coss/components/switch';
import { Label } from '@/coss/components/label';
import { toastManager } from '@/coss/components/toast';
import { v2 } from '../../api/v2';
import {
  CopyButton, EmptyState, ErrorNote, Mono, NeedsApp, Page, PageTitle, RowsSkeleton, StatusBadge, When,
  confirmAction, useQueryState, useV2List,
} from '../../shell/kit';

interface DnsRecord { record: string; name: string; type: string; value: string; required: boolean; status: string }
interface V2Domain {
  id: string; name: string; status: string; records?: DnsRecord[]; open_tracking?: boolean; click_tracking?: boolean;
  last_checked_at?: string | null; created_at?: string; bimi?: unknown;
}

/** Sending domains: add one, publish the DNS records, verify, then send from it. */
export function DomainsPage() {
  const list = useV2List<V2Domain>('/domains');
  const [adding, setAdding] = useQueryState('new', '');
  const [openId, setOpenId] = useQueryState('domain', '');

  return (
    <>
      <Header actions={<Button size="sm" onClick={() => setAdding('1')}><Plus /> <span className="max-sm:hidden">Add domain</span></Button>} />
      <Page>
        <PageTitle title="Domains" description="Send from your own domain. Add it, publish the DKIM, SPF and DMARC records we give you at your DNS host, then verify. Verified domains are signed with DKIM, so mail lands in the inbox." />
        <NeedsApp>
          {list.error && <ErrorNote error={list.error} onRetry={list.reload} />}
          <Card className="overflow-hidden p-0">
            {list.loading && list.rows.length === 0 ? <RowsSkeleton cols={3} /> : list.rows.length === 0 ? (
              <EmptyState icon={Globe} title="No domains yet" description="Add the domain you send from, like mail.yourcompany.com."
                action={<Button onClick={() => setAdding('1')}><Plus /> Add domain</Button>} />
            ) : (
              <Table>
                <TableHeader><TableRow><TableHead>Domain</TableHead><TableHead>Status</TableHead><TableHead className="text-end">Added</TableHead></TableRow></TableHeader>
                <TableBody>
                  {list.rows.map((d) => (
                    <TableRow key={d.id} onClick={() => setOpenId(d.id)} className="cursor-pointer">
                      <TableCell className="font-medium"><span className="inline-flex items-center gap-2"><Globe className="size-4 text-muted-foreground" />{d.name}</span></TableCell>
                      <TableCell><StatusBadge status={d.status} /></TableCell>
                      <TableCell className="text-end"><When at={d.created_at} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        </NeedsApp>
      </Page>
      <AddDomain open={adding === '1'} onClose={() => setAdding('')} onAdded={(id) => { setAdding(''); list.reload(); setOpenId(id); }} />
      <DomainSheet id={openId} onClose={() => setOpenId('')} onChange={list.reload} />
    </>
  );
}

function AddDomain({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (id: string) => void }) {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const add = async () => {
    setSaving(true); setError('');
    try { const { data } = await v2.post<V2Domain>('/domains', { name: name.trim().toLowerCase() }); setName(''); onAdded(data.id); }
    catch (e) { setError((e as Error).message); } finally { setSaving(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogPopup>
        <DialogHeader><DialogTitle>Add a domain</DialogTitle><DialogDescription>Use a subdomain, like send.yourcompany.com, to keep your main domain's reputation separate.</DialogDescription></DialogHeader>
        <DialogPanel>
          <Field>
            <FieldLabel>Domain</FieldLabel>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="send.yourcompany.com" autoFocus onKeyDown={(e) => { if (e.key === 'Enter' && name) void add(); }} />
            <FieldDescription>You'll get the DNS records to add next.</FieldDescription>
          </Field>
          {error && <p className="mt-3 text-destructive-foreground text-sm">{error}</p>}
        </DialogPanel>
        <DialogFooter><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={add} loading={saving} disabled={!name}>Add domain</Button></DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function DomainSheet({ id, onClose, onChange }: { id: string; onClose: () => void; onChange: () => void }) {
  const [d, setD] = useState<V2Domain | null>(null);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (!id) return;
    setD(null); setError('');
    v2.get<V2Domain>(`/domains/${id}`).then(({ data }) => setD(data)).catch((e: Error) => setError(e.message));
  }, [id]);

  const verify = async () => {
    setChecking(true);
    try {
      const { data } = await v2.post<V2Domain>(`/domains/${id}/verify`);
      const fresh = await v2.get<V2Domain>(`/domains/${id}`);
      setD(fresh.data); onChange();
      toastManager.add({ title: data.status === 'verified' ? 'Domain verified' : 'Not verified yet', description: data.status === 'verified' ? 'You can send from it now.' : 'DNS changes can take up to a few hours to show.', type: data.status === 'verified' ? 'success' : 'warning' });
    } catch (e) { toastManager.add({ title: 'Could not check DNS', description: (e as Error).message, type: 'error' }); }
    finally { setChecking(false); }
  };
  const setTracking = async (key: 'open_tracking' | 'click_tracking', value: boolean) => {
    try { const { data } = await v2.patch<V2Domain>(`/domains/${id}`, { [key]: value }); setD((x) => (x ? { ...x, ...data } : x)); }
    catch (e) { toastManager.add({ title: 'Could not save', description: (e as Error).message, type: 'error' }); }
  };
  const remove = async () => {
    if (!d || !(await confirmAction({ title: `Remove ${d.name}?`, description: 'Emails from this domain will fail until you add and verify it again.', action: 'Remove domain', danger: true }))) return;
    await v2.delete(`/domains/${id}`).then(() => { onChange(); onClose(); }).catch((e: Error) => toastManager.add({ title: 'Could not remove', description: e.message, type: 'error' }));
  };

  return (
    <Sheet open={!!id} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetPopup side="right" className="w-full max-w-2xl">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2 pe-8">{d?.name ?? 'Domain'} {d && <StatusBadge status={d.status} />}</SheetTitle>
          <SheetDescription>{d?.last_checked_at ? <>Last checked <When at={d.last_checked_at} /></> : 'Add these records at your DNS host, then verify.'}</SheetDescription>
        </SheetHeader>
        <SheetPanel className="flex flex-col gap-6">
          {error && <ErrorNote error={error} />}
          {d && (
            <>
              <div className="flex flex-wrap gap-2">
                <Button onClick={verify} loading={checking}><ShieldCheck /> Verify DNS records</Button>
                <Button variant="ghost" onClick={remove}><Trash2 /> Remove</Button>
              </div>
              <div className="flex flex-col gap-3">
                <h3 className="font-medium text-sm">DNS records</h3>
                {(d.records ?? []).map((r) => (
                  <div key={r.record + r.name} className="rounded-xl border p-3">
                    <div className="mb-2 flex items-center gap-2"><span className="font-medium text-sm">{r.record}</span><Mono>{r.type}</Mono>{!r.required && <span className="text-muted-foreground text-xs">recommended</span>}<span className="ms-auto"><StatusBadge status={r.status} /></span></div>
                    <div className="grid grid-cols-[4rem_1fr_auto] items-center gap-x-2 gap-y-1 text-xs">
                      <span className="text-muted-foreground">Name</span><code className="truncate font-mono">{r.name}</code><CopyButton value={r.name} label="Copy name" />
                      <span className="text-muted-foreground">Value</span><code className="break-all font-mono">{r.value}</code><CopyButton value={r.value} label="Copy value" />
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex flex-col gap-3">
                <h3 className="font-medium text-sm">Tracking</h3>
                <Label className="flex items-center justify-between gap-4 rounded-xl border p-3 font-normal">
                  <span><span className="block font-medium">Open tracking</span><span className="text-muted-foreground text-xs">Adds a 1 pixel image to see when an email is opened.</span></span>
                  <Switch checked={!!d.open_tracking} onCheckedChange={(v) => void setTracking('open_tracking', v)} />
                </Label>
                <Label className="flex items-center justify-between gap-4 rounded-xl border p-3 font-normal">
                  <span><span className="block font-medium">Click tracking</span><span className="text-muted-foreground text-xs">Rewrites links to count clicks before sending people on.</span></span>
                  <Switch checked={!!d.click_tracking} onCheckedChange={(v) => void setTracking('click_tracking', v)} />
                </Label>
              </div>
              <p className="text-muted-foreground text-xs">Want your logo beside your emails in Gmail and Apple Mail? Set up BIMI under <Mono>/v2/bimi</Mono> once DMARC is at quarantine or reject.</p>
            </>
          )}
          {!d && !error && <RowsSkeleton rows={4} cols={2} />}
          <Button variant="ghost" size="sm" className="self-start" onClick={() => id && v2.get<V2Domain>(`/domains/${id}`).then(({ data }) => setD(data))}><RefreshCw /> Refresh</Button>
        </SheetPanel>
      </SheetPopup>
    </Sheet>
  );
}
