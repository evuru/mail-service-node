import { useState } from 'react';
import { ArrowRight, Check, Mail, RotateCcw } from 'lucide-react';
import { PublicPage } from '../components/PublicLayout';
import { KorRoot, useDarkClass } from '../kor/KorRoot';
import { KORNEKT, BRAND_KEYS, THEMES, ThemeFamily, getTheme } from '../kor/themes';
import { contrast, textOn } from '../kor/color';
import { useKorTheme } from '../kor/useKorTheme';
import {
  Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, CodeBlock, Input, Kbd, KornektMorph, LOGO_CYCLE, LOGO_MORPH_MS, LogoMark, Separator, Tabs, cn,
} from '../kor/ui';

const FAMILY_TITLE: Record<ThemeFamily, string> = {
  all: 'All four colours',
  single: 'Single colour',
  pair: 'Mixes of two',
  trio: 'Mixes of three',
};

export function DesignPage() {
  return (
    <PublicPage>
      <div className="mx-auto max-w-6xl px-5 py-14">
        <Badge variant="brand">Design system</Badge>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight">Kor Send design system</h1>
        <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-kor-muted-fg">
          Neutral surfaces, hairline borders and small radii in the coss ui style, with Kornekt colour for accents. Tokens live in
          <code className="mx-1 rounded-sm bg-kor-muted px-1 font-mono text-[13px]">client/src/kor</code>and every component reads them, so all 15 themes work in light and dark.
        </p>

        <LogoSection />
        <BrandColours />
        <Themes />
        <Components />
        <Tokens />
      </div>
    </PublicPage>
  );
}

function H2({ children, lead }: { children: React.ReactNode; lead?: string }) {
  return (
    <div className="mb-6 mt-16">
      <h2 className="text-2xl font-semibold tracking-tight">{children}</h2>
      {lead && <p className="mt-2 max-w-2xl text-[14.5px] text-kor-muted-fg">{lead}</p>}
    </div>
  );
}

function LogoSection() {
  const [run, setRun] = useState(0);
  return (
    <>
      <H2 lead="The Kor Send mark starts as the Kornekt K. Each of its four pills turns into one dot: lime becomes the top-left square, teal the top-right circle, pink the bottom-left circle and blue the bottom-right square. The K rests for 3 to 5 seconds, morphs into the dots, the dots rest for 5 to 7 seconds, then they morph back, in the header and the footer. It stays still as the dots for people who ask for reduced motion.">
        Logo
      </H2>
      <div className="grid gap-4 md:grid-cols-[2fr_1fr_1fr]">
        <Card className="flex flex-col items-center justify-center gap-6 p-10">
          <KornektMorph key={run} cycle={LOGO_CYCLE} duration={LOGO_MORPH_MS} className="size-40" title="Kornekt K becoming the Kor Send mark" />
          <Button variant="outline" size="sm" onClick={() => setRun((n) => n + 1)}><RotateCcw /> Start again</Button>
        </Card>
        <Card className="flex flex-col items-center justify-center gap-3 p-8">
          <KornektMorph state="k" className="size-24" title="Kornekt K" />
          <p className="text-[13px] text-kor-muted-fg">Kornekt</p>
        </Card>
        <Card className="flex flex-col items-center justify-center gap-3 p-8">
          <LogoMark className="size-24" />
          <p className="text-[13px] text-kor-muted-fg">Kor Send</p>
        </Card>
      </div>
    </>
  );
}

