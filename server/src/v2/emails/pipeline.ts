import Handlebars from 'handlebars';
import juice from 'juice';
import { getAppTransporter } from '../../config/smtp';
import { EmailApp, IEmailApp } from '../../models/EmailApp';
import { Email, EmailEvent, IEmail, EmailEventType, IEmailAttachment } from '../../models/Email';
import { Domain, IDomain } from '../../models/Domain';
import { Template } from '../../models/Template';
import { Suppression } from '../../models/Suppression';
import { Unsubscribe } from '../../models/Unsubscribe';
import {
  buildBody, buildUnsubscribeUrl, getGlobalVars, htmlToPlainText, resolveAlias, resolveTemplateContent,
} from '../../services/emailService';
import { open } from '../../lib/secretBox';
import { assertPublicHost, checkUrlShape } from '../../lib/netGuard';
import { DKIM_SELECTOR, domainOf } from '../../domains/dkim';
import { V2Error, validation } from '../errors';
import { addressList, obj, parseAddress, publicBaseNoReq, str } from '../http';
import { enqueue, registerJobHandler, cancelJobs, rescheduleJobs, backoffMs } from '../queue';
import { emitEvent, WebhookEventType } from '../webhooks/events';
import { addTracking } from '../tracking';

export const MAX_RECIPIENTS = 50;
export const MAX_ATTACHMENT_BYTES = 40 * 1024 * 1024;
export const MAX_SCHEDULE_DAYS = 30;
const MAX_SEND_ATTEMPTS = 5;

const BLOCKED_HEADERS = new Set(['from', 'to', 'cc', 'bcc', 'subject', 'reply-to', 'content-type', 'content-transfer-encoding', 'mime-version', 'message-id', 'dkim-signature', 'sender', 'return-path']);
const TAG_RE = /^[A-Za-z0-9_-]{1,256}$/;

export interface CreateEmailInput {
  from?: unknown; alias?: unknown; to?: unknown; cc?: unknown; bcc?: unknown; reply_to?: unknown;
  subject?: unknown; html?: unknown; text?: unknown; template?: unknown; attachments?: unknown;
  headers?: unknown; tags?: unknown; scheduled_at?: unknown;
}

export interface CreateEmailContext {
  app: IEmailApp;
  key: { id: string | null; permission: string; domain_id: string | null };
  allowSchedule?: boolean;
  allowAttachments?: boolean;
  /** Extra fields set by broadcasts. */
  extra?: Partial<Pick<IEmail, 'broadcast_id' | 'contact_id' | 'headers'>>;
}

// ─── Parsing ─────────────────────────────────────────────────────────────────

/** ISO 8601, or "in 10 minutes" / "in 2 hours" / "in 1 day". */
export function parseScheduledAt(v: unknown, now = new Date()): Date | null {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string') throw validation('scheduled_at must be an ISO 8601 date or text like "in 1 hour"');
  const rel = v.trim().toLowerCase().match(/^in\s+(\d+)\s*(minute|min|hour|hr|day)s?$/);
  let at: Date;
  if (rel) {
    const n = Number(rel[1]);
    const unit = rel[2].startsWith('m') ? 60_000 : rel[2].startsWith('h') ? 3600_000 : 86_400_000;
    at = new Date(now.getTime() + n * unit);
  } else {
    if (!/^\d{4}-\d{2}-\d{2}T/.test(v)) throw validation('scheduled_at must be an ISO 8601 date or text like "in 1 hour"');
    at = new Date(v);
    if (Number.isNaN(at.getTime())) throw validation('scheduled_at is not a valid date');
  }
  if (at.getTime() <= now.getTime()) throw validation('scheduled_at must be in the future');
  if (at.getTime() > now.getTime() + MAX_SCHEDULE_DAYS * 86_400_000) throw validation(`scheduled_at can be at most ${MAX_SCHEDULE_DAYS} days ahead`);
  return at;
}

function parseTags(v: unknown): { name: string; value: string }[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw validation('tags must be a list of { name, value }');
  if (v.length > 50) throw validation('tags can hold at most 50 items');
  return v.map((t) => {
    const tag = t as { name?: unknown; value?: unknown };
    if (typeof tag?.name !== 'string' || !TAG_RE.test(tag.name)) throw validation('tag names may only use letters, numbers, _ and -, up to 256 characters');
    if (tag.value !== undefined && (typeof tag.value !== 'string' || !TAG_RE.test(tag.value))) throw validation('tag values may only use letters, numbers, _ and -, up to 256 characters');
    return { name: tag.name, value: (tag.value as string | undefined) ?? '' };
  });
}

