import { ReactNode, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Search } from 'lucide-react';
import { PublicPage } from '../components/PublicLayout';
import { Badge, CodeBlock, Input, cn } from '../kor/ui';
import { BASE_URL, v1RawSamples, v1Response, v1SendSamples, v2EmailSample, v2MessageSample } from '../kor/samples';

// ─── Navigation model ────────────────────────────────────────────────────────

type Status = 'live' | 'v2';
interface NavItem { id: string; label: string; status?: Status }
interface NavGroup { title: string; items: NavItem[] }

const NAV: NavGroup[] = [
  {
    title: 'Get started',
    items: [
      { id: 'introduction', label: 'Introduction' },
      { id: 'quickstart', label: 'Quickstart' },
      { id: 'authentication', label: 'Authentication' },
      { id: 'errors', label: 'Errors' },
      { id: 'rate-limits', label: 'Rate limits' },
    ],
  },
  {
    title: 'Email (v1)',
    items: [
      { id: 'send-email', label: 'Send with a template', status: 'live' },
      { id: 'send-raw', label: 'Send raw HTML', status: 'live' },
      { id: 'aliases', label: 'Sender aliases', status: 'live' },
      { id: 'variables', label: 'Variables and layouts', status: 'live' },
      { id: 'preview', label: 'Preview', status: 'live' },
    ],
  },
  {
    title: 'Templates (v1)',
    items: [
      { id: 'templates', label: 'Templates', status: 'live' },
      { id: 'versions', label: 'Versions', status: 'live' },
      { id: 'schemas', label: 'Payload schemas', status: 'live' },
    ],
  },
  {
    title: 'Observe (v1)',
    items: [
      { id: 'logs', label: 'Logs and stats', status: 'live' },
      { id: 'unsubscribe', label: 'Unsubscribe', status: 'live' },
    ],
  },
  {
    title: 'Kor Send v2',
    items: [
      { id: 'v2-overview', label: 'Overview', status: 'v2' },
      { id: 'v2-versions', label: 'Versions and usage', status: 'v2' },
      { id: 'accounts', label: 'Accounts and apps', status: 'v2' },
      { id: 'api-keys', label: 'API keys', status: 'v2' },
      { id: 'v2-emails', label: 'Emails', status: 'v2' },
      { id: 'domains', label: 'Domains and DKIM', status: 'v2' },
      { id: 'webhooks', label: 'Webhooks', status: 'v2' },
      { id: 'deliverability', label: 'Bounces and metrics', status: 'v2' },
      { id: 'v2-templates', label: 'Templates and aliases', status: 'v2' },
      { id: 'messages', label: 'Messages', status: 'v2' },
      { id: 'inbox', label: 'Inbox (two-way)', status: 'v2' },
      { id: 'contacts', label: 'Contacts', status: 'v2' },
      { id: 'broadcasts', label: 'Broadcasts', status: 'v2' },
      { id: 'bimi', label: 'Sender logos (BIMI)', status: 'v2' },
      { id: 'app-icons', label: 'App icons', status: 'v2' },
      { id: 'migration', label: 'Migrate from v1', status: 'v2' },
    ],
  },
  {
    title: 'More',
    items: [
      { id: 'sdks', label: 'SDKs and export' },
      { id: 'self-hosting', label: 'Self-hosting' },
    ],
  },
];

const ALL_ITEMS = NAV.flatMap((g) => g.items);

// ─── Small building blocks ───────────────────────────────────────────────────

function Endpoint({ method, path }: { method: string; path: string }) {
  const color: Record<string, string> = {
    GET: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
    POST: 'bg-kor-primary/15 text-kor-primary-text',
    PUT: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
    PATCH: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
    DELETE: 'bg-red-500/10 text-red-700 dark:text-red-400',
  };
  return (
    <div className="my-4 flex items-center gap-2 overflow-x-auto rounded-lg border border-kor-border bg-kor-subtle px-3 py-2 font-mono text-[12.5px]">
      <span className={cn('rounded px-1.5 py-0.5 text-[11px] font-semibold', color[method])}>{method}</span>
      <span className="text-kor-fg">{path}</span>
    </div>
  );
}

function Params({ rows }: { rows: Array<[name: string, type: string, required: boolean, desc: ReactNode]> }) {
  return (
    <div className="my-4 divide-y divide-kor-border rounded-lg border border-kor-border">
      {rows.map(([name, type, required, desc]) => (
        <div key={name} className="px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <code className="font-mono text-[13px] font-medium text-kor-fg">{name}</code>
            <span className="font-mono text-[11.5px] text-kor-muted-fg">{type}</span>
            {required && <Badge variant="warning">required</Badge>}
          </div>
          <p className="mt-1 text-[13.5px] leading-relaxed text-kor-muted-fg">{desc}</p>
        </div>
      ))}
    </div>
  );
}

function Doc({ id, title, status, children }: { id: string; title: string; status?: Status; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 border-b border-kor-border pb-12 pt-2 last:border-0">
      <h2 className="flex flex-wrap items-center gap-2">
        {title}
        {status === 'v2' && <Badge variant="accent">v2</Badge>}
        {status === 'live' && <Badge variant="success">Live</Badge>}
      </h2>
      {children}
    </section>
  );
}

