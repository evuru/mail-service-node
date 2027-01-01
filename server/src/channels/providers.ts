import crypto from 'crypto';
import type { MessageChannel, IOutboundMessage } from '../models/OutboundMessage';
import { channelFetch } from './net';
import { assertPublicHost, checkUrlShape } from '../lib/netGuard';
import { isE164 } from './types';

/**
 * Provider adapters for the v2 messages API. Each app connects its own account
 * (POST /v2/channels); Kor Send calls the provider's HTTP API with it. No provider
 * SDKs are needed. The device gateway (phones that send SMS) lives in
 * deviceGateway.ts; a private fork can add more adapters with registerAdapter.
 */
export type Credentials = Record<string, string>;

export interface DeliveryResult {
  provider_message_id: string | null;
  status: 'sent' | 'delivered';
}


export class ProviderError extends Error {
  /** retry: the provider was unreachable or busy (network, 429, 5xx). */
  constructor(message: string, public retry: boolean) { super(message); }
}

export interface ProviderAdapter {
  id: string;
  label: string;
  channels: MessageChannel[];
  /** Field names the app must give in credentials. */
  credentialFields: string[];
  /** The sender (sender id, phone number) is required for these channels. */
  senderRequired?: MessageChannel[];
  validate?(creds: Credentials, sender: string | null, channel: MessageChannel): Promise<string | null> | string | null;
  send(msg: IOutboundMessage, creds: Credentials, sender: string | null, ctx: { receiptUrl: string | null }): Promise<DeliveryResult>;
  /** True when the provider posts delivery receipts back to us. */
  receipts?: boolean;
}

const digits = (e164: string) => e164.replace(/^\+/, '');

async function readJson(res: Response, name: string): Promise<Record<string, unknown>> {
  const text = await res.text();
  let body: Record<string, unknown> = {};
  try { body = text ? JSON.parse(text) : {}; } catch { body = { raw: text.slice(0, 300) }; }
  if (!res.ok) {
    const detail = JSON.stringify(body).slice(0, 300);
    throw new ProviderError(`${name} answered HTTP ${res.status}: ${detail}`, res.status === 429 || res.status >= 500);
  }
  return body;
}

async function call(url: string, init: RequestInit, name: string) {
  try {
    return await readJson(await channelFetch(url, init), name);
  } catch (err) {
    if (err instanceof ProviderError) throw err;
    throw new ProviderError(`Could not reach ${name}: ${(err as Error).message}`, true);
  }
}

// ─── Termii (SMS, Nigeria and Africa) ────────────────────────────────────────

const termii: ProviderAdapter = {
  id: 'termii', label: 'Termii', channels: ['sms'], credentialFields: ['api_key'], senderRequired: ['sms'],
  validate(creds) {
    if (creds.base_url && !/^https:\/\/[a-z0-9.-]+\.termii\.com\/?$/i.test(creds.base_url)) return 'base_url must be your Termii API address, such as https://v3.api.termii.com';
    return null;
  },
  async send(msg, creds, sender) {
    const base = (creds.base_url || 'https://api.ng.termii.com').replace(/\/$/, '');
    const body = await call(`${base}/api/sms/send`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: creds.api_key, to: digits(msg.to), from: sender, sms: msg.text, type: 'plain', channel: creds.route || 'generic' }),
    }, 'Termii');
    return { provider_message_id: String(body.message_id ?? '') || null, status: 'sent' };
  },
};

// ─── Twilio (SMS and WhatsApp) ───────────────────────────────────────────────

