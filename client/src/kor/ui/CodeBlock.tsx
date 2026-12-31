import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from './cn';
import { Tabs } from './Tabs';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const KEYWORDS = /\b(import|from|const|let|await|async|new|return|export|function|def|print|curl|use|require|package|func|if|else|true|false|null|None|True|False|\$\w+)\b/g;

/** A tiny, dependency-free highlighter: strings, comments, keywords, numbers, JSON keys. */
export function highlight(code: string): string {
  const out: string[] = [];
  const re = /("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|((?<![:\w\/])\/\/[^\n]*|(?<![\w&])#(?![!{])[^\n]*)|(\b\d+(?:\.\d+)?\b)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code))) {
    out.push(esc(code.slice(last, m.index)).replace(KEYWORDS, '<span class="tok-k">$1</span>'));
    if (m[1]) {
      const isKey = /^\s*:/.test(code.slice(m.index + m[1].length));
      out.push(`<span class="${isKey ? 'tok-p' : 'tok-s'}">${esc(m[1])}</span>`);
    } else if (m[2]) out.push(`<span class="tok-c">${esc(m[2])}</span>`);
    else if (m[3]) out.push(`<span class="tok-n">${esc(m[3])}</span>`);
    last = m.index + m[0].length;
  }
  out.push(esc(code.slice(last)).replace(KEYWORDS, '<span class="tok-k">$1</span>'));
  return out.join('');
}

export function CopyButton({ text, className }: { text: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label="Copy code"
      onClick={() => { navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1400); }}
      className={cn('inline-flex size-7 items-center justify-center rounded-md text-kor-muted-fg hover:bg-kor-muted hover:text-kor-fg', className)}
    >
      {done ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
    </button>
  );
}

export interface CodeSample { label: string; lang?: string; code: string }

/** A code panel with optional language tabs, a title and a copy button. */
export function CodeBlock({ samples, title, className, compact }: {
  samples: CodeSample[]; title?: string; className?: string; compact?: boolean;
}) {
  const [active, setActive] = useState(samples[0]?.label ?? '');
  const current = samples.find((s) => s.label === active) ?? samples[0];
  return (
    <div className={cn('kor-code overflow-hidden rounded-xl border border-kor-border bg-kor-subtle', className)}>
      <div className="flex items-center justify-between gap-2 border-b border-kor-border px-2 py-1.5">
        {samples.length > 1 ? (
          <Tabs size="sm" items={samples.map((s) => ({ value: s.label, label: s.label }))} value={current.label} onChange={setActive} className="bg-transparent" />
        ) : (
          <span className="px-2 font-mono text-xs text-kor-muted-fg">{title ?? current.label}</span>
        )}
        <CopyButton text={current.code} />
      </div>
      <pre className={cn('overflow-x-auto font-mono text-[12.5px] leading-6', compact ? 'p-3' : 'p-4')}>
        <code dangerouslySetInnerHTML={{ __html: highlight(current.code) }} />
      </pre>
    </div>
  );
}