function BrandColours() {
  return (
    <>
      <H2 lead="The four colours of the Kornekt logo. Text on each fill is chosen for at least 4.5:1 contrast.">Kornekt colours</H2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {BRAND_KEYS.map((k) => {
          const { name, hex } = KORNEKT[k];
          const fg = textOn(hex);
          return (
            <Card key={k} className="overflow-hidden">
              <div className="flex h-28 items-end p-4" style={{ background: hex, color: fg }}>
                <span className="text-[15px] font-semibold">{name}</span>
              </div>
              <div className="flex items-center justify-between px-4 py-3 font-mono text-[12.5px]">
                <span>{hex}</span>
                <span className="text-kor-muted-fg">{contrast(hex, fg).toFixed(1)}:1</span>
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}

function ThemePreview({ id, mode }: { id: string; mode: 'light' | 'dark' }) {
  const { themeId, setThemeId } = useKorTheme();
  const theme = getTheme(id);
  const selected = themeId === id;
  return (
    <KorRoot themeId={id} mode={mode} className="rounded-xl">
      <button
        onClick={() => setThemeId(id)}
        className={cn(
          'block w-full overflow-hidden rounded-xl border bg-kor-card text-left transition-shadow hover:shadow-kor-sm',
          selected ? 'border-kor-fg ring-1 ring-kor-fg' : 'border-kor-border',
        )}
        aria-pressed={selected}
      >
        <div className="h-1.5 bg-kor-gradient" />
        <div className="p-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-[13.5px] font-semibold">
              <LogoMark className="size-5" /> {theme.name}
            </span>
            {selected && <Check className="size-4" />}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="inline-flex h-7 items-center rounded-md bg-kor-primary px-2.5 text-[12px] font-medium text-kor-primary-fg">Primary</span>
            <span className="inline-flex h-7 items-center rounded-md bg-kor-accent px-2.5 text-[12px] font-medium text-kor-accent-fg">Accent</span>
            <span className="rounded-md bg-kor-primary/15 px-2 py-0.5 text-[11.5px] font-medium text-kor-primary-text">Badge</span>
          </div>
          <p className="mt-3 text-[12.5px] text-kor-muted-fg">
            Links read <span className="font-medium text-kor-primary-text underline underline-offset-2">like this</span>.
          </p>
        </div>
      </button>
    </KorRoot>
  );
}

function Themes() {
  const dark = useDarkClass();
  const [mode, setMode] = useState<'light' | 'dark'>(dark ? 'dark' : 'light');
  return (
    <>
      <H2 lead="Pick one to use it across the site. The first colour leads (buttons, links, focus), the others fill the gradient and accents.">
        Themes
      </H2>
      <Tabs items={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} value={mode} onChange={setMode} className="mb-6" />
      {(['all', 'single', 'pair', 'trio'] as ThemeFamily[]).map((fam) => (
        <div key={fam} className="mb-8">
          <p className="mb-3 text-[13px] font-medium text-kor-muted-fg">{FAMILY_TITLE[fam]}</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {THEMES.filter((t) => t.family === fam).map((t) => <ThemePreview key={t.id} id={t.id} mode={mode} />)}
          </div>
        </div>
      ))}
    </>
  );
}

function Components() {
  const [tab, setTab] = useState<'emails' | 'messages' | 'webhooks'>('emails');
  return (
    <>
      <H2 lead="Built with Tailwind on the tokens below. Shapes follow coss ui so its Base UI components can replace these later without restyling.">
        Components
      </H2>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 *:min-w-0">
        <Card>
          <CardHeader><CardTitle>Buttons</CardTitle><CardDescription>Primary is the neutral foreground; brand uses the theme colour.</CardDescription></CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button>Primary</Button>
            <Button variant="brand">Brand <ArrowRight /></Button>
            <Button variant="outline">Outline</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button size="sm">Small</Button>
            <Button disabled>Disabled</Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Badges</CardTitle><CardDescription>Status and labels.</CardDescription></CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Badge>Outline</Badge>
            <Badge variant="muted">Muted</Badge>
            <Badge variant="brand">Brand</Badge>
            <Badge variant="accent">Accent</Badge>
            <Badge variant="success">Delivered</Badge>
            <Badge variant="warning">Delayed</Badge>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Inputs and tabs</CardTitle><CardDescription>Focus rings use the theme colour.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <Input placeholder="you@company.com" aria-label="Email" />
            <Tabs
              items={[{ value: 'emails', label: 'Emails' }, { value: 'messages', label: 'Messages' }, { value: 'webhooks', label: 'Webhooks' }]}
              value={tab}
              onChange={setTab}
            />
            <p className="text-[13px] text-kor-muted-fg">Press <Kbd>⌘</Kbd> <Kbd>K</Kbd> to search (shortcut shown for style).</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Log row</CardTitle><CardDescription>How a send appears in lists.</CardDescription></CardHeader>
          <CardContent>
            <div className="flex items-center gap-3 rounded-lg border border-kor-border p-3">
              <span className="inline-flex size-8 items-center justify-center rounded-md bg-kor-primary/15"><Mail className="size-4 text-kor-primary-text" /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-medium">Welcome to Acme</p>
                <p className="truncate text-[12px] text-kor-muted-fg">ada@example.com · welcome-email v3 · alias hello</p>
              </div>
              <Badge variant="success">success</Badge>
            </div>
          </CardContent>
        </Card>
      </div>
      <div className="mt-4">
        <CodeBlock samples={[{ label: 'JSON', code: '{\n  "template_slug": "welcome-email",\n  "recipient": "ada@example.com",\n  "version": 3\n}' }, { label: 'Shell', code: '# Commit a version\ncurl -X POST https://send.kornekt.com/v1/templates/welcome-email/versions' }]} />
      </div>
    </>
  );
}

const TOKENS: Array<[string, string]> = [
  ['--kor-bg', 'Page background'],
  ['--kor-fg', 'Main text, primary buttons'],
  ['--kor-card', 'Cards and popovers'],
  ['--kor-subtle', 'Code panels, footer'],
  ['--kor-muted', 'Hover fills, tabs track'],
  ['--kor-muted-fg', 'Secondary text'],
  ['--kor-border', 'Hairlines'],
  ['--kor-primary', 'Theme colour 1 fill'],
  ['--kor-primary-text', 'Theme colour 1 as readable text'],
  ['--kor-accent', 'Theme colour 2 fill'],
  ['--kor-accent-text', 'Theme colour 2 as readable text'],
  ['--kor-ring', 'Focus ring-3'],
];

function Tokens() {
  return (
    <>
      <H2 lead="Values are R G B channels so Tailwind alpha modifiers work, e.g. bg-kor-primary/15. Use them through the kor-* Tailwind colours.">Tokens</H2>
      <Card className="divide-y divide-kor-border">
        {TOKENS.map(([name, use]) => (
          <div key={name} className="flex items-center gap-4 px-4 py-2.5">
            <span className="size-6 shrink-0 rounded-md border border-kor-border" style={{ background: `rgb(var(${name}))` }} />
            <code className="w-44 font-mono text-[12.5px]">{name}</code>
            <span className="text-[13px] text-kor-muted-fg">{use}</span>
          </div>
        ))}
        <div className="flex items-center gap-4 px-4 py-2.5">
          <span className="size-6 shrink-0 rounded-md bg-kor-gradient" />
          <code className="w-44 font-mono text-[12.5px]">--kor-gradient</code>
          <span className="text-[13px] text-kor-muted-fg">Brand gradient across the theme&rsquo;s colours</span>
        </div>
      </Card>
      <Separator className="mt-16" />
    </>
  );
}
