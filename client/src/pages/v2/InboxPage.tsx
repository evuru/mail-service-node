import { Inbox, MessageSquareReply, ShieldOff, Webhook } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Header } from '../../components/Header';
import { Badge } from '@/coss/components/badge';
import { Button } from '@/coss/components/button';
import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from '@/coss/components/card';
import { Page, PageTitle } from '../../shell/kit';
import { ChannelIcon } from './MessagesPage';

/** Sample rows for the layout preview only. Nothing here comes from the server. */
const PREVIEW = [
  { channel: 'whatsapp', who: 'Customer', text: 'Is my order on the way?', when: '2m' },
  { channel: 'sms', who: 'Customer', text: 'STOP', when: '1h', optOut: true },
  { channel: 'telegram', who: 'Customer', text: 'Can I change the delivery time?', when: '3h' },
];

/**
 * Reverse messaging: customers message you back on SMS, WhatsApp, Telegram and
 * Kornekt, and the replies land here. This is the placeholder screen; the
 * feature's details are still being decided.
 */
export function InboxPage() {
  return (
    <>
      <Header />
      <Page>
        <PageTitle title="Inbox" badge={<Badge variant="outline">Coming soon</Badge>}
          description="Reverse messaging: when your customers reply or message you first, their messages will land here, in one inbox across every channel." />

        <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
          <Card className="overflow-hidden p-0">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <span className="font-medium text-sm">Conversations</span>
              <span className="rounded-md border border-dashed px-1.5 py-0.5 text-[10px] text-muted-foreground uppercase tracking-wide">Layout preview</span>
            </div>
            <ul className="divide-y opacity-70">
              {PREVIEW.map((r, i) => (
                <li key={i} className="flex items-center gap-3 px-4 py-3">
                  <span className="inline-flex size-8 items-center justify-center rounded-full border bg-muted"><ChannelIcon channel={r.channel} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 font-medium text-sm">{r.who} {r.optOut && <Badge variant="error" size="sm">opted out</Badge>}</div>
                    <div className="truncate text-muted-foreground text-xs">{r.text}</div>
                  </div>
                  <span className="text-muted-foreground text-xs">{r.when}</span>
                </li>
              ))}
            </ul>
          </Card>

          <div className="flex flex-col gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><ShieldOff className="size-4" /> Already working: opt-outs</CardTitle>
                <CardDescription>When someone replies STOP to an SMS or WhatsApp message, Kor Send adds them to the suppression list and won't message them on that channel again.</CardDescription>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><MessageSquareReply className="size-4" /> What's planned</CardTitle>
              </CardHeader>
              <CardPanel className="flex flex-col gap-2 pt-0 text-muted-foreground text-sm">
                <span>Replies and new messages from customers, grouped by person, across channels.</span>
                <span>Answer from here or through the API, on the channel they used.</span>
                <span>A <code className="font-mono text-xs">message.received</code> webhook for your own systems.</span>
              </CardPanel>
            </Card>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" render={<Link to="/messages?tab=channels" />}><Inbox /> Set up channels</Button>
              <Button variant="ghost" render={<Link to="/webhooks" />}><Webhook /> Webhooks</Button>
            </div>
          </div>
        </div>
      </Page>
    </>
  );
}
