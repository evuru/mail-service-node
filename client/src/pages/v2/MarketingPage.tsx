import { lazy, Suspense, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, CalendarClock, Layers, Lock, Megaphone, Sparkles, Users } from 'lucide-react';
import { Header } from '../../components/Header';
import { Button } from '@/coss/components/button';
import { Badge } from '@/coss/components/badge';
import { Card, CardDescription, CardHeader, CardTitle } from '@/coss/components/card';
import { NeedsApp, Page, PageTitle, RowsSkeleton } from '../../shell/kit';
import { usePlan } from '../../shell/usePlan';

/**
 * Bulk messaging and email marketing are Pro features. Their screens live in
 * src/pro, which is not part of the open-source repository. When that folder is
 * missing (the free build), this page explains the feature instead.
 */
const proModules = import.meta.glob<{ MarketingApp: React.ComponentType }>('../../pro/index.tsx');
const proLoader = Object.values(proModules)[0];

const FEATURES = [
  { icon: Megaphone, title: 'Broadcasts', text: 'Send one email or message to a whole segment, with a preview, a test send and a schedule.' },
  { icon: Layers, title: 'Audiences', text: 'Target segments and topics from your contacts, and skip anyone who unsubscribed.' },
  { icon: CalendarClock, title: 'Scheduling and pacing', text: 'Pick a send time and a rate, so big lists go out smoothly.' },
  { icon: BarChart3, title: 'Campaign results', text: 'Delivered, opened, clicked, bounced and unsubscribed, per campaign.' },
];

export function MarketingPage() {
  const { isPro, loaded } = usePlan();
  const Pro = useMemo(() => (proLoader ? lazy(() => proLoader().then((m) => ({ default: m.MarketingApp }))) : null), []);

  if (Pro && isPro) {
    return (
      <>
        <Header />
        <Page wide><NeedsApp><Suspense fallback={<RowsSkeleton />}><Pro /></Suspense></NeedsApp></Page>
      </>
    );
  }

  return (
    <>
      <Header />
      <Page>
        <PageTitle title="Marketing" badge={<Badge className="gap-1 bg-kor-gradient text-white"><Lock className="size-3" /> Pro</Badge>}
          description="Bulk messaging and email marketing for your contacts: campaigns, audiences, scheduling and results." />
        <Card className="relative overflow-hidden">
          <div className="pointer-events-none absolute inset-0 bg-kor-gradient opacity-[0.06]" />
          <CardHeader className="relative">
            <CardTitle className="flex items-center gap-2"><Sparkles className="size-4" /> {!Pro ? 'Part of Kor Send Pro' : loaded ? 'Upgrade to Pro to send campaigns' : 'Checking your plan…'}</CardTitle>
            <CardDescription>
              {!Pro
                ? 'This copy of Kor Send is the open-source build, which covers transactional email and messages. Campaigns are in Kor Send Pro at send.kornekt.com.'
                : 'Your plan covers transactional email and messages. Pro adds campaigns to your contacts.'}
            </CardDescription>
            <div className="mt-3 flex flex-wrap gap-2">
              {Pro ? <Button render={<Link to="/settings" />}>See plans</Button> : <Button render={<Link to="/pricing" />}>About Kor Send Pro</Button>}
              <Button variant="outline" render={<Link to="/contacts" />}><Users /> Your contacts</Button>
            </div>
          </CardHeader>
        </Card>
        <div className="grid gap-4 sm:grid-cols-2">
          {FEATURES.map((f) => (
            <Card key={f.title}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base"><f.icon className="size-4" /> {f.title}</CardTitle>
                <CardDescription>{f.text}</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>
      </Page>
    </>
  );
}