function parseHeaders(v: unknown): Record<string, string> {
  const h = obj(v, 'headers') ?? {};
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(h)) {
    if (!/^[A-Za-z0-9-]{1,100}$/.test(k)) throw validation(`headers: "${k}" is not a valid header name`);
    if (BLOCKED_HEADERS.has(k.toLowerCase())) throw validation(`headers: "${k}" is set by Kor Send and cannot be overridden`);
    if (typeof val !== 'string' || /[\r\n]/.test(val) || val.length > 2000) throw validation(`headers: "${k}" must be a single-line string`);
    out[k] = val;
  }
  return out;
}

function parseAttachments(v: unknown, allowed: boolean): IEmailAttachment[] {
  if (v === undefined || v === null || (Array.isArray(v) && v.length === 0)) return [];
  if (!allowed) throw validation('attachments are not supported here');
  if (!Array.isArray(v)) throw validation('attachments must be a list');
  let total = 0;
  const out = v.map((a, i) => {
    const att = a as Record<string, unknown>;
    const filename = str(att?.filename, `attachments[${i}].filename`, { required: true, max: 255 })!;
    const content = str(att.content, `attachments[${i}].content`);
    const path = str(att.path, `attachments[${i}].path`, { max: 2048 });
    if (!content === !path) throw validation(`attachments[${i}] needs either content (base64) or path (a URL)`);
    if (path) { const p = checkUrlShape(path); if (p) throw validation(`attachments[${i}].path: ${p.replace('endpoint ', '')}`); }
    let size = 0;
    if (content) {
      if (!/^[A-Za-z0-9+/=\r\n]+$/.test(content)) throw validation(`attachments[${i}].content must be base64`);
      size = Buffer.byteLength(content, 'base64');
      total += size;
    }
    return {
      filename, size, path: path ?? null, content: content ?? null,
      content_type: str(att.content_type, `attachments[${i}].content_type`, { max: 255 }) ?? null,
      content_id: str(att.content_id, `attachments[${i}].content_id`, { max: 255 }) ?? null,
    };
  });
  if (total > MAX_ATTACHMENT_BYTES) throw validation('attachments add up to more than 40 MB');
  return out;
}

async function findTemplate(app: IEmailApp, idOrSlug: string) {
  const q = { is_layout: false };
  return (await Template.findOne({ ...q, _id: idOrSlug, $or: [{ app_id: app._id }, { app_id: null }] }))
    ?? (await Template.findOne({ ...q, slug: idOrSlug.toLowerCase(), app_id: app._id }))
    ?? (await Template.findOne({ ...q, slug: idOrSlug.toLowerCase(), app_id: null }));
}

/** Renders a stored template the way v1 does (versions, layouts, CSS inlining). */
export async function renderStoredTemplate(app: IEmailApp, idOrSlug: string, variables: Record<string, unknown>, version?: number, recipient?: string) {
  const template = await findTemplate(app, idOrSlug);
  if (!template) throw validation(`template "${idOrSlug}" not found`);
  const { html, subject, resolvedVersion } = await resolveTemplateContent(template, version);
  if (version !== undefined && resolvedVersion !== version) throw validation(`template "${idOrSlug}" has no version ${version}`);
  const unsubscribeUrl = recipient ? buildUnsubscribeUrl(app, recipient) : null;
  const data = { ...getGlobalVars(app), ...variables, ...(unsubscribeUrl ? { unsubscribeUrl } : {}) };
  const body = await buildBody(html, template.use_layout, template.layout_slug ?? null, app, data);
  return {
    template,
    version: resolvedVersion,
    html: juice(body),
    text: htmlToPlainText(body),
    subject: Handlebars.compile(subject)(data),
    sender_name: template.sender_name || undefined,
  };
}

// ─── Create ──────────────────────────────────────────────────────────────────

export type PreparedEmail = Record<string, unknown> & { scheduled_at: Date | null; app_id: string };