const twilio: ProviderAdapter = {
  id: 'twilio', label: 'Twilio', channels: ['sms', 'whatsapp'], credentialFields: ['account_sid', 'auth_token'], senderRequired: ['sms', 'whatsapp'],
  receipts: true,
  validate(creds, sender) {
    if (!/^AC[0-9a-f]{32}$/i.test(creds.account_sid)) return 'account_sid must look like AC followed by 32 characters';
    if (sender && !isE164(sender) && !/^MG[0-9a-f]{32}$/i.test(sender) && !/^[A-Za-z0-9 ]{1,11}$/.test(sender)) return 'sender must be a phone number in E.164 format, a Messaging Service SID or an alphanumeric sender id';
    return null;
  },
  async send(msg, creds, sender, ctx) {
    const wa = msg.channel === 'whatsapp';
    const form = new URLSearchParams({ To: wa ? `whatsapp:${msg.to}` : msg.to, Body: msg.text });
    if (sender?.startsWith('MG')) form.set('MessagingServiceSid', sender);
    else form.set('From', wa ? `whatsapp:${sender}` : sender!);
    if (ctx.receiptUrl) form.set('StatusCallback', ctx.receiptUrl);
    const body = await call(`https://api.twilio.com/2010-04-01/Accounts/${creds.account_sid}/Messages.json`, {
      method: 'POST',
      headers: { Authorization: `Basic ${Buffer.from(`${creds.account_sid}:${creds.auth_token}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    }, 'Twilio');
    return { provider_message_id: (body.sid as string) ?? null, status: 'sent' };
  },
};

/** Twilio's X-Twilio-Signature: base64 HMAC-SHA1 of the full URL plus sorted form params. */
export function twilioSignature(authToken: string, url: string, params: Record<string, string>): string {
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join('');
  return crypto.createHmac('sha1', authToken).update(data).digest('base64');
}

// ─── Africa's Talking (SMS) ──────────────────────────────────────────────────

const africasTalking: ProviderAdapter = {
  id: 'africastalking', label: "Africa's Talking", channels: ['sms'], credentialFields: ['username', 'api_key'],
  async send(msg, creds, sender) {
    const sandbox = creds.username === 'sandbox';
    const form = new URLSearchParams({ username: creds.username, to: msg.to, message: msg.text });
    if (sender) form.set('from', sender);
    const body = await call(`https://api.${sandbox ? 'sandbox.' : ''}africastalking.com/version1/messaging`, {
      method: 'POST', headers: { apiKey: creds.api_key, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    }, "Africa's Talking");
    const r = ((body.SMSMessageData as { Recipients?: { messageId?: string; status?: string }[] })?.Recipients ?? [])[0];
    if (!r || (r.status && !/success|sent/i.test(r.status))) throw new ProviderError(`Africa's Talking did not accept the message: ${r?.status ?? 'no recipient in the answer'}`, false);
    return { provider_message_id: r.messageId ?? null, status: 'sent' };
  },
};

// ─── Any HTTP SMS gateway ────────────────────────────────────────────────────

const httpGateway: ProviderAdapter = {
  id: 'http', label: 'HTTP gateway', channels: ['sms'], credentialFields: ['url'],
  async validate(creds) {
    const p = checkUrlShape(creds.url);
    if (p) return p.replace('endpoint', 'url');
    try { await assertPublicHost(creds.url); } catch (e) { return (e as Error).message.replace('endpoint', 'url'); }
    if (creds.header_name && !/^[A-Za-z0-9-]{1,100}$/.test(creds.header_name)) return 'header_name is not a valid header name';
    return null;
  },
  async send(msg, creds, sender) {
    await assertPublicHost(creds.url);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (creds.header_name && creds.header_value) headers[creds.header_name] = creds.header_value;
    const body = await call(creds.url, { method: 'POST', headers, body: JSON.stringify({ id: msg._id, to: msg.to, from: sender, text: msg.text }) }, 'The SMS gateway');
    return { provider_message_id: (body.id as string) ?? null, status: 'sent' };
  },
};

// ─── WhatsApp Cloud API (Meta) ───────────────────────────────────────────────

const GRAPH = 'https://graph.facebook.com/v21.0';

const whatsappCloud: ProviderAdapter = {
  id: 'whatsapp_cloud', label: 'WhatsApp Cloud API', channels: ['whatsapp'], credentialFields: ['access_token', 'phone_number_id'],
  receipts: true,
  validate(creds) {
    if (!/^\d{5,20}$/.test(creds.phone_number_id)) return 'phone_number_id must be the numeric id of your WhatsApp number';
    return null;
  },
  async send(msg, creds) {
    const payload: Record<string, unknown> = { messaging_product: 'whatsapp', recipient_type: 'individual', to: digits(msg.to) };
    if (msg.template) {
      payload.type = 'template';
      const params = msg.template.parameters ?? [];
      payload.template = {
        name: msg.template.name, language: { code: msg.template.language },
        ...(params.length ? { components: [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }] } : {}),
      };
    } else {
      payload.type = 'text';
      payload.text = { body: msg.text, preview_url: true };
    }
    const body = await call(`${GRAPH}/${creds.phone_number_id}/messages`, {
      method: 'POST', headers: { Authorization: `Bearer ${creds.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }, 'WhatsApp');
    const id = ((body.messages as { id?: string }[]) ?? [])[0]?.id ?? null;
    return { provider_message_id: id, status: 'sent' };
  },
};

// ─── Telegram Bot API ────────────────────────────────────────────────────────

const telegram: ProviderAdapter = {
  id: 'telegram', label: 'Telegram Bot API', channels: ['telegram'], credentialFields: ['bot_token'],
  receipts: true, // the receipt URL takes replies: setWebhook(url, secret_token = the token at the end of the URL)
  validate(creds) {
    if (!/^\d{5,15}:[A-Za-z0-9_-]{30,}$/.test(creds.bot_token)) return 'bot_token must be the token BotFather gave you, like 123456:ABC…';
    return null;
  },
  async send(msg, creds) {
    const body = await call(`https://api.telegram.org/bot${creds.bot_token}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: msg.to, text: msg.text }),
    }, 'Telegram');
    const id = (body.result as { message_id?: number })?.message_id;
    return { provider_message_id: id !== undefined ? String(id) : null, status: 'sent' };
  },
};

// ─── Sandbox (no provider yet) ───────────────────────────────────────────────

/**
 * Sends nothing. Messages go through the whole pipeline (queue, statuses,
 * webhooks, inbox) and end as "delivered", so an app can be built and tested
 * before any provider account exists. Works on every channel, Kornekt included.
 */
const sandbox: ProviderAdapter = {
  id: 'sandbox', label: 'Sandbox (sends nothing)', channels: ['sms', 'whatsapp', 'telegram', 'kornekt'], credentialFields: [],
  async send(msg) {
    return { provider_message_id: `sbx_${msg._id.replace(/-/g, '').slice(0, 16)}`, status: 'delivered' };
  },
};

const adapters = new Map<string, ProviderAdapter>(
  [termii, twilio, africasTalking, httpGateway, whatsappCloud, telegram, sandbox].map((a) => [a.id, a]),
);

export function registerAdapter(a: ProviderAdapter): void { adapters.set(a.id, a); }
export function getAdapter(id: string): ProviderAdapter | undefined { return adapters.get(id); }
export function listAdapters(): ProviderAdapter[] { return [...adapters.values()]; }

/** Recipient rules per channel. */
export function recipientProblem(channel: MessageChannel, to: string): string | null {
  if (channel === 'sms' || channel === 'whatsapp') return isE164(to) ? null : 'to must be a phone number in E.164 format, e.g. +2348012345678';
  if (channel === 'telegram') return /^-?\d{5,20}$|^@[A-Za-z0-9_]{5,32}$/.test(to) ? null : 'to must be a Telegram chat id or @username that has messaged your bot';
  if (channel === 'kornekt') return /^[A-Za-z0-9_-]{3,64}$/.test(to) ? null : 'to must be a Kornekt user id';
  return null;
}

/** GSM-7 messages are 160 characters a segment (153 when split); others 70 (67). */
export function smsSegments(text: string): number {
  // eslint-disable-next-line no-control-regex
  const gsm = /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ ÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/.test(text);
  const len = [...text].length;
  const [one, many] = gsm ? [160, 153] : [70, 67];
  return len <= one ? 1 : Math.ceil(len / many);
}
