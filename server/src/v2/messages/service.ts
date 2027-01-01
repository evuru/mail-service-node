import crypto from 'crypto';
import { IEmailApp } from '../../models/EmailApp';
import { OutboundMessage, IOutboundMessage, MessageChannel, MessageStatus } from '../../models/OutboundMessage';
import { ChannelConfig, IChannelConfig } from '../../models/ChannelConfig';
import { Suppression } from '../../models/Suppression';
import { getProvider, MessageError } from '../../channels';
import { getAdapter, ProviderError, recipientProblem, Credentials } from '../../channels/providers';
import { open } from '../../lib/secretBox';
import { V2Error, validation } from '../errors';
import { obj, publicBaseNoReq, str } from '../http';
import { enqueue, registerJobHandler, backoffMs } from '../queue';
import { emitEvent, WebhookEventType } from '../webhooks/events';
import { parseScheduledAt } from '../emails/pipeline';
import { recordInbound, recordOutbound } from './inbox';

export const CHANNELS: MessageChannel[] = ['sms', 'whatsapp', 'telegram', 'kornekt'];
const MAX_TEXT = { sms: 1600, whatsapp: 4096, telegram: 4096, kornekt: 4096 } as const;
const MAX_SEND_ATTEMPTS = 5;

export const receiptUrl = (config: IChannelConfig) => `${publicBaseNoReq()}/v2/receipts/${config.receipt_token}`;
export const newReceiptToken = () => crypto.randomBytes(24).toString('base64url');

export function messageWebhookData(m: IOutboundMessage, extra: Record<string, unknown> = {}) {
  return {
    message_id: m._id, channel: m.channel, provider: m.provider, to: m.to, status: m.status,
    tags: Object.fromEntries((m.tags ?? []).map((t) => [t.name, t.value])), created_at: m.created_at.toISOString(),
    ...(m.error_message ? { error: m.error_message } : {}), ...extra,
  };
}

const ORDER: Record<MessageStatus, number> = { queued: 0, sending: 1, sent: 2, delivered: 3, read: 4, failed: 5 };

/** Moves a message to a new status (never backwards) and tells webhooks. */
export async function setMessageStatus(m: IOutboundMessage, status: MessageStatus, patch: Partial<IOutboundMessage> = {}): Promise<void> {
  if (m.status === 'failed' || ORDER[status] < ORDER[m.status]) return;
  const now = new Date();
  const set: Record<string, unknown> = { status, ...patch };
  if (status === 'sent') set.sent_at = m.sent_at ?? now;
  if (status === 'delivered') { set.delivered_at = now; set.sent_at = m.sent_at ?? now; }
  if (status === 'read') { set.read_at = now; set.delivered_at = m.delivered_at ?? now; }
  await OutboundMessage.updateOne({ _id: m._id }, { $set: set });
  Object.assign(m, set);
  if (status !== 'sending') await emitEvent(m.app_id, `message.${status}` as WebhookEventType, messageWebhookData(m));
}

export interface CreateMessageInput {
  channel?: unknown; to?: unknown; text?: unknown; provider?: unknown; device_id?: unknown;
  whatsapp_template?: unknown; tags?: unknown; scheduled_at?: unknown;
}

function parseTags(v: unknown) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > 50) throw validation('tags must be a list of up to 50 { name, value }');
  return v.map((t) => {
    if (typeof t?.name !== 'string' || !/^[A-Za-z0-9_-]{1,256}$/.test(t.name)) throw validation('tag names may only use letters, numbers, _ and -');
    if (t.value !== undefined && (typeof t.value !== 'string' || !/^[A-Za-z0-9_-]{0,256}$/.test(t.value))) throw validation('tag values may only use letters, numbers, _ and -');
    return { name: t.name, value: t.value ?? '' };
  });
}