/** Checks and renders an email without storing it. */
export async function prepareEmail(input: CreateEmailInput, ctx: CreateEmailContext): Promise<PreparedEmail> {
  const { app, key } = ctx;
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw validation('The request body must be a JSON object');

  const to = addressList(input.to, 'to', { required: true, max: MAX_RECIPIENTS });
  const cc = addressList(input.cc, 'cc', { max: MAX_RECIPIENTS });
  const bcc = addressList(input.bcc, 'bcc', { max: MAX_RECIPIENTS });
  const reply_to = addressList(input.reply_to, 'reply_to', { max: MAX_RECIPIENTS });
  let subject = str(input.subject, 'subject', { max: 998 });
  let html = str(input.html, 'html');
  let text = str(input.text, 'text');
  const tags = parseTags(input.tags);
  const headers = { ...parseHeaders(input.headers), ...(ctx.extra?.headers ?? {}) };
  const attachments = parseAttachments(input.attachments, ctx.allowAttachments !== false);
  const scheduled_at = parseScheduledAt(input.scheduled_at);
  if (scheduled_at && ctx.allowSchedule === false) throw validation('scheduled_at is not supported here');

  // Template (our extra): { id: id-or-slug, version?, variables? }
  let templateRef: IEmail['template'] = null;
  let templateSender: string | undefined;
  if (input.template !== undefined && input.template !== null) {
    const t = obj(input.template, 'template')!;
    const id = str(t.id, 'template.id', { required: true })!;
    const version = t.version;
    if (version !== undefined && (typeof version !== 'number' || !Number.isInteger(version) || version < 1)) throw validation('template.version must be a positive integer');
    const variables = obj(t.variables, 'template.variables') ?? {};
    if (html || text) throw validation('Send either template or html/text, not both');
    const r = await renderStoredTemplate(app, id, variables, version as number | undefined, to[0]);
    html = r.html; text = r.text; subject = subject ?? r.subject; templateSender = r.sender_name;
    templateRef = { id: r.template._id, slug: r.template.slug, version: r.version };
  }
  if (!subject) throw validation('subject is required');
  if (!html && !text) throw validation('Send html, text or template');

  // From: alias (our extra), or from, or the app's default sender.
  const aliasName = str(input.alias, 'alias', { max: 100 });
  const fromInput = str(input.from, 'from', { max: 320 });
  let fromEmail: string; let fromName: string; let alias: string | null = null;
  if (aliasName) {
    try {
      const r = resolveAlias(app, aliasName, undefined, undefined);
      fromEmail = r.fromAddress.toLowerCase(); fromName = r.fromName; alias = r.aliasName;
    } catch (e) { throw validation((e as Error).message); }
  } else if (fromInput) {
    const p = parseAddress(fromInput);
    if (!p) throw validation('from must be an email address, or "Name <address>"');
    fromEmail = p.email; fromName = p.name ?? templateSender ?? app.smtp_from_name ?? app.app_name;
  } else {
    const r = resolveAlias(app, undefined, undefined, templateSender);
    if (!r.fromAddress) throw validation('from is required: this app has no default sender');
    fromEmail = r.fromAddress.toLowerCase(); fromName = r.fromName;
  }

  // Scoped keys: a key limited to one domain can only send from it.
  const fromDomain = domainOf(fromEmail);
  if (key.domain_id) {
    const limit = await Domain.findOne({ _id: key.domain_id, app_id: app._id }).select('name');
    if (!limit || limit.name !== fromDomain) throw new V2Error(403, 'restricted_api_key', `This API key can only send from ${limit?.name ?? 'its domain'}.`);
  }
  const domain = await Domain.findOne({ app_id: app._id, name: fromDomain, status: 'verified' });

  return {
    app_id: app._id, api_key_id: key.id,
    from: fromName ? `"${fromName.replace(/"/g, "'")}" <${fromEmail}>` : fromEmail, from_email: fromEmail,
    to, cc, bcc, reply_to, subject, html: html ?? null, text: text ?? null, headers, tags, attachments,
    template: templateRef, alias_name: alias, domain_id: domain?._id ?? null,
    open_tracking: !!domain?.open_tracking, click_tracking: !!domain?.click_tracking,
    last_event: scheduled_at ? 'scheduled' : 'queued', scheduled_at,
    broadcast_id: ctx.extra?.broadcast_id ?? null, contact_id: ctx.extra?.contact_id ?? null,
  };
}

