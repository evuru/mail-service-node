import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, RefreshCw, Send, Paperclip, Ban } from 'lucide-react';
import { Header } from '../../components/Header';
import { Button } from '@/coss/components/button';
import { Card } from '@/coss/components/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/coss/components/table';
import { Sheet, SheetDescription, SheetHeader, SheetPanel, SheetPopup, SheetTitle } from '@/coss/components/sheet';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/coss/components/tabs';
import { toastManager } from '@/coss/components/toast';
import { v2 } from '../../api/v2';
import {
  CopyButton, EmptyState, ErrorNote, LoadMore, Mono, NeedsApp, Page, PageTitle, RowsSkeleton, StatusBadge, When,
  confirmAction, useQueryState, useV2List,
} from '../../shell/kit';

export interface V2Email {
  id: string; from: string; to: string[]; cc: string[]; bcc: string[]; reply_to: string[]; subject: string;
  html: string | null; text: string | null; tags: { name: string; value: string }[];
  attachments: { filename: string; content_type: string | null; size: number }[];
  alias: string | null; template: { id?: string; slug?: string; version?: number } | null; last_event: string;
  scheduled_at: string | null; sent_at: string | null; created_at: string; message_id: string | null; broadcast_id: string | null;
}
interface V2Event { id: string; type: string; data: Record<string, unknown> | null; created_at: string }

