import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, CircleCheck, FileText, GitBranch, Lock, Sparkles } from 'lucide-react';
import { Header } from '../../components/Header';
import { Button } from '@/coss/components/button';
import { Badge } from '@/coss/components/badge';
import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from '@/coss/components/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/coss/components/table';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/coss/components/tabs';
import client from '../../api/client';
import { v2 } from '../../api/v2';
import { useAppStore } from '../../store/appStore';
import { CopyButton, Mono, Page, PageTitle } from '../../shell/kit';

/** What moved where. v1 stays exactly as it is; v2 adds the rest. */
const ROUTES: { area: string; v1: string; v2: string; note?: string }[] = [
  { area: 'Send an email', v1: 'POST /v1/send', v2: 'POST /v2/emails', note: 'Adds to, cc, bcc, reply_to, attachments, tags, scheduling and idempotency keys' },
  { area: 'Send raw HTML', v1: 'POST /v1/send/raw', v2: 'POST /v2/emails', note: 'Pass html and subject instead of a template' },
  { area: 'Send many', v1: '—', v2: 'POST /v2/emails/batch', note: 'Up to 100 in one call' },
  { area: 'Sent emails', v1: 'GET /v1/logs', v2: 'GET /v2/emails', note: 'Plus each email\'s delivery events' },
  { area: 'Stats', v1: 'GET /v1/logs/stats', v2: 'GET /v2/metrics', note: 'Delivery, open, click and bounce rates' },
  { area: 'Templates', v1: '/v1/templates', v2: '/v2/templates', note: 'Same templates and versions, in v2\'s response shape' },
  { area: 'Sender aliases', v1: 'in app settings', v2: '/v2/aliases' },
  { area: 'SMS, WhatsApp, Telegram', v1: '—', v2: 'POST /v2/messages' },
  { area: 'Domains and DKIM', v1: '—', v2: '/v2/domains' },
  { area: 'Webhooks', v1: '—', v2: '/v2/webhooks' },
  { area: 'Contacts and audiences', v1: '—', v2: '/v2/contacts, /v2/segments, /v2/topics' },
  { area: 'API keys', v1: 'one key per app', v2: '/v2/api-keys', note: 'Scoped keys, the app key still works' },
];

const V1_CURL = `curl -X POST https://send.kornekt.com/v1/send \\
  -H "X-API-KEY: $KORSEND_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "template_slug": "welcome-email", "recipient": "ada@example.com", "data": { "user_name": "Ada" } }'`;

const V2_CURL = `curl -X POST https://send.kornekt.com/v2/emails \\
  -H "Authorization: Bearer $KORSEND_KEY" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: signup-ada-1" \\
  -d '{ "from": "Acme <hello@send.acme.com>", "to": ["ada@example.com"],
        "template": { "id": "welcome-email", "variables": { "user_name": "Ada" } } }'`;

function Code({ code }: { code: string }) {
  return (
    <div className="relative rounded-xl border bg-muted/50">
      <div className="absolute end-2 top-2"><CopyButton value={code} label="Copy command" /></div>
      <pre className="overflow-x-auto p-4 pe-10 font-mono text-[12px] leading-relaxed">{code}</pre>
    </div>
  );
}

/** How this app is using each API version over the last 30 days. */
function Usage() {
  const app = useAppStore((s) => s.selectedApp);
  const [v1, setV1] = useState<number | null>(null);
  const [v2n, setV2n] = useState<number | null>(null);
  useEffect(() => {
    if (!app) return;
    setV1(null); setV2n(null);
    client.get<{ emails_30d: number }>('/logs/stats').then(({ data }) => setV1(data.emails_30d)).catch(() => setV1(0));
    v2.get<{ emails: { unique_emails: Record<string, number> } }>('/metrics').then(({ data }) => setV2n(data.emails.unique_emails.sent ?? 0)).catch(() => setV2n(0));
  }, [app?._id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!app) return null;
  const total = (v1 ?? 0) + (v2n ?? 0);
  const share = total ? Math.round(((v2n ?? 0) / total) * 100) : 0;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{app.app_name} in the last 30 days</CardTitle>
        <CardDescription>{v1 === null || v2n === null ? 'Counting…' : total === 0 ? 'No emails sent yet.' : share === 0 ? 'Everything still goes through v1. That is fine: v1 is not going away.' : `${share}% of emails went through v2.`}</CardDescription>
      </CardHeader>
      <CardPanel className="flex flex-col gap-3 pt-0">
        <div className="flex h-2.5 overflow-hidden rounded-full bg-muted">
          <div className="bg-foreground/70 transition-[width]" style={{ width: `${total ? 100 - share : 0}%` }} />
          <div className="bg-kor-gradient transition-[width]" style={{ width: `${share}%` }} />
        </div>
        <div className="flex gap-6 text-sm">
          <span className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-foreground/70" /> v1 <b className="tabular-nums">{v1 ?? '…'}</b></span>
          <span className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-kor-gradient" /> v2 <b className="tabular-nums">{v2n ?? '…'}</b></span>
        </div>
      </CardPanel>
    </Card>
  );
}

