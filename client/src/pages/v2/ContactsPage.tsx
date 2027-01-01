import { useRef, useState } from 'react';
import { FileUp, Layers, Plus, Search, Tag, Trash2, Users } from 'lucide-react';
import { Header } from '../../components/Header';
import { Button } from '@/coss/components/button';
import { Card } from '@/coss/components/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/coss/components/table';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/coss/components/tabs';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from '@/coss/components/dialog';
import { Field, FieldDescription, FieldLabel } from '@/coss/components/field';
import { Input } from '@/coss/components/input';
import { Badge } from '@/coss/components/badge';
import { toastManager } from '@/coss/components/toast';
import { v2 } from '../../api/v2';
import {
  EmptyState, ErrorNote, FilterSelect, LoadMore, NeedsApp, Page, PageTitle, RowsSkeleton, When,
  confirmAction, useQueryState, useV2List,
} from '../../shell/kit';

interface V2Contact { id: string; email: string; first_name: string | null; last_name: string | null; unsubscribed: boolean; segment_ids: string[]; created_at: string }
interface V2Segment { id: string; name: string; created_at: string }
interface V2Topic { id: string; name: string; description: string; default_subscription: string; visibility: string; created_at: string }

/** The people you send to: contacts, the segments they are in, and the topics they subscribe to. */
export function ContactsPage() {
  const [tab, setTab] = useQueryState('tab', 'contacts');
  const [segment, setSegment] = useQueryState('segment', 'all');
  const [email, setEmail] = useState('');
  const [search, setSearch] = useState('');
  const contacts = useV2List<V2Contact>('/contacts', { segment_id: segment === 'all' ? undefined : segment, email: search || undefined });
  const segments = useV2List<V2Segment>('/segments');
  const topics = useV2List<V2Topic>('/topics');
  const [adding, setAdding] = useState<'contact' | 'import' | 'segment' | 'topic' | null>(null);

  const names = Object.fromEntries(segments.rows.map((s) => [s.id, s.name]));
  const del = async (kind: 'contacts' | 'segments' | 'topics', id: string, label: string, reload: () => void) => {
    if (!(await confirmAction({ title: `Delete ${label}?`, description: kind === 'contacts' ? 'The contact and their subscriptions are removed.' : 'Contacts are kept. Only the grouping is removed.', action: 'Delete', danger: true }))) return;
    try { await v2.delete(`/${kind}/${id}`); reload(); } catch (e) { toastManager.add({ title: 'Could not delete', description: (e as Error).message, type: 'error' }); }
  };

  return (
    <>
      <Header actions={
        <>
          <Button size="sm" variant="outline" onClick={() => setAdding('import')}><FileUp /> <span className="max-sm:hidden">Import CSV</span></Button>
          <Button size="sm" onClick={() => setAdding('contact')}><Plus /> <span className="max-sm:hidden">Add contact</span></Button>
        </>
      } />
      <Page>
        <PageTitle title="Contacts" description="Keep your audience here: add or import contacts, group them in segments, and let them choose topics. Every email you send has a working unsubscribe link." />
        <NeedsApp>
          <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
            <TabsList variant="underline" className="mb-4">
              <TabsTab value="contacts">Contacts</TabsTab>
              <TabsTab value="segments">Segments <Badge variant="secondary" size="sm">{segments.rows.length}</Badge></TabsTab>
              <TabsTab value="topics">Topics <Badge variant="secondary" size="sm">{topics.rows.length}</Badge></TabsTab>
            </TabsList>

            <TabsPanel value="contacts" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <form className="flex w-full max-w-xs" onSubmit={(e) => { e.preventDefault(); setSearch(email.trim()); }}>
                  <div className="relative w-full">
                    <Search className="-translate-y-1/2 absolute start-2.5 top-1/2 z-10 size-4 text-muted-foreground" />
                    <Input size="sm" className="*:data-[slot=input]:ps-8" placeholder="Find by exact email" value={email} onChange={(e) => { setEmail(e.target.value); if (!e.target.value) setSearch(''); }} />
                  </div>
                </form>
                <FilterSelect label="Segment" value={segment} onChange={setSegment} options={[{ value: 'all', label: 'All contacts' }, ...segments.rows.map((s) => ({ value: s.id, label: s.name }))]} />
              </div>
              {contacts.error && <ErrorNote error={contacts.error} onRetry={contacts.reload} />}
              <Card className="overflow-hidden p-0">
                {contacts.loading && contacts.rows.length === 0 ? <RowsSkeleton /> : contacts.rows.length === 0 ? (
                  <EmptyState icon={Users} title={search ? 'No contact with that email' : 'No contacts yet'} description="Add people one by one, or import a CSV with an email column."
                    action={<div className="flex gap-2"><Button variant="outline" onClick={() => setAdding('import')}><FileUp /> Import CSV</Button><Button onClick={() => setAdding('contact')}><Plus /> Add contact</Button></div>} />
                ) : (
                  <Table>
                    <TableHeader><TableRow><TableHead>Email</TableHead><TableHead>Name</TableHead><TableHead>Segments</TableHead><TableHead>Status</TableHead><TableHead>Added</TableHead><TableHead /></TableRow></TableHeader>
                    <TableBody>
                      {contacts.rows.map((c) => (
                        <TableRow key={c.id}>
                          <TableCell className="font-medium">{c.email}</TableCell>
                          <TableCell className="text-muted-foreground">{[c.first_name, c.last_name].filter(Boolean).join(' ') || '—'}</TableCell>
                          <TableCell><div className="flex flex-wrap gap-1">{c.segment_ids.slice(0, 3).map((id) => <Badge key={id} variant="outline">{names[id] ?? 'segment'}</Badge>)}</div></TableCell>
                          <TableCell>{c.unsubscribed ? <Badge variant="secondary">Unsubscribed</Badge> : <Badge variant="success">Subscribed</Badge>}</TableCell>
                          <TableCell><When at={c.created_at} /></TableCell>
                          <TableCell className="text-end"><Button size="icon-xs" variant="ghost" aria-label={`Delete ${c.email}`} onClick={() => void del('contacts', c.id, c.email, contacts.reload)}><Trash2 /></Button></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
                <LoadMore hasMore={contacts.hasMore} loading={contacts.loading} onClick={contacts.more} />
              </Card>
            </TabsPanel>

            <TabsPanel value="segments" className="flex flex-col gap-3">
              <Button size="sm" variant="outline" className="self-start" onClick={() => setAdding('segment')}><Plus /> New segment</Button>
              <Card className="overflow-hidden p-0">
                {segments.rows.length === 0 ? <EmptyState icon={Layers} title="No segments yet" description="Segments group contacts, like Customers or Beta testers. Broadcasts go to a segment." /> : (
                  <Table>
                    <TableBody>
                      {segments.rows.map((s) => (
                        <TableRow key={s.id}>
                          <TableCell className="font-medium">{s.name}</TableCell>
                          <TableCell><Button size="xs" variant="ghost" onClick={() => { setSegment(s.id); setTab('contacts'); }}>View contacts</Button></TableCell>
                          <TableCell><When at={s.created_at} /></TableCell>
                          <TableCell className="text-end"><Button size="icon-xs" variant="ghost" aria-label={`Delete ${s.name}`} onClick={() => void del('segments', s.id, s.name, segments.reload)}><Trash2 /></Button></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </Card>
            </TabsPanel>

            <TabsPanel value="topics" className="flex flex-col gap-3">
              <Button size="sm" variant="outline" className="self-start" onClick={() => setAdding('topic')}><Plus /> New topic</Button>
              <Card className="overflow-hidden p-0">
                {topics.rows.length === 0 ? <EmptyState icon={Tag} title="No topics yet" description="Topics let people pick what they hear about, like Product news or Weekly tips, on their unsubscribe page." /> : (
                  <Table>
                    <TableBody>
                      {topics.rows.map((t) => (
                        <TableRow key={t.id}>
                          <TableCell><div className="font-medium">{t.name}</div><div className="text-muted-foreground text-xs">{t.description}</div></TableCell>
                          <TableCell><Badge variant="outline">{t.default_subscription === 'opt_in' ? 'Subscribed by default' : 'Opt in only'}</Badge></TableCell>
                          <TableCell><Badge variant="secondary" className="capitalize">{t.visibility}</Badge></TableCell>
                          <TableCell className="text-end"><Button size="icon-xs" variant="ghost" aria-label={`Delete ${t.name}`} onClick={() => void del('topics', t.id, t.name, topics.reload)}><Trash2 /></Button></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </Card>
            </TabsPanel>
          </Tabs>
        </NeedsApp>
      </Page>

      <AddContact open={adding === 'contact'} segments={segments.rows} onClose={() => setAdding(null)} onDone={contacts.reload} />
      <ImportCsv open={adding === 'import'} segments={segments.rows} onClose={() => setAdding(null)} onDone={contacts.reload} />
      <NameDialog open={adding === 'segment'} title="New segment" placeholder="Customers" onClose={() => setAdding(null)}
        onSave={async (name) => { await v2.post('/segments', { name }); segments.reload(); }} />
      <NameDialog open={adding === 'topic'} title="New topic" placeholder="Product news" describe onClose={() => setAdding(null)}
        onSave={async (name, description) => { await v2.post('/topics', { name, description }); topics.reload(); }} />
    </>
  );
}

function AddContact({ open, segments, onClose, onDone }: { open: boolean; segments: V2Segment[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ email: '', first_name: '', last_name: '', segment: 'none' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true); setError('');
    try {
      await v2.post('/contacts', { email: f.email, first_name: f.first_name || undefined, last_name: f.last_name || undefined, segment_ids: f.segment !== 'none' ? [f.segment] : undefined });
      toastManager.add({ title: 'Contact added', type: 'success' });
      setF({ email: '', first_name: '', last_name: '', segment: 'none' }); onDone(); onClose();
    } catch (e) { setError((e as Error).message); } finally { setSaving(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogPopup>
        <DialogHeader><DialogTitle>Add a contact</DialogTitle><DialogDescription>Only add people who agreed to hear from you.</DialogDescription></DialogHeader>
        <DialogPanel className="flex flex-col gap-4">
          <Field><FieldLabel>Email</FieldLabel><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="ada@example.com" autoFocus /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field><FieldLabel>First name</FieldLabel><Input value={f.first_name} onChange={(e) => setF({ ...f, first_name: e.target.value })} /></Field>
            <Field><FieldLabel>Last name</FieldLabel><Input value={f.last_name} onChange={(e) => setF({ ...f, last_name: e.target.value })} /></Field>
          </div>
          <Field><FieldLabel>Segment</FieldLabel><FilterSelect label="Segment" className="w-full" value={f.segment} onChange={(v) => setF({ ...f, segment: v })} options={[{ value: 'none', label: 'None' }, ...segments.map((s) => ({ value: s.id, label: s.name }))]} /></Field>
          {error && <p className="text-destructive-foreground text-sm">{error}</p>}
        </DialogPanel>
        <DialogFooter><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={save} loading={saving} disabled={!f.email}>Add contact</Button></DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function ImportCsv({ open, segments, onClose, onDone }: { open: boolean; segments: V2Segment[]; onClose: () => void; onDone: () => void }) {
  const [csv, setCsv] = useState('');
  const [file, setFile] = useState('');
  const [segment, setSegment] = useState('none');
  const [result, setResult] = useState<{ created: number; updated: number; skipped: number; ignored_columns: string[] } | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const rows = csv ? csv.trim().split(/\r?\n/).length - 1 : 0;

  const pick = async (f?: File) => {
    setError(''); setResult(null);
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { setError('The file is over 5 MB. Split it into smaller files.'); return; }
    setCsv(await f.text()); setFile(f.name);
  };
  const run = async () => {
    setSaving(true); setError('');
    try { const { data } = await v2.post('/contacts/imports', { csv, segment_id: segment !== 'none' ? segment : undefined }); setResult(data); onDone(); }
    catch (e) { setError((e as Error).message); } finally { setSaving(false); }
  };
  const close = () => { setCsv(''); setFile(''); setResult(null); setError(''); onClose(); };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) close(); }}>
      <DialogPopup>
        <DialogHeader><DialogTitle>Import contacts</DialogTitle><DialogDescription>A CSV with a header row and an email column. first_name, last_name, unsubscribed and your contact properties are read too. Existing emails are updated.</DialogDescription></DialogHeader>
        <DialogPanel className="flex flex-col gap-4">
          {result ? (
            <div className="grid grid-cols-3 gap-2 text-center">
              {[['Added', result.created], ['Updated', result.updated], ['Skipped', result.skipped]].map(([l, n]) => (
                <div key={l as string} className="rounded-xl border p-3"><div className="font-semibold text-xl tabular-nums">{n}</div><div className="text-muted-foreground text-xs">{l}</div></div>
              ))}
              {result.ignored_columns.length > 0 && <p className="col-span-3 text-start text-muted-foreground text-xs">Ignored columns: {result.ignored_columns.join(', ')}. Add them as contact properties to keep them.</p>}
            </div>
          ) : (
            <>
              <button type="button" onClick={() => ref.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void pick(e.dataTransfer.files[0]); }}
                className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-8 text-center hover:bg-accent/50">
                <FileUp className="size-5 text-muted-foreground" />
                <span className="font-medium text-sm">{file || 'Drop a CSV here or choose a file'}</span>
                <span className="text-muted-foreground text-xs">{file ? `${rows} rows` : 'Up to 5 MB'}</span>
              </button>
              <input ref={ref} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
              <Field><FieldLabel>Add everyone to a segment</FieldLabel><FilterSelect label="Segment" className="w-full" value={segment} onChange={setSegment} options={[{ value: 'none', label: 'No segment' }, ...segments.map((s) => ({ value: s.id, label: s.name }))]} /><FieldDescription>Optional.</FieldDescription></Field>
            </>
          )}
          {error && <p className="text-destructive-foreground text-sm">{error}</p>}
        </DialogPanel>
        <DialogFooter>{result ? <Button onClick={close}>Done</Button> : <><Button variant="ghost" onClick={close}>Cancel</Button><Button onClick={run} loading={saving} disabled={!csv}>Import {rows > 0 ? rows : ''}</Button></>}</DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function NameDialog({ open, title, placeholder, describe, onClose, onSave }: {
  open: boolean; title: string; placeholder: string; describe?: boolean; onClose: () => void; onSave: (name: string, description?: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const save = async () => {
    setError('');
    try { await onSave(name, describe ? description : undefined); setName(''); setDescription(''); onClose(); }
    catch (e) { setError((e as Error).message); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogPopup>
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <DialogPanel className="flex flex-col gap-4">
          <Field><FieldLabel>Name</FieldLabel><Input value={name} onChange={(e) => setName(e.target.value)} placeholder={placeholder} autoFocus /></Field>
          {describe && <Field><FieldLabel>Description</FieldLabel><Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What people get, and how often" /></Field>}
          {error && <p className="text-destructive-foreground text-sm">{error}</p>}
        </DialogPanel>
        <DialogFooter><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={save} disabled={!name}>Create</Button></DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
