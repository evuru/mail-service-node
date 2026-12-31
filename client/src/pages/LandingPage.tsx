import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight, AtSign, BadgeCheck, BookOpen, Bot, Boxes, Braces, Check, FileCode2, GitBranch,
  History, KeyRound, Layers, LineChart, Mail, MailX, MessageCircle, MessageSquare, Send, Server, Smartphone, Users, Webhook,
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { PublicPage } from '../components/PublicLayout';
import { Badge, ButtonLink, Card, CodeBlock, cn } from '../kor/ui';
import { v1Response, v1SendSamples, v2MessageSample } from '../kor/samples';
import { Reveal, spotlightHandlers, useReducedMotion } from '../kor/motion';
import { ChannelCrew } from '../kor/crew/ChannelCrew';

export function LandingPage() {
  const { token } = useAuthStore();
  const navigate = useNavigate();

  useEffect(() => {
    if (token) navigate('/templates', { replace: true });
  }, [token, navigate]);

  return (
    <PublicPage>
      <Hero />
      <Channels />
      <Features />
      <Steps />
      <Edge />
      <Roadmap />
      <CallToAction />
    </PublicPage>
  );
}

// ─── Section shell ───────────────────────────────────────────────────────────

function Section({ id, eyebrow, title, lead, children, className }: {
  id?: string; eyebrow: string; title: string; lead?: string; children: React.ReactNode; className?: string;
}) {
  return (
    <section id={id} className={cn('border-b border-kor-border', className)}>
      <div className="mx-auto max-w-6xl px-5 py-20 sm:py-24">
        <Reveal className="max-w-2xl">
          <p className="text-[13px] font-medium text-kor-primary-text">{eyebrow}</p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h2>
          {lead && <p className="mt-4 text-[16px] leading-relaxed text-kor-muted-fg">{lead}</p>}
        </Reveal>
        <div className="mt-12">{children}</div>
      </div>
    </section>
  );
}

// ─── Hero ────────────────────────────────────────────────────────────────────

function Hero() {
  return (
    <section className="relative overflow-hidden border-b border-kor-border">
      <div className="kor-float pointer-events-none absolute inset-0 bg-kor-glow" />
      <div
        className="kor-grid-drift pointer-events-none absolute inset-0 opacity-[0.35] [mask-image:radial-gradient(70%_60%_at_50%_0%,black,transparent)]"
        style={{
          backgroundImage:
            'linear-gradient(rgb(var(--kor-border)) 1px, transparent 1px), linear-gradient(90deg, rgb(var(--kor-border)) 1px, transparent 1px)',
          backgroundSize: '44px 44px',
        }}
      />
      <div className="relative mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-5 pb-6 pt-16 sm:pt-20 lg:grid-cols-[1.05fr_1fr]">
        <div className="min-w-0">
          <a href="#roadmap" style={enter(0)} className="kor-enter inline-flex max-w-full items-center gap-2 rounded-full border border-kor-border bg-kor-card py-1 pl-1 pr-3 text-[12.5px] text-kor-muted-fg shadow-kor-xs hover:text-kor-fg">
            <span className="rounded-full bg-kor-gradient px-2 py-0.5 text-[11px] font-semibold text-kor-primary-fg">New</span>
            <span className="truncate">Kor Send v2 is on the way: webhooks, domains and messages</span>
            <ArrowRight className="size-3" />
          </a>
          <h1 style={enter(80)} className="kor-enter mt-6 text-[2.6rem] font-semibold leading-[1.05] tracking-tight sm:text-6xl">
            Email and messages,{' '}
            <span className="kor-shimmer bg-kor-gradient-text bg-clip-text text-transparent">one API.</span>
          </h1>
          <p style={enter(160)} className="kor-enter mt-5 max-w-xl text-[17px] leading-relaxed text-kor-muted-fg">
            Kor Send is the Kornekt sending platform for developers. Send transactional email today with versioned templates,
            verified sender aliases and your own SMTP. SMS, WhatsApp, Telegram and Kornekt messages join the same API in v2.
          </p>
          <div style={enter(240)} className="kor-enter mt-8 flex flex-wrap gap-3">
            <ButtonLink to="/register" size="lg">Get an API key <ArrowRight /></ButtonLink>
            <ButtonLink to="/docs" size="lg" variant="outline"><BookOpen /> Read the docs</ButtonLink>
          </div>
          <ul style={enter(320)} className="kor-enter mt-8 grid max-w-md grid-cols-2 gap-x-6 gap-y-2 text-[13.5px] text-kor-muted-fg">
            {['Template versions and pinning', 'Verified sender aliases', 'Any SMTP provider', 'Typed payload schemas'].map((t) => (
              <li key={t} className="flex items-center gap-2"><Check className="size-4 text-kor-primary-text" />{t}</li>
            ))}
          </ul>
        </div>
        <div style={enter(200)} className="kor-enter relative min-w-0">
          <div className="kor-float absolute -inset-4 -z-10 rounded-3xl bg-kor-gradient opacity-20 blur-2xl" />
          <CodeBlock samples={v1SendSamples} />
          <SendResult />
        </div>
      </div>
      <div className="relative mx-auto max-w-6xl px-5">
        <ChannelCrew />
      </div>
    </section>
  );
}