/** Emails sent through /v2/emails, with each one's delivery events. */
export function EmailsPage() {
  const list = useV2List<V2Email>('/emails');
  const [openId, setOpenId] = useQueryState('email', '');

  return (
    <>
      <Header actions={<Button variant="outline" size="sm" onClick={list.reload} aria-label="Refresh"><RefreshCw className={list.loading ? 'animate-spin' : ''} /><span className="max-sm:hidden">Refresh</span></Button>} />
      <Page>
        <PageTitle
          title="Emails"
          description={<>Every email sent with <Mono>POST /v2/emails</Mono>, newest first. Open one to see what happened to it. Emails sent through v1 are in <Link to="/logs" className="underline underline-offset-4">Send logs</Link>.</>}
        />
        <NeedsApp>
          {list.error && <ErrorNote error={list.error} onRetry={list.reload} />}
          <Card className="overflow-hidden p-0">
            {list.loading && list.rows.length === 0 ? <RowsSkeleton /> : list.rows.length === 0 ? (
              <EmptyState icon={Mail} title="No emails yet" description={<>Send your first one with the API or an SDK. It shows up here within a second.</>}
                action={<Button variant="outline" render={<Link to="/versions" />}><Send /> See the v2 quickstart</Button>} />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>To</TableHead>
                    <TableHead>Subject</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-end">Sent</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.rows.map((e) => (
                    <TableRow key={e.id} onClick={() => setOpenId(e.id)} className="cursor-pointer">
                      <TableCell className="max-w-56 truncate font-medium">{e.to.join(', ')}</TableCell>
                      <TableCell className="max-w-80 truncate text-muted-foreground">
                        {e.attachments.length > 0 && <Paperclip className="me-1 inline size-3.5" />}{e.subject || '(no subject)'}
                      </TableCell>
                      <TableCell><StatusBadge status={e.last_event} /></TableCell>
                      <TableCell className="text-end"><When at={e.sent_at ?? e.scheduled_at ?? e.created_at} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            <LoadMore hasMore={list.hasMore} loading={list.loading} onClick={list.more} />
          </Card>
        </NeedsApp>
      </Page>
      <EmailSheet id={openId} onClose={() => setOpenId('')} onChange={list.reload} />
    </>
  );
}

function EmailSheet({ id, onClose, onChange }: { id: string; onClose: () => void; onChange: () => void }) {
  const [email, setEmail] = useState<V2Email | null>(null);
  const [events, setEvents] = useState<V2Event[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    setEmail(null); setEvents([]); setError('');
    Promise.all([v2.get<V2Email>(`/emails/${id}`), v2.get<{ data: V2Event[] }>(`/emails/${id}/events`)])
      .then(([e, ev]) => { setEmail(e.data); setEvents(ev.data.data); })
      .catch((e: Error) => setError(e.message));
  }, [id]);

  const cancel = async () => {
    if (!email || !(await confirmAction({ title: 'Cancel this scheduled email?', description: 'It will not be sent. You can send it again later.', action: 'Cancel email', danger: true }))) return;
    try {
      await v2.post(`/emails/${email.id}/cancel`);
      toastManager.add({ title: 'Email canceled', type: 'success' });
      onChange(); onClose();
    } catch (e) { toastManager.add({ title: 'Could not cancel', description: (e as Error).message, type: 'error' }); }
  };

  return (
    <Sheet open={!!id} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetPopup side="right" className="w-full max-w-2xl">
        <SheetHeader>
          <SheetTitle className="pe-8">{email?.subject || (error ? 'Email' : 'Loading…')}</SheetTitle>
          {email && <SheetDescription>To {email.to.join(', ')} · from {email.from}</SheetDescription>}
        </SheetHeader>
        <SheetPanel className="flex flex-col gap-5">
          {error && <ErrorNote error={error} />}
          {email && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={email.last_event} />
                {email.template?.slug && <Mono>template {email.template.slug}{email.template.version ? ` v${email.template.version}` : ''}</Mono>}
                {email.alias && <Mono>alias {email.alias}</Mono>}
                {email.tags.map((t) => <Mono key={t.name}>{t.name}={t.value}</Mono>)}
                {email.last_event === 'scheduled' && <Button size="xs" variant="destructive-outline" className="ms-auto" onClick={cancel}><Ban /> Cancel</Button>}
              </div>

              <dl className="grid grid-cols-[7rem_1fr] gap-x-4 gap-y-2 text-sm">
                <dt className="text-muted-foreground">Email ID</dt><dd className="flex items-center gap-1"><Mono>{email.id}</Mono><CopyButton value={email.id} /></dd>
                {email.cc.length > 0 && <><dt className="text-muted-foreground">Cc</dt><dd>{email.cc.join(', ')}</dd></>}
                {email.bcc.length > 0 && <><dt className="text-muted-foreground">Bcc</dt><dd>{email.bcc.join(', ')}</dd></>}
                {email.reply_to.length > 0 && <><dt className="text-muted-foreground">Reply to</dt><dd>{email.reply_to.join(', ')}</dd></>}
                {email.scheduled_at && <><dt className="text-muted-foreground">Scheduled</dt><dd><When at={email.scheduled_at} /></dd></>}
                {email.attachments.length > 0 && <><dt className="text-muted-foreground">Files</dt><dd>{email.attachments.map((a) => `${a.filename} (${Math.ceil(a.size / 1024)} KB)`).join(', ')}</dd></>}
              </dl>

              <Tabs defaultValue="events">
                <TabsList variant="underline">
                  <TabsTab value="events">Events</TabsTab>
                  <TabsTab value="preview">Preview</TabsTab>
                  <TabsTab value="text">Plain text</TabsTab>
                </TabsList>
                <TabsPanel value="events" className="pt-4">
                  <ol className="relative ms-2 border-s ps-5">
                    {events.map((ev) => (
                      <li key={ev.id} className="relative pb-4 last:pb-0">
                        <span className="-start-[1.6rem] absolute top-1 size-2.5 rounded-full bg-foreground ring-4 ring-background" />
                        <div className="flex items-center gap-2"><StatusBadge status={ev.type} /><When at={ev.created_at} /></div>
                        {ev.data && Object.keys(ev.data).length > 0 && (
                          <pre className="mt-2 overflow-x-auto rounded-lg bg-muted p-2 font-mono text-[11px] text-muted-foreground">{JSON.stringify(ev.data, null, 2)}</pre>
                        )}
                      </li>
                    ))}
                    {events.length === 0 && <li className="text-muted-foreground text-sm">No events yet.</li>}
                  </ol>
                </TabsPanel>
                <TabsPanel value="preview" className="pt-4">
                  {email.html ? (
                    // Sandboxed with no scripts, so the email's HTML can't run code in the dashboard.
                    <iframe title="Email preview" sandbox="" srcDoc={email.html} className="h-[28rem] w-full rounded-lg border bg-white" />
                  ) : <p className="text-muted-foreground text-sm">This email has no HTML part.</p>}
                </TabsPanel>
                <TabsPanel value="text" className="pt-4">
                  <pre className="whitespace-pre-wrap rounded-lg bg-muted p-3 font-mono text-xs">{email.text || 'No plain text part.'}</pre>
                </TabsPanel>
              </Tabs>
            </>
          )}
        </SheetPanel>
      </SheetPopup>
    </Sheet>
  );
}
