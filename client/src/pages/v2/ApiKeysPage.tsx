import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { Header } from '../../components/Header';
import { Button } from '@/coss/components/button';
import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from '@/coss/components/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/coss/components/table';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from '@/coss/components/dialog';
import { Field, FieldDescription, FieldLabel } from '@/coss/components/field';
import { Input } from '@/coss/components/input';
import { Badge } from '@/coss/components/badge';
import { RadioGroup, Radio } from '@/coss/components/radio-group';
import { Label } from '@/coss/components/label';
import { Alert, AlertDescription } from '@/coss/components/alert';
import { toastManager } from '@/coss/components/toast';
import { v2, v2List } from '../../api/v2';
import { useAppStore } from '../../store/appStore';
import {
  CopyButton, EmptyState, ErrorNote, FilterSelect, Mono, NeedsApp, Page, PageTitle, RowsSkeleton, When,
  confirmAction, useQueryState, useV2List,
} from '../../shell/kit';

interface V2Key { id: string; name: string; permission: 'full_access' | 'sending_access'; domain_id: string | null; token_prefix: string; last_used_at: string | null; created_at: string }

/** API keys: the app's original v1 key, and scoped v2 keys you can create and revoke. */
export function ApiKeysPage() {
  const app = useAppStore((s) => s.selectedApp);
  const list = useV2List<V2Key>('/api-keys');
  const [adding, setAdding] = useQueryState('new', '');
  const [showV1, setShowV1] = useState(false);

  const revoke = async (k: V2Key) => {
    if (!(await confirmAction({ title: `Revoke "${k.name}"?`, description: 'Anything using this key stops working straight away. This cannot be undone.', action: 'Revoke key', danger: true }))) return;
    try { await v2.delete(`/api-keys/${k.id}`); list.setRows(list.rows.filter((x) => x.id !== k.id)); toastManager.add({ title: 'Key revoked', type: 'success' }); }
    catch (e) { toastManager.add({ title: 'Could not revoke', description: (e as Error).message, type: 'error' }); }
  };

  return (
    <>
      <Header actions={<Button size="sm" onClick={() => setAdding('1')}><Plus /> <span className="max-sm:hidden">Create key</span></Button>} />
      <Page>
        <PageTitle title="API keys" description={<>Keys are per app. Send them as <Mono>Authorization: Bearer …</Mono>. Give each service its own key, and use a sending-only key anywhere it could leak.</>} />
        <NeedsApp>
          {app && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">App key <Badge variant="outline">v1 and v2</Badge></CardTitle>
                <CardDescription>The key this app has had from the start. It has full access and works on both <Link to="/versions" className="underline underline-offset-4">API versions</Link>, so existing v1 integrations keep working.</CardDescription>
              </CardHeader>
              <CardPanel className="flex items-center gap-2 pt-0">
                <code className="min-w-0 flex-1 truncate rounded-md bg-muted px-2.5 py-2 font-mono text-xs">{showV1 ? app.api_key : app.api_key.slice(0, 6) + '•'.repeat(24)}</code>
                <Button size="icon-sm" variant="ghost" aria-label={showV1 ? 'Hide key' : 'Show key'} onClick={() => setShowV1((v) => !v)}>{showV1 ? <EyeOff /> : <Eye />}</Button>
                <CopyButton value={app.api_key} label="Copy app key" />
              </CardPanel>
            </Card>
          )}

          {list.error && <ErrorNote error={list.error} onRetry={list.reload} />}
          <Card className="overflow-hidden p-0">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <div><div className="font-medium text-sm">Scoped keys</div><div className="text-muted-foreground text-xs">Start with <Mono>ks_live_</Mono>. Shown once when created.</div></div>
            </div>
            {list.loading && list.rows.length === 0 ? <RowsSkeleton cols={4} /> : list.rows.length === 0 ? (
              <EmptyState icon={KeyRound} title="No scoped keys yet" description="Create one per service, so you can revoke one without touching the others." action={<Button onClick={() => setAdding('1')}><Plus /> Create key</Button>} />
            ) : (
              <Table>
                <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Key</TableHead><TableHead>Access</TableHead><TableHead>Last used</TableHead><TableHead /></TableRow></TableHeader>
                <TableBody>
                  {list.rows.map((k) => (
                    <TableRow key={k.id}>
                      <TableCell className="font-medium">{k.name}</TableCell>
                      <TableCell><Mono>{k.token_prefix}…</Mono></TableCell>
                      <TableCell><Badge variant={k.permission === 'full_access' ? 'warning' : 'info'}>{k.permission === 'full_access' ? 'Full access' : k.domain_id ? 'Sending, one domain' : 'Sending only'}</Badge></TableCell>
                      <TableCell><When at={k.last_used_at} /></TableCell>
                      <TableCell className="text-end"><Button size="icon-xs" variant="ghost" aria-label={`Revoke ${k.name}`} onClick={() => void revoke(k)}><Trash2 /></Button></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        </NeedsApp>
      </Page>
      <CreateKey open={adding === '1'} onClose={() => setAdding('')} onCreated={list.reload} />
    </>
  );
}

function CreateKey({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const [name, setName] = useState('');
  const [permission, setPermission] = useState<'full_access' | 'sending_access'>('sending_access');
  const [domain, setDomain] = useState('any');
  const [domains, setDomains] = useState<{ id: string; name: string; status: string }[]>([]);
  const [token, setToken] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(''); setToken(''); setError(''); setPermission('sending_access'); setDomain('any');
    v2List<{ id: string; name: string; status: string }>('/domains', { limit: 100 }).then((l) => setDomains(l.data)).catch(() => setDomains([]));
  }, [open]);

  const create = async () => {
    setSaving(true); setError('');
    try {
      const { data } = await v2.post<V2Key & { token: string }>('/api-keys', { name, permission, domain_id: permission === 'sending_access' && domain !== 'any' ? domain : undefined });
      setToken(data.token); onCreated();
    } catch (e) { setError((e as Error).message); } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>{token ? 'Copy your new key' : 'Create an API key'}</DialogTitle>
          <DialogDescription>{token ? 'This is the only time it is shown. Store it in your secrets manager.' : 'Name it after the service that will use it.'}</DialogDescription>
        </DialogHeader>
        <DialogPanel className="flex flex-col gap-4">
          {token ? (
            <>
              <div className="flex items-center gap-2 rounded-lg border bg-muted p-3"><code className="min-w-0 flex-1 break-all font-mono text-xs">{token}</code><CopyButton value={token} label="Copy key" /></div>
              <Alert variant="warning"><TriangleAlert /><AlertDescription>Don't put it in frontend code or a public repository.</AlertDescription></Alert>
            </>
          ) : (
            <>
              <Field><FieldLabel>Name</FieldLabel><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Checkout service" autoFocus maxLength={50} /></Field>
              <Field>
                <FieldLabel>Access</FieldLabel>
                <RadioGroup value={permission} onValueChange={(v) => setPermission(v as typeof permission)} className="w-full gap-2">
                  <Label className="flex items-start gap-3 rounded-xl border p-3 font-normal has-data-checked:border-foreground">
                    <Radio value="sending_access" className="mt-0.5" />
                    <span><span className="block font-medium">Sending only</span><span className="text-muted-foreground text-xs">Can send emails and messages. Can't read logs or change settings.</span></span>
                  </Label>
                  <Label className="flex items-start gap-3 rounded-xl border p-3 font-normal has-data-checked:border-foreground">
                    <Radio value="full_access" className="mt-0.5" />
                    <span><span className="block font-medium">Full access</span><span className="text-muted-foreground text-xs">Everything, including domains, webhooks, contacts and other keys.</span></span>
                  </Label>
                </RadioGroup>
              </Field>
              {permission === 'sending_access' && (
                <Field>
                  <FieldLabel>Domain</FieldLabel>
                  <FilterSelect label="Domain" className="w-full" value={domain} onChange={setDomain}
                    options={[{ value: 'any', label: 'Any domain of this app' }, ...domains.map((d) => ({ value: d.id, label: d.name }))]} />
                  <FieldDescription>Limit the key to sending from one domain.</FieldDescription>
                </Field>
              )}
              {error && <p className="text-destructive-foreground text-sm">{error}</p>}
            </>
          )}
        </DialogPanel>
        <DialogFooter>
          {token ? <Button onClick={onClose}>Done</Button> : <><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={create} loading={saving} disabled={!name}>Create key</Button></>}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