/** Inline delay for the hero's one-time entrance. */
function enter(ms: number) {
  return { '--kor-delay': `${ms}ms` } as React.CSSProperties;
}

/** The response row under the hero code: "Sending" for a moment, then 200 OK. Replays on hover. */
function SendResult() {
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<'idle' | 'sending' | 'done'>(reduced ? 'done' : 'idle');
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (reduced) { setPhase('done'); return; }
    setPhase('idle');
    const a = window.setTimeout(() => setPhase('sending'), run === 0 ? 900 : 100);
    const b = window.setTimeout(() => setPhase('done'), run === 0 ? 2100 : 1300);
    return () => { window.clearTimeout(a); window.clearTimeout(b); };
  }, [reduced, run]);

  const done = phase === 'done';
  return (
    <div
      onMouseEnter={() => { if (done && !reduced) setRun((n) => n + 1); }}
      className="mt-3 flex items-center gap-3 rounded-xl border border-kor-border bg-kor-card px-4 py-3 shadow-kor-xs"
      aria-live="polite"
    >
      <span
        className={cn(
          'inline-flex size-7 shrink-0 items-center justify-center rounded-md',
          done ? 'kor-pop bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-kor-subtle text-kor-muted-fg',
        )}
      >
        {done ? <Check className="size-4" /> : (
          <span className={cn('size-3.5 rounded-full border-2 border-current border-t-transparent', phase === 'sending' && 'kor-spinner')} />
        )}
      </span>
      <pre
        className={cn(
          'flex-1 overflow-x-auto font-mono text-[12px] leading-5 text-kor-muted-fg transition-opacity duration-500',
          done ? 'opacity-100' : 'opacity-40',
        )}
      >
        {done ? v1Response.replace(/\n\s*/g, ' ') : phase === 'sending' ? 'POST /v1/send …' : 'Ready to send'}
      </pre>
      {done ? <span className="kor-pop"><Badge variant="success">200 OK</Badge></span> : <Badge variant="muted">{phase === 'sending' ? 'Sending' : 'Idle'}</Badge>}
    </div>
  );
}

// ─── Channels ────────────────────────────────────────────────────────────────

const CHANNELS = [
  { icon: Mail, name: 'Email', status: 'Live', note: 'Templates, layouts, aliases, any SMTP' },
  { icon: Smartphone, name: 'SMS', status: 'v2', note: 'Twilio, Termii, Africa\u2019s Talking' },
  { icon: MessageCircle, name: 'WhatsApp', status: 'v2', note: 'Cloud API with your own number' },
  { icon: Send, name: 'Telegram', status: 'v2', note: 'Your bot, your chats' },
  { icon: MessageSquare, name: 'Kornekt', status: 'v2', note: 'Reach people inside Kornekt' },
];