export async function createMessage(app: IEmailApp, input: CreateMessageInput): Promise<IOutboundMessage> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw validation('The request body must be a JSON object');
  const channel = str(input.channel, 'channel', { required: true }) as MessageChannel;
  if (!CHANNELS.includes(channel)) throw validation(`channel must be one of ${CHANNELS.join(', ')}`);
  const to = str(input.to, 'to', { required: true, max: 64 })!.trim();
  const problem = recipientProblem(channel, to);
  if (problem) throw validation(problem);
  const text = str(input.text, 'text', { max: MAX_TEXT[channel] }) ?? '';
  const tags = parseTags(input.tags);
  const scheduledAt = parseScheduledAt(input.scheduled_at);

  let template: IOutboundMessage['template'] = null;
  if (input.whatsapp_template !== undefined && input.whatsapp_template !== null) {
    if (channel !== 'whatsapp') throw validation('whatsapp_template only applies to the whatsapp channel');
    const t = obj(input.whatsapp_template, 'whatsapp_template')!;
    const parameters = t.parameters ?? [];
    if (!Array.isArray(parameters) || parameters.some((p) => typeof p !== 'string')) throw validation('whatsapp_template.parameters must be a list of strings');
    template = {
      name: str(t.name, 'whatsapp_template.name', { required: true, max: 512 })!,
      language: str(t.language, 'whatsapp_template.language', { max: 15 }) ?? 'en',
      parameters: parameters as string[],
    };
  }
  if (!text.trim() && !template) throw validation('text is required');

  // Provider: as asked, or the one the app connected for this channel.
  const requested = str(input.provider, 'provider', { max: 50 });
  const config = await ChannelConfig.findOne({ app_id: app._id, channel, enabled: true });
  const provider = requested ?? config?.provider;
  if (!provider) throw new V2Error(422, 'channel_not_configured', `No provider is connected for ${channel}. Connect one with POST /v2/channels, or send with "provider": "sandbox" to test without one.`);
  if (channel === 'kornekt' && provider !== 'sandbox') throw new V2Error(422, 'channel_unavailable', 'The Kornekt channel has no provider yet. Use "provider": "sandbox" to build and test against it.');
  if (provider !== 'device' && provider !== 'sandbox' && (!config || config.provider !== provider)) {
    throw new V2Error(422, 'channel_not_configured', `The ${provider} provider is not connected for ${channel} on this app.`);
  }

  const suppressed = await Suppression.exists({ app_id: app._id, channel, address: to.toLowerCase() });

  if (provider === 'device') {
    if (channel !== 'sms') throw validation('The device gateway only sends SMS');
    if (scheduledAt) throw validation('scheduled_at is not supported for phone-sent SMS yet');
    if (suppressed) return failSuppressed(app, channel, to, text, 'device', tags);
    try {
      const m = await getProvider('device')!.send({ appId: app._id, channel, to, text, options: input.device_id !== undefined ? { device_id: input.device_id } : undefined });
      if (tags.length) { m.tags = tags; await OutboundMessage.updateOne({ _id: m._id }, { $set: { tags } }); }
      await emitEvent(app._id, 'message.queued', messageWebhookData(m));
      await recordOutbound(m);
      return m;
    } catch (e) {
      if (e instanceof MessageError) throw new V2Error(e.code === 'not_found' ? 404 : 422, e.code, e.message);
      throw e;
    }
  }

  if (suppressed) return failSuppressed(app, channel, to, text, provider, tags);
  const m = await OutboundMessage.create({ app_id: app._id, channel, provider, to, text, template, tags, status: 'queued' });
  await enqueue('message.send', m._id, { appId: app._id, runAt: scheduledAt ?? new Date(), maxAttempts: MAX_SEND_ATTEMPTS });
  await emitEvent(app._id, 'message.queued', messageWebhookData(m, scheduledAt ? { scheduled_at: scheduledAt.toISOString() } : {}));
  await recordOutbound(m);
  return m;
}

async function failSuppressed(app: IEmailApp, channel: MessageChannel, to: string, text: string, provider: string, tags: { name: string; value: string }[]) {
  const m = await OutboundMessage.create({ app_id: app._id, channel, provider, to, text, tags, status: 'failed', error_message: 'The recipient opted out of this channel' });
  await emitEvent(app._id, 'message.failed', messageWebhookData(m));
  return m;
}

registerJobHandler('message.send', async (job) => {
  const m = await OutboundMessage.findById(job.ref_id);
  if (!m || m.status !== 'queued') return;
  const adapter = getAdapter(m.provider);
  if (m.provider === 'sandbox' && adapter) {
    const r = await adapter.send(m, {}, null, { receiptUrl: null });
    await setMessageStatus(m, 'sent', { provider_message_id: r.provider_message_id, attempts: job.attempts });
    await setMessageStatus(m, r.status);
    return;
  }
  const config = await ChannelConfig.findOne({ app_id: m.app_id, channel: m.channel, provider: m.provider });
  if (!config || !adapter) {
    await setMessageStatus(m, 'failed', { error_message: `The ${m.provider} provider is no longer connected` });
    return;
  }
  let creds: Credentials;
  try { creds = JSON.parse(open(config.credentials)); } catch {
    await setMessageStatus(m, 'failed', { error_message: 'The provider credentials could not be read. Connect the channel again.' });
    return;
  }
  try {
    const r = await adapter.send(m, creds, config.sender, { receiptUrl: adapter.receipts ? receiptUrl(config) : null });
    await setMessageStatus(m, r.status, { provider_message_id: r.provider_message_id, attempts: job.attempts, error_message: null });
  } catch (err) {
    const e = err as Error;
    const retry = err instanceof ProviderError ? err.retry : true;
    await OutboundMessage.updateOne({ _id: m._id }, { $set: { attempts: job.attempts, error_message: e.message.slice(0, 500) } });
    if (!retry || job.attempts >= job.max_attempts) {
      await setMessageStatus(m, 'failed', { error_message: e.message.slice(0, 500) });
      return;
    }
    return { retryAt: new Date(Date.now() + backoffMs(job.attempts)), error: e.message.slice(0, 500) };
  }
});

const STOP_WORDS = /^\s*(stop|stopall|unsubscribe|cancel|end|quit|opt\s?out)\s*$/i;

/**
 * A message from a customer: filed in the inbox (message.received). STOP and
 * friends also opt them out of the channel. Returns whether they opted out.
 */
export async function handleInbound(appId: string, channel: MessageChannel, from: string, text: string, provider: string | null = null, providerMessageId: string | null = null): Promise<boolean> {
  await recordInbound(appId, channel, from, text, provider, providerMessageId);
  if (!STOP_WORDS.test(text)) return false;
  await Suppression.updateOne(
    { app_id: appId, channel, address: from.toLowerCase() },
    { $setOnInsert: { reason: 'opt_out', source: 'inbound' } },
    { upsert: true },
  );
  return true;
}
