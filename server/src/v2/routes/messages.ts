import { Router, RequestHandler } from 'express';
import { OutboundMessage, IOutboundMessage } from '../../models/OutboundMessage';
import { ChannelConfig, IChannelConfig } from '../../models/ChannelConfig';
import { seal } from '../../lib/secretBox';
import { getAdapter, listAdapters, smsSegments } from '../../channels/providers';
import { wrap, str, iso, obj } from '../http';
import { idempotency } from '../idempotency';
import { listPage } from '../list';
import { notFound, validation, V2Error } from '../errors';
import { requireFullAccess } from '../auth';
import { CHANNELS, createMessage, CreateMessageInput, newReceiptToken, receiptUrl } from '../messages/service';
import type { MessageChannel } from '../../models/OutboundMessage';

export function serializeMessage(m: IOutboundMessage) {
  return {
    object: 'message', id: m._id, channel: m.channel, provider: m.provider, to: m.to, text: m.text,
    ...(m.channel === 'sms' ? { segments: smsSegments(m.text) } : {}),
    whatsapp_template: m.template ? { name: m.template.name, language: m.template.language, parameters: m.template.parameters } : null,
    status: m.status, error: m.error_message, tags: m.tags ?? [], device_id: m.device_id,
    provider_message_id: m.provider_message_id ?? null,
    created_at: iso(m.created_at), sent_at: iso(m.sent_at), delivered_at: iso(m.delivered_at), read_at: iso(m.read_at),
  };
}

/** POST /v2/messages (one channel API for SMS, WhatsApp and Telegram), batch, list, get. */
export function messagesRouter(sendLimiter: RequestHandler): Router {
  const r = Router();
  r.post('/', sendLimiter, idempotency, wrap(async (req, res) => {
    const m = await createMessage(req.emailApp!, req.body as CreateMessageInput);
    res.json({ id: m._id, status: m.status });
  }));
  r.post('/batch', sendLimiter, idempotency, wrap(async (req, res) => {
    const items = req.body;
    if (!Array.isArray(items) || items.length === 0 || items.length > 100) throw validation('The body must be a list of 1 to 100 messages');
    const data: { id: string; status: string }[] = [];
    const errors: { index: number; message: string }[] = [];
    for (const [i, item] of items.entries()) {
      try {
        const m = await createMessage(req.emailApp!, item);
        data.push({ id: m._id, status: m.status });
      } catch (e) {
        if (!(e instanceof V2Error)) throw e;
        errors.push({ index: i, message: e.message });
      }
    }
    res.json({ data, errors });
  }));
  r.get('/', requireFullAccess, wrap(async (req, res) => {
    const filter: Record<string, unknown> = { app_id: req.emailApp!._id };
    if (typeof req.query.channel === 'string') filter.channel = req.query.channel;
    res.json(await listPage(OutboundMessage, req, filter, serializeMessage));
  }));
  r.get('/:id', requireFullAccess, wrap(async (req, res) => {
    const m = await OutboundMessage.findOne({ _id: req.params.id, app_id: req.emailApp!._id });
    if (!m) throw notFound('Message');
    res.json(serializeMessage(m));
  }));
  return r;
}

const serializeChannel = (c: IChannelConfig) => {
  const adapter = getAdapter(c.provider);
  return {
    object: 'channel', id: c._id, channel: c.channel, provider: c.provider, sender: c.sender, enabled: c.enabled,
    receipt_url: adapter?.receipts ? receiptUrl(c) : null,
    created_at: iso(c.created_at), updated_at: iso(c.updated_at),
  };
};

/** GET, POST /v2/channels: connect a provider account for a channel. DELETE /v2/channels/:channel. */
export function channelsRouter(): Router {
  const r = Router();

  r.get('/', wrap(async (req, res) => {
    const configs = await ChannelConfig.find({ app_id: req.emailApp!._id }).sort({ channel: 1 });
    res.json({
      object: 'list', has_more: false, data: configs.map(serializeChannel),
      providers: [
        { id: 'device', label: 'Phones you own (device gateway)', channels: ['sms'], credential_fields: [] },
        ...listAdapters().map((a) => ({ id: a.id, label: a.label, channels: a.channels, credential_fields: a.credentialFields })),
      ],
    });
  }));

  r.post('/', wrap(async (req, res) => {
    const channel = str(req.body?.channel, 'channel', { required: true }) as MessageChannel;
    if (!CHANNELS.includes(channel) || channel === 'kornekt') throw validation('channel must be sms, whatsapp or telegram');
    const provider = str(req.body?.provider, 'provider', { required: true, max: 50 })!;
    const sender = str(req.body?.sender, 'sender', { max: 64 }) ?? null;
    const credsIn = obj(req.body?.credentials, 'credentials') ?? {};
    const creds: Record<string, string> = {};
    for (const [k, v] of Object.entries(credsIn)) {
      if (typeof v !== 'string' || v.length > 2000) throw validation(`credentials.${k} must be a string`);
      creds[k] = v;
    }
    if (provider === 'device') {
      if (channel !== 'sms') throw validation('The device gateway only sends SMS');
    } else {
      const adapter = getAdapter(provider);
      if (!adapter || !adapter.channels.includes(channel)) throw validation(`${provider} is not a provider for ${channel}`);
      const missing = adapter.credentialFields.filter((f) => !creds[f]);
      if (missing.length) throw validation(`credentials needs ${missing.join(', ')}`);
      if (adapter.senderRequired?.includes(channel) && !sender) throw validation(`sender is required for ${adapter.label} ${channel}`);
      const problem = await adapter.validate?.(creds, sender, channel);
      if (problem) throw validation(problem);
    }
    const existing = await ChannelConfig.findOne({ app_id: req.emailApp!._id, channel });
    const c = await ChannelConfig.findOneAndUpdate(
      { app_id: req.emailApp!._id, channel },
      { $set: { provider, sender, credentials: seal(JSON.stringify(creds)), enabled: true }, $setOnInsert: { receipt_token: newReceiptToken() } },
      { upsert: true, new: true },
    );
    res.status(existing ? 200 : 201).json(serializeChannel(c!));
  }));

  r.patch('/:channel', wrap(async (req, res) => {
    const c = await ChannelConfig.findOne({ app_id: req.emailApp!._id, channel: req.params.channel });
    if (!c) throw notFound('Channel');
    if (typeof req.body?.enabled !== 'boolean') throw validation('enabled (true or false) is required');
    c.enabled = req.body.enabled;
    await c.save();
    res.json(serializeChannel(c));
  }));

  r.delete('/:channel', wrap(async (req, res) => {
    const c = await ChannelConfig.findOneAndDelete({ app_id: req.emailApp!._id, channel: req.params.channel });
    if (!c) throw notFound('Channel');
    res.json({ object: 'channel', id: c._id, deleted: true });
  }));

  return r;
}