function Channels() {
  return (
    <section className="relative overflow-hidden border-b border-kor-border bg-kor-subtle">
      <div className="kor-beam" aria-hidden />
      <div className="relative mx-auto grid max-w-6xl grid-cols-2 gap-px px-5 py-0 sm:grid-cols-3 lg:grid-cols-5">
        {CHANNELS.map(({ icon: Icon, name, status, note }, i) => (
          <Reveal key={name} delay={i * 70} className="flex flex-col gap-2 px-2 py-7 sm:px-4">
            <div className="flex items-center gap-2">
              <Icon className="size-4 text-kor-fg" />
              <span className="text-[14px] font-medium">{name}</span>
              <Badge variant={status === 'Live' ? 'success' : 'muted'}>{status}</Badge>
            </div>
            <p className="text-[12.5px] leading-snug text-kor-muted-fg">{note}</p>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

// ─── Features (all built and running in v1) ─────────────────────────────────

const FEATURES = [
  { icon: History, title: 'Template versions', body: 'Commit, activate and restore versions. Pin a version per send with "version", or roll back in one call.' },
  { icon: AtSign, title: 'Sender aliases', body: 'Add billing@, support@ or hello@ as aliases, verify each address by email, then pick one per send.' },
  { icon: Braces, title: 'Payload schemas', body: 'Describe the data each template expects, with types, examples and versions your team can share.' },
  { icon: Layers, title: 'Layouts', body: 'Wrap templates in a shared header and footer. CSS is inlined automatically for every mail client.' },
  { icon: Server, title: 'Bring your own SMTP', body: 'Each app connects its own provider: SES, Zoho, Hostinger, Google Workspace or your own server.' },
  { icon: Users, title: 'Teams and permissions', body: 'Organisations, members and per-app read, write, delete and manage rights.' },
  { icon: Bot, title: 'AI template help', body: 'Generate and improve templates and schemas with the language model your organisation picks.' },
  { icon: FileCode2, title: 'SDK export', body: 'Download a typed client for your apps and templates in more than 20 languages.' },
  { icon: MailX, title: 'Unsubscribe built in', body: 'Signed unsubscribe links and one-click List-Unsubscribe headers on every email.' },
  { icon: LineChart, title: 'Logs and stats', body: 'Every send is logged with template, version, alias and status, plus a 30-day chart per app.' },
  { icon: KeyRound, title: 'Keys per app', body: 'Each app has its own API key and SMTP settings, so products never share credentials.' },
  { icon: Boxes, title: 'Self-hostable', body: 'Node.js and MongoDB. Run it on Kornekt or deploy your own copy with Nixpacks or Docker.' },
];

function Features() {
  return (
    <Section
      eyebrow="Built today"
      title="Everything a product team needs to send email"
      lead="These features run in production on v1. v2 keeps all of them and adds the rest of a modern sending platform."
    >
      <div className="grid gap-px overflow-hidden rounded-xl border border-kor-border bg-kor-border sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map(({ icon: Icon, title, body }, i) => (
          <Reveal key={title} delay={(i % 3) * 80 + Math.floor(i / 3) * 40} className="kor-spotlight bg-kor-card p-6" {...spotlightHandlers()}>
            <span className="kor-icon inline-flex size-9 items-center justify-center rounded-lg border border-kor-border bg-kor-subtle">
              <Icon className="size-4 text-kor-primary-text" />
            </span>
            <h3 className="mt-4 text-[15px] font-semibold">{title}</h3>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-kor-muted-fg">{body}</p>
          </Reveal>
        ))}
      </div>
    </Section>
  );
}

// ─── Steps ───────────────────────────────────────────────────────────────────

function Steps() {
  const steps = [
    { n: '1', title: 'Create an app', body: 'Connect your SMTP provider and copy the app\u2019s API key.' },
    { n: '2', title: 'Add a template', body: 'Write HTML with {{variables}}, preview it live, and commit a version.' },
    { n: '3', title: 'Send', body: 'POST to /v1/send with the template slug, the recipient and the data.' },
  ];
  return (
    <Section eyebrow="Quickstart" title="From sign-up to first email in three steps">
      <Reveal className="relative grid gap-4 md:grid-cols-3">
        {steps.map((s, i) => (
          <Reveal key={s.n} delay={150 + i * 160}>
          <Card className="kor-lift relative h-full p-6">
            {i < steps.length - 1 && (
              <div
                aria-hidden
                className="kor-draw absolute left-[72px] right-6 top-10 hidden h-px bg-kor-gradient opacity-70 md:block"
                style={{ '--kor-delay': `${450 + i * 160}ms` } as React.CSSProperties}
              />
            )}
            <span className="inline-flex size-8 items-center justify-center rounded-full bg-kor-primary text-[13px] font-semibold text-kor-primary-fg">{s.n}</span>
            <h3 className="mt-4 text-[15px] font-semibold">{s.title}</h3>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-kor-muted-fg">{s.body}</p>
          </Card>
          </Reveal>
        ))}
      </Reveal>
      <div className="mt-6">
        <ButtonLink to="/docs#quickstart" variant="outline">Follow the quickstart <ArrowRight /></ButtonLink>
      </div>
    </Section>
  );
}

// ─── What sets Kor Send apart ────────────────────────────────────────────────

const ROWS: Array<[string, boolean, boolean]> = [
  ['Template versions with pinning and restore', true, false],
  ['Verified sender aliases chosen per send', true, false],
  ['Typed payload schemas per template', true, false],
  ['Your own SMTP provider per app', true, false],
  ['Teams with per-app permissions', true, true],
  ['Email, SMS, WhatsApp, Telegram in one API (v2)', true, false],
  ['Self-hostable', true, false],
];

function Edge() {
  return (
    <Section
      eyebrow="Why Kor Send"
      title="More control than a typical email API"
      lead="Most sending APIs give you one sender, one provider and templates without history. Kor Send was built around the parts teams fight with every day."
      className="bg-kor-subtle"
    >
      <Reveal>
      <Card className="overflow-x-auto">
        <table className="w-full text-left text-[14px]">
          <thead className="border-b border-kor-border bg-kor-subtle text-[13px] text-kor-muted-fg">
            <tr>
              <th className="px-5 py-3 font-medium">Capability</th>
              <th className="px-5 py-3 font-medium"><span className="inline-flex items-center gap-1.5 text-kor-fg"><BadgeCheck className="size-4 text-kor-primary-text" />Kor Send</span></th>
              <th className="px-5 py-3 font-medium">Typical email API</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map(([label, us, them], i) => (
              <Reveal as="tr" key={label} delay={120 + i * 60} className="border-b border-kor-border last:border-0">
                <td className="px-5 py-3">{label}</td>
                <td className="px-5 py-3">{us ? <Check className="size-4 text-kor-primary-text" /> : <span className="text-kor-muted-fg">—</span>}</td>
                <td className="px-5 py-3">{them ? <Check className="size-4 text-kor-muted-fg" /> : <span className="text-kor-muted-fg">—</span>}</td>
              </Reveal>
            ))}
          </tbody>
        </table>
      </Card>
      </Reveal>
    </Section>
  );
}

// ─── Roadmap ─────────────────────────────────────────────────────────────────

const ROADMAP = [
  { icon: Send, title: 'Emails API v2', body: 'to as a list, cc, bcc, reply-to, attachments, tags, batch sends and idempotency keys.' },
  { icon: Webhook, title: 'Webhooks', body: 'Signed events for sent, delivered, bounced, opened, clicked and complained, with replay.' },
  { icon: BadgeCheck, title: 'Domains', body: 'Add a domain, copy the DKIM, SPF and DMARC records, and verify them from the dashboard.' },
  { icon: GitBranch, title: 'Scheduling and queue', body: 'Send later with scheduled_at, change or cancel before it goes, with retries in the background.' },
  { icon: Users, title: 'Contacts and broadcasts', body: 'Audiences, segments and topics, and one-off campaigns with unsubscribe handled for you.' },
  { icon: MessageSquare, title: 'Messages API', body: 'SMS, WhatsApp, Telegram and Kornekt through POST /v2/messages, with delivery receipts.' },
];

function Roadmap() {
  return (
    <Section
      id="roadmap"
      eyebrow="Coming in v2"
      title="v2 adds the rest, and v1 keeps working"
      lead="v2 lives beside v1 at /v2. Every v1 route stays as it is, covered by a compatibility test suite, and v1 keys work on v2."
    >
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_1.1fr]">
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          {ROADMAP.map(({ icon: Icon, title, body }, i) => (
            <Reveal key={title} delay={(i % 2) * 90 + Math.floor(i / 2) * 60} className="kor-lift rounded-xl border border-dashed border-kor-border bg-kor-bg p-5">
              <div className="flex items-center gap-2">
                <Icon className="size-4 text-kor-accent-text" />
                <h3 className="text-[14px] font-semibold">{title}</h3>
              </div>
              <p className="mt-2 text-[13px] leading-relaxed text-kor-muted-fg">{body}</p>
            </Reveal>
          ))}
        </div>
        <Reveal delay={200} className="min-w-0">
          <CodeBlock samples={v2MessageSample} />
          <p className="mt-3 text-[12.5px] text-kor-muted-fg">Preview of the planned v2 messages API. Not live yet.</p>
        </Reveal>
      </div>
    </Section>
  );
}

// ─── Call to action ──────────────────────────────────────────────────────────

function CallToAction() {
  return (
    <section>
      <div className="mx-auto max-w-6xl px-5 py-20">
        <Reveal className="kor-ring-border relative isolate overflow-hidden rounded-2xl border border-kor-border bg-kor-card px-6 py-14 text-center shadow-kor-sm sm:px-12">
          <div className="kor-float pointer-events-none absolute inset-0 -z-10 rounded-2xl bg-kor-glow opacity-70" />
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Start sending with Kor Send</h2>
          <p className="mx-auto mt-3 max-w-xl text-[16px] text-kor-muted-fg">
            Create an app, connect your SMTP and send your first template in a few minutes.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <ButtonLink to="/register" size="lg" variant="brand">Create an account <ArrowRight /></ButtonLink>
            <ButtonLink to="/docs" size="lg" variant="outline">Read the docs</ButtonLink>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
