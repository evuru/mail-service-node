import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, AtSign, History, MessagesSquare, Server } from 'lucide-react';
import { KorRoot } from '../kor/KorRoot';
import { Logo } from '../kor/ui';
import { ChannelCrew } from '../kor/crew/ChannelCrew';

const points = [
  { Icon: History, text: 'Template versions you can pin and restore' },
  { Icon: AtSign, text: 'Verified sender aliases, chosen per send' },
  { Icon: Server, text: 'Your own SMTP provider for each app' },
  { Icon: MessagesSquare, text: 'SMS, WhatsApp, Telegram and Kornekt in v2' },
];

/**
 * Layout for sign in, sign up, email check and organisation setup: a dark Kornekt
 * brand panel on the left (with the channel crew living along its bottom) and the
 * form on the right. On phones the panel shrinks to a header.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-kor-bg text-kor-fg">
      {/* Phone header */}
      <KorRoot mode="dark" className="lg:hidden relative overflow-hidden px-6 pt-7 pb-6">
        <div className="pointer-events-none absolute inset-0 bg-kor-glow" />
        <Link to="/" className="relative w-fit block"><Logo animated withByline /></Link>
        <p className="relative mt-3 text-[15px] font-medium">
          Email and messages, <span className="kor-shimmer bg-kor-gradient-text bg-clip-text text-transparent">one API.</span>
        </p>
      </KorRoot>

      {/* Computer brand panel */}
      <KorRoot mode="dark" className="hidden lg:flex lg:w-[46%] xl:w-[42%] flex-col relative overflow-hidden border-r border-kor-border">
        <div className="pointer-events-none absolute inset-0 bg-kor-glow kor-float" />
        <div
          className="pointer-events-none absolute inset-0 opacity-40 [mask-image:radial-gradient(80%_60%_at_30%_20%,black,transparent)]"
          style={{
            backgroundImage: 'linear-gradient(rgb(var(--kor-border)) 1px, transparent 1px), linear-gradient(90deg, rgb(var(--kor-border)) 1px, transparent 1px)',
            backgroundSize: '44px 44px',
          }}
        />
        <div className="relative flex flex-1 flex-col p-10">
          <Link to="/" className="w-fit"><Logo animated withByline /></Link>

          <div className="flex-1 flex flex-col justify-center mt-10 max-w-md">
            <h2 className="text-[2.1rem] font-semibold leading-[1.1] tracking-tight">
              Email and messages,<br />
              <span className="kor-shimmer bg-kor-gradient-text bg-clip-text text-transparent">one API.</span>
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-kor-muted-fg">
              Kor Send is the Kornekt sending platform for developers. Send from versioned templates, with your own sender names and SMTP.
            </p>
            <ul className="mt-8 space-y-3">
              {points.map(({ Icon, text }) => (
                <li key={text} className="flex items-center gap-3 text-[14px] text-kor-muted-fg">
                  <span className="inline-flex size-7 items-center justify-center rounded-md border border-kor-border bg-kor-card">
                    <Icon className="size-3.5 text-kor-primary-text" />
                  </span>
                  {text}
                </li>
              ))}
            </ul>
          </div>

          <Link to="/" className="mt-6 flex w-fit items-center gap-1.5 text-xs text-kor-muted-fg hover:text-kor-fg transition-colors">
            <ArrowLeft className="size-3.5" /> Back to homepage
          </Link>
        </div>
        <div className="relative px-4">
          <ChannelCrew />
        </div>
      </KorRoot>

      {/* Form */}
      <div className="flex-1 flex flex-col items-center justify-center p-6 py-10 bg-kor-subtle">
        <div className="w-full max-w-sm kor-enter">{children}</div>
        <Link to="/" className="lg:hidden mt-8 flex items-center gap-1.5 text-xs text-kor-muted-fg hover:text-kor-fg">
          <ArrowLeft className="size-3.5" /> Back to homepage
        </Link>
      </div>
    </div>
  );
}

/** Title and subtitle above an auth form. */
export function AuthHeading({ title, lead }: { title: string; lead?: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {lead && <p className="mt-1 text-sm text-kor-muted-fg">{lead}</p>}
    </div>
  );
}