function Note({ children }: { children: ReactNode }) {
  return (
    <div className="my-4 rounded-lg border border-kor-border bg-kor-subtle px-4 py-3 text-[13.5px] leading-relaxed text-kor-muted-fg">
      {children}
    </div>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export function DocsPage() {
  const [active, setActive] = useState('introduction');
  const [query, setQuery] = useState('');

  useEffect(() => {
    const els = ALL_ITEMS.map((i) => document.getElementById(i.id)).filter(Boolean) as HTMLElement[];
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: '-80px 0px -65% 0px' },
    );
    els.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return NAV;
    return NAV.map((g) => ({ ...g, items: g.items.filter((i) => i.label.toLowerCase().includes(q) || g.title.toLowerCase().includes(q)) }))
      .filter((g) => g.items.length);
  }, [query]);

  return (
    <PublicPage>
      <div className="mx-auto grid max-w-6xl gap-10 px-5 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <div className="sticky top-14 max-h-[calc(100vh-3.5rem)] overflow-y-auto py-8 pr-2">
            <div className="relative mb-6">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-kor-muted-fg" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter docs" className="h-8 pl-8 text-[13px]" aria-label="Filter docs" />
            </div>
            <nav className="space-y-6">
              {filtered.map((g) => (
                <div key={g.title}>
                  <p className="mb-1.5 px-2 text-[12px] font-medium text-kor-fg">{g.title}</p>
                  <ul className="space-y-0.5">
                    {g.items.map((i) => (
                      <li key={i.id}>
                        <a
                          href={`#${i.id}`}
                          className={cn(
                            'block rounded-md px-2 py-1 text-[13px] transition-colors',
                            active === i.id ? 'bg-kor-muted font-medium text-kor-fg' : 'text-kor-muted-fg hover:text-kor-fg',
                          )}
                        >
                          {i.label}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </nav>
          </div>
        </aside>

        <article className="kor-prose min-w-0 max-w-3xl py-10">
          <Doc id="introduction" title="Kor Send documentation">
            <p>
              Kor Send is Kornekt&rsquo;s API for email, SMS, WhatsApp and Telegram messages, with Kornekt messages to follow.
              The base URL is <code>{BASE_URL}</code>. Every request is JSON over HTTPS.
            </p>
            <p>
              <strong>v1 is stable and in production.</strong> Its routes, fields and responses will not change. v2 runs
              beside it at <code>/v2</code>, in sections marked <em>v2</em>, and accepts the same keys.
            </p>
            <div className="not-prose my-6 grid gap-3 sm:grid-cols-2">
              {[
                { to: '#quickstart', title: 'Quickstart', body: 'Send your first email in three steps.' },
                { to: '#send-email', title: 'Send with a template', body: 'The main v1 endpoint.' },
                { to: '#v2-overview', title: 'What v2 adds', body: 'Webhooks, domains, batch, messages, broadcasts.' },
                { to: '/api-docs', title: 'OpenAPI reference', body: 'Every v1 route, generated from the spec.' },
              ].map((c) => (
                <a key={c.title} href={c.to} className="group rounded-xl border border-kor-border p-4 no-underline transition-colors hover:bg-kor-subtle" style={{ textDecoration: 'none' }}>
                  <span className="flex items-center justify-between text-[14px] font-medium text-kor-fg">
                    {c.title}
                    <ArrowUpRight className="size-4 text-kor-muted-fg group-hover:text-kor-fg" />
                  </span>
                  <span className="mt-1 block text-[13px] text-kor-muted-fg">{c.body}</span>
                </a>
              ))}
            </div>
          </Doc>

          <Doc id="quickstart" title="Quickstart">
            <ul>
              <li><strong>Create an account</strong> at <Link to="/register">/register</Link> and an app on the Apps page.</li>
              <li><strong>Connect SMTP</strong> in the app&rsquo;s settings (Hostinger, Zoho, Gmail, SES, SendGrid, Mailgun, Brevo or your own server), then copy the app&rsquo;s API key.</li>
              <li><strong>Create a template</strong> such as <code>welcome-email</code> with <code>{'{{user_name}}'}</code> in it, and commit a version.</li>
              <li><strong>Send</strong> it:</li>
            </ul>
            <CodeBlock samples={v1SendSamples} />
            <p>A successful send returns:</p>
            <CodeBlock samples={[{ label: 'Response', code: v1Response }]} title="200 OK" />
          </Doc>

          <Doc id="authentication" title="Authentication">
            <p>
              API calls are authenticated with the app&rsquo;s key in the <code>X-API-KEY</code> header. Each app has one key, its own SMTP
              settings and its own templates, so your products never share credentials. Regenerate a key from the app&rsquo;s settings at any time.
            </p>
            <CodeBlock samples={[{ label: 'Header', code: 'X-API-KEY: d8630c73-6ed9-41e3-a4ed-30b6f48e10d9' }]} title="Header" />
            <p>
              The dashboard uses a separate session token (<code>Authorization: Bearer</code>) for people. v2 also accepts the app key as
              <code>Authorization: Bearer &lt;key&gt;</code>, and adds <a href="#api-keys">scoped keys</a> for sending only or for one domain.
            </p>
          </Doc>

          <Doc id="errors" title="Errors">
            <p>v1 errors are JSON with an <code>error</code> string. Send routes also return <code>success: false</code>.</p>
            <table>
              <thead><tr><th>Status</th><th>When</th><th>Body</th></tr></thead>
              <tbody>
                <tr><td>400</td><td>Missing or invalid field, unknown template, unverified alias</td><td><code>{'{ "error": "recipient (string) is required" }'}</code></td></tr>
                <tr><td>401</td><td>No key, or a key that does not exist</td><td><code>{'{ "error": "Missing X-API-KEY header" }'}</code></td></tr>
                <tr><td>404</td><td>Template, version, schema or log not found</td><td><code>{'{ "error": "Template not found" }'}</code></td></tr>
                <tr><td>409</td><td>Duplicate slug or name; deleting the active version</td><td><code>{'{ "error": "…" }'}</code></td></tr>
                <tr><td>429</td><td>Rate limit reached</td><td><code>{'{ "error": "…" }'}</code></td></tr>
                <tr><td>500</td><td>SMTP refused the message after 3 tries, or the recipient unsubscribed</td><td><code>{'{ "success": false, "error": "…" }'}</code></td></tr>
              </tbody>
            </table>
          </Doc>

          <Doc id="rate-limits" title="Rate limits">
            <p>Limits are per IP address and reported in the standard <code>RateLimit</code> and <code>RateLimit-Policy</code> response headers.</p>
            <table>
              <thead><tr><th>Routes</th><th>Limit</th></tr></thead>
              <tbody>
                <tr><td><code>/v1/send</code>, <code>/v1/send/raw</code></td><td>60 requests per minute</td></tr>
                <tr><td><code>/v1/ai/*</code></td><td>20 requests per minute</td></tr>
                <tr><td>Everything else</td><td>1,000 requests per 15 minutes</td></tr>
              </tbody>
            </table>
          </Doc>

          <Doc id="send-email" title="Send with a template" status="live">
            <Endpoint method="POST" path="/v1/send" />
            <p>Renders a saved template with your data, inlines its CSS, adds a plain-text part and unsubscribe headers, and sends it through the app&rsquo;s SMTP.</p>
            <Params rows={[
              ['template_slug', 'string', true, 'The template to send. The app’s own templates are searched first, then global templates.'],
              ['recipient', 'string', true, 'One email address.'],
              ['data', 'object', false, <>Values for the template&rsquo;s variables, such as <code>{'{ "user_name": "Ada" }'}</code>.</>],
              ['version', 'integer', false, 'Pin a template version. Defaults to the active version.'],
              ['alias', 'string', false, <>Send from a verified sender alias, such as <code>billing</code>. Overrides <code>from_email</code> and <code>from_name</code>.</>],
              ['from_email', 'string', false, 'Override the From address for this send.'],
              ['from_name', 'string', false, 'Override the From name for this send.'],
            ]} />
            <CodeBlock samples={v1SendSamples} />
          </Doc>

          <Doc id="send-raw" title="Send raw HTML" status="live">
            <Endpoint method="POST" path="/v1/send/raw" />
            <p>Sends your own subject and HTML without a template. The HTML is not run through the template engine, but CSS is inlined and unsubscribe headers are added.</p>
            <Params rows={[
              ['recipient', 'string', true, 'One email address.'],
              ['subject', 'string', true, 'The subject line.'],
              ['html', 'string', true, 'The HTML body.'],
              ['alias', 'string', false, 'A verified sender alias.'],
              ['from_email', 'string', false, 'Override the From address.'],
              ['from_name', 'string', false, 'Override the From name.'],
            ]} />
            <CodeBlock samples={v1RawSamples} />
          </Doc>

          <Doc id="aliases" title="Sender aliases" status="live">
            <p>
              An alias is a named sender, such as <code>billing</code> for <code>billing@acme.com</code>. Add aliases in the app&rsquo;s settings;
              each address gets a verification email and can be used once its link is clicked. Pass <code>&quot;alias&quot;: &quot;billing&quot;</code> on any send.
            </p>
            <p>Sending from an alias that is missing or not verified returns <code>400</code> with the reason, so mail never goes out from an address you have not proved you own.</p>
            <Note>Your SMTP provider must also allow the alias address as a sender. Verification proves you control the inbox; the provider still decides what it will relay.</Note>
          </Doc>

          <Doc id="variables" title="Variables and layouts" status="live">
            <p>Templates use Handlebars. Every render also receives these variables:</p>
            <table>
              <thead><tr><th>Variable</th><th>Value</th></tr></thead>
              <tbody>
                <tr><td><code>{'{{appName}}'}</code></td><td>The app&rsquo;s name</td></tr>
                <tr><td><code>{'{{year}}'}</code></td><td>The current year</td></tr>
                <tr><td><code>{'{{unsubscribeUrl}}'}</code></td><td>The recipient&rsquo;s signed unsubscribe link (on sends)</td></tr>
              </tbody>
            </table>
            <p>A layout is a template marked as a layout that contains <code>{'{{{body}}}'}</code>. Templates with <code>use_layout</code> are rendered first and placed inside it.</p>
          </Doc>

          <Doc id="preview" title="Preview" status="live">
            <Endpoint method="POST" path="/v1/preview" />
            <p>Renders a template exactly as a send would, without sending or logging. Body: <code>template_slug</code>, <code>data</code>, optional <code>version</code>. Returns <code>{'{ subject, html }'}</code>.</p>
            <Endpoint method="POST" path="/v1/preview/raw" />
            <p>Renders any HTML with your data and the app&rsquo;s variables. Body: <code>html</code>, <code>data</code>. Returns <code>{'{ html }'}</code>.</p>
          </Doc>

          <Doc id="templates" title="Templates" status="live">
            <Endpoint method="GET" path="/v1/templates" />
            <Endpoint method="POST" path="/v1/templates" />
            <Endpoint method="GET" path="/v1/templates/:slug" />
            <Endpoint method="PUT" path="/v1/templates/:slug" />
            <Endpoint method="DELETE" path="/v1/templates/:slug" />
            <p>
              Create with <code>slug</code>, <code>name</code>, <code>subject</code> and <code>body_html</code>, plus optional <code>sender_name</code>,
              <code>use_layout</code>, <code>layout_slug</code> and <code>payload_schema_id</code>. Updates change the working draft; commit a version to make it sendable as that version.
            </p>
          </Doc>

          <Doc id="versions" title="Versions" status="live">
            <Endpoint method="GET" path="/v1/templates/:slug/versions" />
            <Endpoint method="POST" path="/v1/templates/:slug/versions" />
            <Endpoint method="PUT" path="/v1/templates/:slug/activate/:v" />
            <Endpoint method="POST" path="/v1/templates/:slug/restore/:v" />
            <p>
              Committing saves the draft as the next version; the first commit becomes active. Sends use the active version unless they pass
              <code>version</code>. Restoring copies an old version into a new one, so history is never rewritten. The active version cannot be deleted.
            </p>
          </Doc>

          <Doc id="schemas" title="Payload schemas" status="live">
            <Endpoint method="GET" path="/v1/payload-schemas" />
            <Endpoint method="POST" path="/v1/payload-schemas" />
            <p>A schema lists the fields a template expects (key, type, required, example, description). Link it to templates so editors and generated SDKs know the shape of <code>data</code>. Schemas have the same version routes as templates.</p>
          </Doc>

          <Doc id="logs" title="Logs and stats" status="live">
            <Endpoint method="GET" path="/v1/logs?page=1&limit=20&status=failed&template_slug=welcome-email" />
            <p>Returns <code>{'{ logs, total, page, limit, pages }'}</code>. Each log has the template, version, alias, recipient, status (<code>success</code>, <code>failed</code> or <code>unsubscribed</code>) and time.</p>
            <Endpoint method="GET" path="/v1/logs/stats" />
            <p>Returns template count, sends in the last 7 and 30 days, success rate, a daily chart and the latest sends.</p>
          </Doc>

          <Doc id="unsubscribe" title="Unsubscribe" status="live">
            <p>
              Every email carries <code>List-Unsubscribe</code> and <code>List-Unsubscribe-Post</code> headers with a signed link, so mail apps can show
              a one-click unsubscribe. Put <code>{'{{unsubscribeUrl}}'}</code> in a footer for a visible link. Unsubscribed addresses are skipped and logged per app.
            </p>
          </Doc>

          <Doc id="v2-overview" title="Kor Send v2" status="v2">
            <p>
              v2 brings Kor Send level with modern sending APIs and adds chat channels, while keeping aliases, versions and schemas.
              It runs at <code>/v2</code> next to v1 and accepts your existing app key, so you can move one call at a time.
            </p>
            <ul>
              <li><strong>Auth:</strong> <code>Authorization: Bearer &lt;key&gt;</code>. Your v1 app key works, and so does <code>X-API-KEY</code>.</li>
              <li><strong>Errors:</strong> <code>{'{ "statusCode": 422, "name": "validation_error", "message": "…" }'}</code>. Names include <code>missing_api_key</code>, <code>invalid_api_key</code>, <code>restricted_api_key</code>, <code>not_found</code>, <code>conflict</code> and <code>invalid_idempotent_request</code>.</li>
              <li><strong>Lists:</strong> <code>{'{ "object": "list", "data": [...], "has_more": true }'}</code>, newest first, with <code>limit</code> (1 to 100), <code>after</code> and <code>before</code>.</li>
              <li><strong>Idempotency:</strong> send an <code>Idempotency-Key</code> header on any send. A repeat within 24 hours returns the first answer; the same key with a different body is refused with 409.</li>
              <li><strong>Background sending:</strong> sends are queued and retried with backoff, so a slow SMTP server never slows your request. No extra service is needed: the queue lives in MongoDB.</li>
            </ul>
          </Doc>

          <Doc id="v2-versions" title="Versions and usage" status="v2">
            <p>
              Kor Send has two API versions side by side. <strong>v1</strong> is stable and frozen: its routes and responses will not change, so
              existing apps keep working. <strong>v2</strong> is current and gets every new feature. <code>GET /v2</code> lists both, with no key needed,
              and <code>GET /v2/openapi.json</code> is the full v2 reference as OpenAPI 3.1, which the SDKs are generated from.
            </p>
            <Endpoint method="GET" path="/v2" />
            <Endpoint method="GET" path="/v2/openapi.json" />
            <Endpoint method="GET" path="/v2/usage" />
            <p>
              <code>GET /v2/usage?from=2027-01-01&amp;to=2027-01-31</code> counts calls per day, per version and per route, with errors, so you can
              see how much of your traffic still uses v1 before you switch it off.
            </p>
            <p>
              Templates keep numbered versions too: <code>GET /v2/templates/:id/versions/:v</code> reads one, <code>POST …/versions/:v/publish</code>
              rolls back to it, <code>POST …/versions/:v/restore</code> copies it into the draft, and <code>DELETE …/versions/:v</code> removes an
              unpublished one. <code>GET /v2/templates/:id</code> shows <code>draft_changed</code> when the draft differs from the live version.
            </p>
          </Doc>

          <Doc id="accounts" title="Accounts and apps" status="v2">
            <p>
              App keys act on their own app. People can use v2 too, with a dashboard session or a personal access token (<code>kpat_…</code>), and
              choose the app with the <code>Kor-App-Id</code> header. Without the header, calls go to the active app. Members get the permissions
              their role gives them in that app: read, write, delete and manage.
            </p>
            <Endpoint method="GET" path="/v2/account" />
            <Endpoint method="PUT" path="/v2/account/active-app" />
            <Endpoint method="POST" path="/v2/account/tokens" />
            <Endpoint method="GET" path="/v2/apps" />
            <Endpoint method="POST" path="/v2/apps/:id/members" />
            <p>
              <code>GET /v2/account</code> returns you, your organization and plan, what the plan unlocks, the active app, and every app you can use
              grouped by owner, which is what the account switcher shows. <code>/v2/apps</code> creates, edits and deletes apps (deleting needs
              <code>confirm</code> set to the app&rsquo;s name), rotates the app key and manages members. An app always keeps at least one manager.
            </p>
            <CodeBlock samples={[{ label: 'cURL', code: `curl ${BASE_URL}/v2/emails \\
  -H "Authorization: Bearer $KORSEND_ACCESS_TOKEN" \\
  -H "Kor-App-Id: 4ef9a417-5c1e-4d2a-9b6f-2f3c8a1d7e10"` }]} />
          </Doc>

          <Doc id="api-keys" title="API keys" status="v2">
            <Endpoint method="POST" path="/v2/api-keys" />
            <p>
              Create keys with <code>permission</code> <code>full_access</code> (the default) or <code>sending_access</code>, which can only send.
              A sending key can also be limited to one domain with <code>domain_id</code>. The token (<code>ks_live_…</code>) is shown once.
              List keys with <code>GET /v2/api-keys</code> and revoke one with <code>DELETE /v2/api-keys/:id</code>.
            </p>
          </Doc>

          <Doc id="v2-emails" title="Emails" status="v2">
            <Endpoint method="POST" path="/v2/emails" />
            <CodeBlock samples={v2EmailSample} />
            <Params rows={[
              ['from', 'string', false, <>An address or <code>Name &lt;address&gt;</code>. Leave it out to use <code>alias</code> or the app&rsquo;s default sender.</>],
              ['alias', 'string', false, 'A verified sender alias, as in v1.'],
              ['to', 'string | string[]', true, 'Up to 50 addresses.'],
              ['cc, bcc, reply_to', 'string | string[]', false, 'Up to 50 addresses each.'],
              ['subject', 'string', true, 'Optional when a template gives one.'],
              ['html, text', 'string', false, 'One of html, text or template is needed. Plain text is made from html when you leave it out.'],
              ['template', '{ id, version?, variables? }', false, 'A stored template by id or slug, rendered with its layout and CSS inlined. version pins a version.'],
              ['attachments', '{ filename, content | path, content_type?, content_id? }[]', false, <>Base64 <code>content</code> or an https <code>path</code>, 40 MB in all. <code>content_id</code> makes an inline image (<code>cid:…</code>).</>],
              ['headers', 'object', false, 'Extra headers. From, To, Subject and other headers Kor Send sets cannot be overridden.'],
              ['tags', '{ name, value }[]', false, 'Letters, numbers, _ and -. Sent back in webhooks.'],
              ['scheduled_at', 'string', false, <>ISO 8601 or text like <code>in 2 hours</code>, up to 30 days ahead.</>],
            ]} />
            <p>The answer is <code>{'{ "id": "…" }'}</code>. Then:</p>
            <Endpoint method="GET" path="/v2/emails/:id" />
            <Endpoint method="GET" path="/v2/emails/:id/events" />
            <Endpoint method="PATCH" path="/v2/emails/:id" />
            <Endpoint method="POST" path="/v2/emails/:id/cancel" />
            <p>
              <code>last_event</code> moves through <code>queued</code> or <code>scheduled</code>, <code>sent</code>, <code>delivered</code>, <code>opened</code>,
              <code>clicked</code>, or ends at <code>bounced</code>, <code>complained</code>, <code>failed</code>, <code>canceled</code> or <code>suppressed</code>.
              <code>PATCH</code> with a new <code>scheduled_at</code> reschedules, and only scheduled emails can be canceled.
            </p>
            <h3>Batch</h3>
            <Endpoint method="POST" path="/v2/emails/batch" />
            <p>
              Up to 100 emails in one call, without attachments or scheduling. By default one bad email fails the whole batch and nothing is sent.
              With the header <code>x-batch-validation: permissive</code> the good ones are sent and the answer lists <code>errors</code> by index.
            </p>
          </Doc>

          <Doc id="domains" title="Domains and DKIM" status="v2">
            <Endpoint method="POST" path="/v2/domains" />
            <p>
              Add a sending domain and publish the records in the answer. The DKIM record is required: once it is published,
              <code>POST /v2/domains/:id/verify</code> marks the domain verified and Kor Send signs every email from it with that key.
              SPF (when we know your SMTP provider) and DMARC are recommended and checked too. Private keys are stored encrypted.
            </p>
            <CodeBlock samples={[{ label: 'Response', code: `{
  "object": "domain",
  "name": "acme.com",
  "status": "not_started",
  "records": [
    { "record": "DKIM", "name": "korsend._domainkey.acme.com", "type": "TXT", "value": "v=DKIM1; k=rsa; p=MIIBIjAN…", "required": true },
    { "record": "SPF", "name": "acme.com", "type": "TXT", "value": "v=spf1 include:_spf.google.com ~all", "required": false },
    { "record": "DMARC", "name": "_dmarc.acme.com", "type": "TXT", "value": "v=DMARC1; p=none;", "required": false }
  ],
  "open_tracking": false,
  "click_tracking": false
}` }]} title="201 Created" />
            <h3>Open and click tracking</h3>
            <p>
              Turn on <code>open_tracking</code> and <code>click_tracking</code> per domain with <code>PATCH /v2/domains/:id</code>.
              Links are rewritten to a signed redirect, so it only ever goes to links that were in your email.
            </p>
          </Doc>

          <Doc id="webhooks" title="Webhooks" status="v2">
            <Endpoint method="POST" path="/v2/webhooks" />
            <p>
              Send <code>endpoint</code> (https) and <code>events</code>. The answer holds a <code>signing_secret</code> (<code>whsec_…</code>).
              Events: <code>email.sent</code>, <code>email.delivered</code>, <code>email.delivery_delayed</code>, <code>email.bounced</code>, <code>email.complained</code>,
              <code>email.opened</code>, <code>email.clicked</code>, <code>email.failed</code>, <code>email.scheduled</code>, <code>email.canceled</code>, <code>email.suppressed</code>,
              <code>message.queued</code>, <code>message.sent</code>, <code>message.delivered</code>, <code>message.read</code>, <code>message.failed</code>,
              <code>contact.created</code>, <code>contact.updated</code>, <code>contact.deleted</code>, <code>domain.created</code>, <code>domain.updated</code> and <code>domain.deleted</code>.
            </p>
            <p>
              Deliveries follow the Standard Webhooks format, so existing verifier libraries work. Kor Send retries a failed delivery up to 8 times over about
              a day, keeps a 30 day log at <code>GET /v2/webhooks/:id/events</code>, and replays any event with
              <code>POST /v2/webhooks/:id/events/:event_id/replay</code>. Rotate the secret with <code>POST /v2/webhooks/:id/signing-secret/rotate</code>.
            </p>
            <CodeBlock samples={[{ label: 'Verify in Node.js', code: `import crypto from "crypto";

// headers: webhook-id, webhook-timestamp, webhook-signature ("v1,<base64>")
function verify(secret, headers, rawBody) {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const signed = \`\${headers["webhook-id"]}.\${headers["webhook-timestamp"]}.\${rawBody}\`;
  const expected = "v1," + crypto.createHmac("sha256", key).update(signed).digest("base64");
  const fresh = Math.abs(Date.now() / 1000 - Number(headers["webhook-timestamp"])) < 300;
  return fresh && headers["webhook-signature"].split(" ").includes(expected);
}` }, { label: 'Payload', code: `{
  "type": "email.clicked",
  "created_at": "2027-01-05T09:00:12.000Z",
  "data": {
    "email_id": "4ef9a417-5c1e-4d2a-9b6f-2f3c8a1d7e10",
    "from": "\\"Acme\\" <billing@acme.com>",
    "to": ["ada@example.com"],
    "subject": "Your receipt",
    "tags": { "category": "receipt" },
    "click": { "link": "https://acme.com/orders/1042" }
  }
}` }]} />
          </Doc>

          <Doc id="deliverability" title="Bounces, suppressions and metrics" status="v2">
            <p>
              With your own SMTP server, only your provider knows whether an email was delivered or bounced. Forward its results to
              <code>POST /v2/feedback</code> with <code>email_id</code> or <code>message_id</code> and a <code>type</code> (<code>delivered</code>,
              <code>delivery_delayed</code>, <code>bounced</code> or <code>complained</code>). Hard bounces and complaints add the address to the suppression list.
            </p>
            <p>
              v2 never sends to an address on <code>/v2/suppressions</code> (per channel) or on the v1 unsubscribe list. Add or remove addresses
              yourself with <code>POST</code> and <code>DELETE /v2/suppressions</code>. <code>GET /v2/metrics?from=&amp;to=</code> gives event counts,
              delivery, open, click, bounce and complaint rates, a daily breakdown and message counts per channel.
            </p>
          </Doc>

          <Doc id="v2-templates" title="Templates and aliases" status="v2">
            <p>
              <code>/v2/templates</code> works on the same templates as v1, by id or slug. <code>PATCH</code> edits the draft,
              <code>POST /v2/templates/:id/publish</code> saves it as a new version that sends then use, and <code>POST /v2/templates/:id/render</code>
              previews it with variables. <code>duplicate</code> and <code>versions</code> are there too.
            </p>
            <p>
              <code>/v2/aliases</code> manages sender aliases with an API key (v1 needs a dashboard sign-in). New aliases get the same verification
              email as v1, and <code>POST /v2/aliases/:name/verify</code> sends it again.
            </p>
          </Doc>

          <Doc id="messages" title="Messages" status="v2">
            <Endpoint method="POST" path="/v2/messages" />
            <p>
              One endpoint for SMS, WhatsApp and Telegram, with <code>channel</code>, <code>to</code> and <code>text</code>
              (or <code>whatsapp_template</code> for approved WhatsApp templates). The Kornekt channel comes later.
              Messages are queued and retried like emails, and <code>POST /v2/messages/batch</code> takes up to 100.
            </p>
            <CodeBlock samples={v2MessageSample} />
            <h3>Connect a provider</h3>
            <Endpoint method="POST" path="/v2/channels" />
            <p>Each app connects its own account per channel. Credentials are stored encrypted and never returned.</p>
            <table>
              <thead><tr><th>Channel</th><th>provider</th><th>credentials</th></tr></thead>
              <tbody>
                <tr><td>SMS</td><td><code>termii</code></td><td><code>api_key</code>, and <code>sender</code> (your sender id)</td></tr>
                <tr><td>SMS</td><td><code>africastalking</code></td><td><code>username</code>, <code>api_key</code></td></tr>
                <tr><td>SMS, WhatsApp</td><td><code>twilio</code></td><td><code>account_sid</code>, <code>auth_token</code>, and <code>sender</code></td></tr>
                <tr><td>SMS</td><td><code>http</code></td><td><code>url</code> of your own gateway, optional <code>header_name</code> and <code>header_value</code></td></tr>
                <tr><td>SMS</td><td><code>device</code></td><td>none: phones you register send it</td></tr>
                <tr><td>WhatsApp</td><td><code>whatsapp_cloud</code></td><td><code>access_token</code>, <code>phone_number_id</code>, and <code>app_secret</code> to check receipts</td></tr>
                <tr><td>Telegram</td><td><code>telegram</code></td><td><code>bot_token</code>. The person must message your bot first.</td></tr>
              </tbody>
            </table>
            <p>
              Twilio and WhatsApp answers include a <code>receipt_url</code>. Point the provider&rsquo;s status webhook there and delivery and read
              receipts update <code>GET /v2/messages/:id</code> and fire <code>message.*</code> webhooks. A reply of STOP opts the sender out of that channel.
            </p>
            <h3>SMS from your own phones</h3>
            <p>
              Register a phone with <code>POST /v2/devices</code> (<code>name</code>, <code>phone_number</code>) and keep the <code>token</code> it returns.
              The phone&rsquo;s gateway app then calls these with <code>Authorization: Device &lt;token&gt;</code>:
            </p>
            <Endpoint method="POST" path="/v2/device/heartbeat" />
            <Endpoint method="POST" path="/v2/device/messages/claim" />
            <Endpoint method="POST" path="/v2/device/messages/:id/status" />
            <Endpoint method="POST" path="/v2/device/inbound" />
            <p>
              Messages go to the online phone used longest ago, or the one you name with <code>device_id</code>. A claimed message with no report
              goes back to the queue after 5 minutes and fails after 3 tries.
            </p>
          </Doc>

          <Doc id="inbox" title="Inbox (two-way)" status="v2">
            <p>
              Customers can message you first. Every inbound SMS, WhatsApp or Telegram message lands in a conversation, one per customer and channel,
              linked to the contact with that phone number or Telegram id. You get a <code>message.received</code> webhook, and replying sends on
              the same channel. Texting STOP still unsubscribes.
            </p>
            <Endpoint method="GET" path="/v2/conversations" />
            <Endpoint method="GET" path="/v2/conversations/:id/messages" />
            <Endpoint method="POST" path="/v2/conversations/:id/messages" />
            <Endpoint method="PATCH" path="/v2/conversations/:id" />
            <Endpoint method="POST" path="/v2/inbound" />
            <p>
              Filter the list with <code>status</code>, <code>channel</code> or <code>unread=true</code>. <code>PATCH</code> closes a conversation
              or marks it read. <code>POST /v2/inbound</code> records a message your own system received, for providers Kor Send doesn&rsquo;t
              connect to yet. The <code>sandbox</code> provider works on every channel with no account, so you can build and test the whole flow
              before you choose a real provider.
            </p>
          </Doc>

          <Doc id="contacts" title="Contacts" status="v2">
            <p>
              <code>/v2/contacts</code> stores the people you write to: <code>email</code>, <code>first_name</code>, <code>last_name</code>,
              <code>unsubscribed</code>, custom <code>properties</code>, <code>segment_ids</code> and <code>topics</code>. Read or change a contact by id or by email.
            </p>
            <ul>
              <li><strong>Segments</strong> (<code>/v2/segments</code>) are lists that broadcasts go to.</li>
              <li><strong>Topics</strong> (<code>/v2/topics</code>) let people leave one kind of email and keep the rest. A topic is <code>opt_in</code> (everyone gets it unless they leave) or <code>opt_out</code> (only people who join).</li>
              <li><strong>Properties</strong> (<code>/v2/contact-properties</code>) define custom fields, string or number, with a fallback value for templates.</li>
              <li><strong>Import</strong> up to 10,000 contacts with <code>POST /v2/contacts/imports</code> and a CSV that has an <code>email</code> column. Existing contacts are updated.</li>
            </ul>
          </Doc>

          <Doc id="broadcasts" title="Broadcasts" status="v2">
            <Endpoint method="POST" path="/v2/broadcasts" />
            <p>
              A broadcast is one email to every subscribed contact in a segment, optionally for one topic. Use <code>{'{{first_name}}'}</code>,
              <code>{'{{properties.city}}'}</code> and <code>{'{{{unsubscribe_url}}}'}</code> in the subject and body. If the body has no unsubscribe link,
              Kor Send adds one, and every email carries one-click <code>List-Unsubscribe</code> headers.
            </p>
            <p>
              Create it as a draft, then <code>POST /v2/broadcasts/:id/send</code> (now, or with <code>scheduled_at</code>), or send
              <code>"send": true</code> when you create it. <code>POST /v2/broadcasts/:id/cancel</code> stops it, and
              <code>GET /v2/broadcasts/:id/recipients</code> shows each email and how far it got.
            </p>
          </Doc>

          <Doc id="bimi" title="Sender logos (BIMI)" status="v2">
            <p>
              BIMI lets inboxes show your logo next to your emails. Kor Send walks each sending domain through it as the last step of domain setup.
            </p>
            <ul>
              <li><strong>DMARC first.</strong> Your domain needs <code>p=quarantine</code> or <code>p=reject</code> at 100%. Kor Send checks the record and shows one to publish if yours is too weak.</li>
              <li><strong>Upload your SVG logo.</strong> Kor Send converts it to SVG Tiny PS: square, with a title, and without scripts, links, animation or outside files. PNG and JPG logos can&rsquo;t be used; upload a vector version.</li>
              <li><strong>Kor Send hosts it</strong> over HTTPS and gives you the exact TXT record to add.</li>
              <li><strong>Gmail and Apple Mail</strong> also need a Verified Mark Certificate (VMC) or Common Mark Certificate (CMC). Upload it with the logo and Kor Send adds it to the record. Yahoo, Fastmail and others show the logo without one.</li>
            </ul>
            <Endpoint method="POST" path="/v2/bimi/check" />
            <Endpoint method="PUT" path="/v2/bimi/logo" />
            <Endpoint method="POST" path="/v2/bimi/:domain/verify" />
            <CodeBlock samples={[{ label: 'cURL', code: `curl -X PUT ${BASE_URL}/v2/bimi/logo \\
  -H "Authorization: Bearer $KORSEND_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "domain": "acme.com", "svg": "<svg viewBox=\\"0 0 100 100\\">…</svg>" }'` }, { label: 'Response', code: `{
  "object": "bimi_logo",
  "domain": "acme.com",
  "logo_url": "${BASE_URL}/bimi/4ef9a417-5c1e-4d2a-9b6f-2f3c8a1d7e10/logo.svg",
  "record": {
    "host": "default._bimi.acme.com",
    "type": "TXT",
    "value": "v=BIMI1; l=${BASE_URL}/bimi/4ef9a417-5c1e-4d2a-9b6f-2f3c8a1d7e10/logo.svg; a=;"
  },
  "changes": ["Added a title with the brand name.", "Removed scripts."]
}` }]} />
          </Doc>

          <Doc id="app-icons" title="App icons" status="v2">
            <p>
              Every app has an icon. Until you choose one it shows the app&rsquo;s initials. Design one from a shape, a glyph or your initials and
              Kornekt colours, or upload a small logo: SVG, PNG, WebP or JPEG, 50 KB at most. Uploaded SVGs must not contain scripts, event
              handlers or outside links.
            </p>
            <Endpoint method="GET" path="/v2/app-icon/options" />
            <Endpoint method="PUT" path="/v2/app-icon" />
            <Endpoint method="DELETE" path="/v2/app-icon" />
            <CodeBlock samples={[{ label: 'Preset', code: `curl -X PUT ${BASE_URL}/v2/app-icon \\
  -H "Authorization: Bearer $KORSEND_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "preset": { "shape": "rounded", "glyph": "rocket", "background": "#5f7aed", "foreground": "#FFFFFF" } }'` }, { label: 'Upload', code: `curl -X PUT ${BASE_URL}/v2/app-icon \\
  -H "Authorization: Bearer $KORSEND_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "upload": { "content_type": "image/png", "data": "iVBORw0KGgo…" } }'` }]} />
            <p>
              The image is served at <code>{BASE_URL}/icons/:app_id</code>, and <code>icon_url</code> on <code>/v2/apps</code> and
              <code>/v2/account</code> points to it.
            </p>
          </Doc>

          <Doc id="migration" title="Migrate from v1" status="v2">
            <p>You do not have to migrate. v1 stays supported, and any end date would be announced at least 12 months ahead. When you want v2 features, move one call at a time:</p>
            <table>
              <thead><tr><th>v1</th><th>v2</th></tr></thead>
              <tbody>
                <tr><td><code>POST /v1/send</code> with <code>template_slug</code>, <code>recipient</code>, <code>data</code></td><td><code>POST /v2/emails</code> with <code>template.id</code>, <code>to</code>, <code>template.variables</code></td></tr>
                <tr><td><code>POST /v1/send/raw</code></td><td><code>POST /v2/emails</code> with <code>subject</code> and <code>html</code></td></tr>
                <tr><td><code>{'{ success, messageId }'}</code></td><td><code>{'{ id }'}</code></td></tr>
                <tr><td><code>GET /v1/logs</code>, <code>/v1/logs/stats</code></td><td><code>GET /v2/emails</code>, <code>GET /v2/metrics</code></td></tr>
                <tr><td><code>/v1/templates/:slug</code></td><td><code>/v2/templates/:id</code> (slug accepted)</td></tr>
                <tr><td><code>X-API-KEY</code></td><td><code>Authorization: Bearer</code> (X-API-KEY still accepted)</td></tr>
              </tbody>
            </table>
          </Doc>

          <Doc id="sdks" title="SDKs and export">
            <p>
              The dashboard&rsquo;s SDK export builds a typed client for your apps and templates in more than 20 languages, including TypeScript,
              Python, PHP, Go, Java, Kotlin, Swift, Ruby and C#. An official <code>@kornekt/send</code> package for Node.js is planned with v2.
            </p>
          </Doc>

          <Doc id="self-hosting" title="Self-hosting">
            <p>Kor Send is a Node.js and MongoDB app that builds with Nixpacks. The main settings:</p>
            <table>
              <thead><tr><th>Variable</th><th>Purpose</th></tr></thead>
              <tbody>
                <tr><td><code>JWT_SECRET</code></td><td>Required. Signs dashboard sessions and unsubscribe links.</td></tr>
                <tr><td><code>MONGODB_ENV</code>, <code>MONGODB_URI_PROD</code></td><td>Which database to use.</td></tr>
                <tr><td><code>SERVER_URL</code></td><td>Public URL, used in unsubscribe links when an app has none.</td></tr>
                <tr><td><code>CLIENT_URL</code></td><td>Dashboard URL for CORS and redirects.</td></tr>
                <tr><td><code>REDIS_URL</code></td><td>Optional. Shares rate limits across instances.</td></tr>
                <tr><td><code>KORSEND_SECRET_KEY</code></td><td>v2. Encrypts DKIM keys, provider credentials and webhook secrets. Falls back to <code>JWT_SECRET</code>; set it once and keep it.</td></tr>
                <tr><td><code>PUBLIC_API_URL</code></td><td>v2. Public API address used in tracking, unsubscribe and receipt links (falls back to <code>SERVER_URL</code>).</td></tr>
                <tr><td><code>KORSEND_QUEUE_WORKER</code></td><td>v2. Set to <code>false</code> on instances that should not run background sends.</td></tr>
                <tr><td><code>KORSEND_SPF_INCLUDE</code></td><td>v2. SPF include to suggest for every domain, when you run managed sending.</td></tr>
              </tbody>
            </table>
            <p>
              The <Link to="/docs/legacy">full v1 guide</Link> covers organisations, permissions, the template editor and every environment variable.
            </p>
            <p className="not-prose">
              <Link to="/docs/legacy" className="inline-flex items-center gap-1 text-[14px] font-medium no-underline">
                Open the full v1 guide <ArrowRight className="size-4" />
              </Link>
            </p>
          </Doc>
        </article>
      </div>
    </PublicPage>
  );
}