export function ApiVersionsPage() {
  return (
    <>
      <Header />
      <Page>
        <PageTitle title="API versions" description="Two versions run side by side on the same keys. v1 never changes, so what you built keeps working. Move to v2 one call at a time, when you want its features." />

        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Lock className="size-4" /> v1 <Badge variant="secondary">Stable, frozen</Badge></CardTitle>
              <CardDescription>Templates, versions, aliases and logs. The routes and responses stay exactly as they are, checked by a compatibility test suite on every change.</CardDescription>
            </CardHeader>
            <CardPanel className="flex flex-col gap-2 pt-0 text-sm">
              <span className="flex items-center gap-2"><Check className="size-4 text-success-foreground" /> Base URL <Mono>/v1</Mono>, key in <Mono>X-API-KEY</Mono></span>
              <span className="flex items-center gap-2"><Check className="size-4 text-success-foreground" /> No end date. Nothing is switched off.</span>
              <span className="flex items-center gap-2"><Check className="size-4 text-success-foreground" /> Bug and security fixes only</span>
            </CardPanel>
          </Card>
          <Card className="relative overflow-hidden">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-kor-gradient" />
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Sparkles className="size-4" /> v2 <Badge variant="info">Current</Badge></CardTitle>
              <CardDescription>Everything in v1, plus messages, domains, webhooks, contacts, scheduling, batch sends and scoped keys. Resend-style requests and errors.</CardDescription>
            </CardHeader>
            <CardPanel className="flex flex-col gap-2 pt-0 text-sm">
              <span className="flex items-center gap-2"><Check className="size-4 text-success-foreground" /> Base URL <Mono>/v2</Mono>, key as <Mono>Bearer</Mono> (X-API-KEY also works)</span>
              <span className="flex items-center gap-2"><Check className="size-4 text-success-foreground" /> Your v1 app key works here too</span>
              <span className="flex items-center gap-2"><Check className="size-4 text-success-foreground" /> New features land here</span>
            </CardPanel>
          </Card>
        </div>

        <Usage />

        <Tabs defaultValue="map">
          <TabsList variant="underline">
            <TabsTab value="map">What moved where</TabsTab>
            <TabsTab value="migrate">Move a call to v2</TabsTab>
            <TabsTab value="templates">Template versions</TabsTab>
          </TabsList>

          <TabsPanel value="map" className="pt-4">
            <Card className="overflow-hidden p-0">
              <Table>
                <TableHeader><TableRow><TableHead>What</TableHead><TableHead>v1</TableHead><TableHead>v2</TableHead><TableHead className="max-md:hidden">Difference</TableHead></TableRow></TableHeader>
                <TableBody>
                  {ROUTES.map((r) => (
                    <TableRow key={r.area}>
                      <TableCell className="font-medium">{r.area}</TableCell>
                      <TableCell>{r.v1 === '—' ? <span className="text-muted-foreground">—</span> : <Mono>{r.v1}</Mono>}</TableCell>
                      <TableCell><Mono>{r.v2}</Mono></TableCell>
                      <TableCell className="min-w-64 whitespace-normal text-muted-foreground text-xs max-md:hidden">{r.note}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </TabsPanel>

          <TabsPanel value="migrate" className="flex flex-col gap-4 pt-4">
            <ol className="flex flex-col gap-3 text-sm">
              {[
                'Keep your v1 calls as they are. Nothing breaks if you never move.',
                'Verify a domain, so v2 can send from your own address with DKIM.',
                'Create a sending-only key for the service you are moving, or reuse the app key.',
                'Change one call from /v1/send to /v2/emails, and add an Idempotency-Key so retries never send twice.',
                'Add a webhook for email.delivered and email.bounced, instead of polling logs.',
              ].map((s, i) => (
                <li key={s} className="flex gap-3"><span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full border font-medium text-xs">{i + 1}</span><span className="pt-0.5">{s}</span></li>
              ))}
            </ol>
            <div className="grid gap-4 lg:grid-cols-2">
              <div><div className="mb-2 flex items-center gap-2 font-medium text-sm">Before <Badge variant="secondary">v1</Badge></div><Code code={V1_CURL} /></div>
              <div><div className="mb-2 flex items-center gap-2 font-medium text-sm">After <Badge variant="info">v2</Badge></div><Code code={V2_CURL} /></div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" render={<Link to="/docs" />}>Read the v2 reference <ArrowRight /></Button>
              <Button variant="ghost" render={<Link to="/api-keys" />}>Manage keys</Button>
              <Button variant="ghost" render={<Link to="/domains" />}>Verify a domain</Button>
            </div>
          </TabsPanel>

          <TabsPanel value="templates" className="pt-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><GitBranch className="size-4" /> Template versions are separate from API versions</CardTitle>
                <CardDescription>Each template keeps a history. One version is live, and every send uses the live one unless you pin another.</CardDescription>
              </CardHeader>
              <CardPanel className="flex flex-col gap-3 pt-0 text-sm">
                <span className="flex items-start gap-2"><CircleCheck className="mt-0.5 size-4 shrink-0 text-success-foreground" /> <span><b>Save</b> changes the working draft. <b>Commit</b> turns the draft into a numbered version. The very first commit goes live by itself.</span></span>
                <span className="flex items-start gap-2"><CircleCheck className="mt-0.5 size-4 shrink-0 text-success-foreground" /> <span><b>Make live</b> switches every send to that version straight away.</span></span>
                <span className="flex items-start gap-2"><CircleCheck className="mt-0.5 size-4 shrink-0 text-success-foreground" /> <span><b>Pin</b> a version in one call to test it before it goes live: <Mono>"version": 3</Mono> on v1, or <Mono>template.version</Mono> on v2.</span></span>
                <span className="flex items-start gap-2"><CircleCheck className="mt-0.5 size-4 shrink-0 text-success-foreground" /> <span><b>Restore</b> loads an old version back into the draft, so history is never rewritten.</span></span>
                <Button variant="outline" className="self-start" render={<Link to="/templates" />}><FileText /> Open templates</Button>
              </CardPanel>
            </Card>
          </TabsPanel>
        </Tabs>
      </Page>
    </>
  );
}