/** Stores a prepared email and queues it (at scheduled_at when set). */
export async function persistEmail(prepared: PreparedEmail): Promise<IEmail> {
  const email = await Email.create(prepared);
  await enqueue('email.send', email._id, { appId: prepared.app_id, runAt: prepared.scheduled_at ?? new Date(), maxAttempts: MAX_SEND_ATTEMPTS });
  if (prepared.scheduled_at) await recordEmailEvent(email, 'scheduled', { scheduled_at: prepared.scheduled_at.toISOString() });
  return email;
}

export async function createEmail(input: CreateEmailInput, ctx: CreateEmailContext): Promise<IEmail> {
  return persistEmail(await prepareEmail(input, ctx));
}

// ─── Events ──────────────────────────────────────────────────────────────────

const RANK: Record<EmailEventType, number> = {
  queued: 0, scheduled: 1, delivery_delayed: 2, sent: 3, delivered: 4, opened: 5, clicked: 6,
  bounced: 8, complained: 8, failed: 9, canceled: 9, suppressed: 9,
};

export function emailWebhookData(email: IEmail, extra: Record<string, unknown> = {}) {
  return {
    email_id: email._id, created_at: email.created_at.toISOString(), from: email.from,
    to: email.to, cc: email.cc, bcc: email.bcc, subject: email.subject,
    tags: Object.fromEntries(email.tags.map((t) => [t.name, t.value])),
    broadcast_id: email.broadcast_id ?? undefined,
    ...extra,
  };
}

/** Stores an event, moves last_event forward, suppresses on bounce/complaint and tells webhooks. */
export async function recordEmailEvent(email: IEmail, type: EmailEventType, data: Record<string, unknown> = {}): Promise<void> {
  await EmailEvent.create({ app_id: email.app_id, email_id: email._id, type, data });
  if (RANK[type] >= RANK[email.last_event]) {
    email.last_event = type;
    await Email.updateOne({ _id: email._id }, { $set: { last_event: type } });
  }
  if ((type === 'bounced' && data.type !== 'soft') || type === 'complained') {
    const addresses = Array.isArray(data.recipients) && data.recipients.length ? (data.recipients as string[]) : email.to;
    for (const address of addresses) {
      await Suppression.updateOne(
        { app_id: email.app_id, channel: 'email', address: address.toLowerCase() },
        { $setOnInsert: { reason: type === 'bounced' ? 'bounce' : 'complaint', source: email._id } },
        { upsert: true },
      );
    }
  }
  if (type !== 'queued') {
    const extra: Record<string, unknown> = {};
    if (type === 'clicked') extra.click = { link: data.link, user_agent: data.user_agent, ip_address: data.ip };
    if (type === 'opened') extra.open = { user_agent: data.user_agent, ip_address: data.ip };
    if (type === 'bounced') extra.bounce = { type: data.type ?? 'hard', message: data.message ?? null };
    if (type === 'failed' || type === 'delivery_delayed') extra.reason = data.error ?? null;
    if (type === 'scheduled') extra.scheduled_at = data.scheduled_at;
    if (type === 'suppressed') extra.suppressed = data.recipients;
    await emitEvent(email.app_id, `email.${type}` as WebhookEventType, emailWebhookData(email, extra));
  }
}

// ─── Scheduling ──────────────────────────────────────────────────────────────

export async function cancelEmail(email: IEmail): Promise<void> {
  if (email.last_event !== 'scheduled') throw new V2Error(409, 'invalid_state', 'Only scheduled emails can be canceled.');
  await cancelJobs('email.send', email._id);
  await recordEmailEvent(email, 'canceled');
}

export async function rescheduleEmail(email: IEmail, scheduledAt: Date): Promise<void> {
  if (email.last_event !== 'scheduled') throw new V2Error(409, 'invalid_state', 'Only scheduled emails can be rescheduled.');
  email.scheduled_at = scheduledAt;
  await Email.updateOne({ _id: email._id }, { $set: { scheduled_at: scheduledAt } });
  await rescheduleJobs('email.send', email._id, scheduledAt);
  await recordEmailEvent(email, 'scheduled', { scheduled_at: scheduledAt.toISOString() });
}

// ─── Sending (queue worker) ──────────────────────────────────────────────────

async function filterSuppressed(email: IEmail): Promise<{ to: string[]; cc: string[]; bcc: string[]; dropped: string[] }> {
  const all = [...email.to, ...email.cc, ...email.bcc];
  const [sup, unsub] = await Promise.all([
    Suppression.find({ app_id: email.app_id, channel: 'email', address: { $in: all } }).select('address').lean(),
    Unsubscribe.find({ app_id: email.app_id, email: { $in: all } }).select('email').lean(),
  ]);
  const blocked = new Set([...sup.map((s) => s.address), ...unsub.map((u) => u.email)]);
  const keep = (list: string[]) => list.filter((a) => !blocked.has(a));
  return { to: keep(email.to), cc: keep(email.cc), bcc: keep(email.bcc), dropped: all.filter((a) => blocked.has(a)) };
}

async function loadAttachment(a: IEmailAttachment) {
  const base = { filename: a.filename, contentType: a.content_type ?? undefined, cid: a.content_id ?? undefined };
  if (a.content) return { ...base, content: Buffer.from(a.content, 'base64') };
  await assertPublicHost(a.path!);
  const res = await fetch(a.path!, { redirect: 'error', signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Could not download attachment ${a.filename}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_ATTACHMENT_BYTES) throw new Error(`Attachment ${a.filename} is larger than 40 MB`);
  return { ...base, content: buf };
}

function dkimFor(domain: IDomain | null) {
  if (!domain || domain.status !== 'verified') return undefined;
  return { domainName: domain.name, keySelector: domain.dkim_selector || DKIM_SELECTOR, privateKey: open(domain.dkim_private_key) };
}

registerJobHandler('email.send', async (job) => {
  const email = await Email.findById(job.ref_id);
  if (!email || ['sent', 'delivered', 'canceled', 'failed', 'suppressed', 'bounced', 'complained', 'opened', 'clicked'].includes(email.last_event)) return;
  const app = await EmailApp.findById(email.app_id);
  if (!app) { await recordEmailEvent(email, 'failed', { error: 'The app no longer exists' }); return; }

  const { to, cc, bcc, dropped } = await filterSuppressed(email);
  if (to.length + cc.length + bcc.length === 0) {
    await recordEmailEvent(email, 'suppressed', { recipients: dropped });
    return;
  }

  const domain = email.domain_id ? await Domain.findById(email.domain_id) : null;
  const base = publicBaseNoReq();
  const html = email.html && (email.open_tracking || email.click_tracking)
    ? addTracking(email.html, email._id, base, { open: email.open_tracking, click: email.click_tracking })
    : email.html;

  try {
    const attachments = await Promise.all(email.attachments.map(loadAttachment));
    const info = await getAppTransporter(app).sendMail({
      from: email.from,
      to, cc, bcc,
      replyTo: email.reply_to.length ? email.reply_to : undefined,
      subject: email.subject,
      html: html ?? undefined,
      text: email.text ?? (email.html ? htmlToPlainText(email.html) : undefined),
      headers: { ...email.headers, 'X-Mailer': 'Kor Send', 'X-KorSend-Email-ID': email._id },
      messageId: `<${email._id}@${domainOf(email.from_email)}>`,
      attachments,
      dkim: dkimFor(domain),
    });
    await Email.updateOne({ _id: email._id }, {
      $set: { sent_at: new Date(), message_id: info.messageId, attempts: job.attempts, error_message: null },
      // Attachment bytes are not kept after sending.
      $unset: Object.fromEntries(email.attachments.map((_a, i) => [`attachments.${i}.content`, 1])),
    });
    await recordEmailEvent(email, 'sent', { message_id: info.messageId, accepted: info.accepted, rejected: info.rejected, suppressed: dropped });
  } catch (err) {
    const e = err as Error & { responseCode?: number };
    const permanent = typeof e.responseCode === 'number' && e.responseCode >= 500;
    const lastTry = job.attempts >= job.max_attempts;
    await Email.updateOne({ _id: email._id }, { $set: { attempts: job.attempts, error_message: e.message.slice(0, 500) } });
    if (permanent || lastTry) {
      await recordEmailEvent(email, 'failed', { error: e.message.slice(0, 500), smtp_code: e.responseCode ?? null });
      return;
    }
    if (job.attempts === 1) await recordEmailEvent(email, 'delivery_delayed', { error: e.message.slice(0, 500) });
    return { retryAt: new Date(Date.now() + backoffMs(job.attempts)), error: e.message.slice(0, 500) };
  }
});
