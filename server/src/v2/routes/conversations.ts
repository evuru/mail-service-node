import { Router, RequestHandler } from 'express';
import { Conversation, IConversation, InboxMessage, IInboxMessage } from '../../models/Conversation';
import { wrap, str, iso } from '../http';
import { listPage } from '../list';
import { notFound, validation } from '../errors';
import { CHANNELS, createMessage, handleInbound } from '../messages/service';
import { recipientProblem } from '../../channels/providers';
import type { MessageChannel } from '../../models/OutboundMessage';

const serialize = (c: IConversation) => ({
  object: 'conversation', id: c._id, channel: c.channel, address: c.address, contact_id: c.contact_id,
  status: c.status, unread: c.unread, started_by: c.started_by,
  last_message_at: iso(c.last_message_at), last_preview: c.last_preview, last_direction: c.last_direction,
  created_at: iso(c.created_at),
});

const serializeMsg = (m: IInboxMessage) => ({
  object: 'inbox_message', id: m._id, conversation_id: m.conversation_id, direction: m.direction, text: m.text,
  message_id: m.message_id, provider: m.provider, created_at: iso(m.created_at),
});

/**
 * The inbox: every customer conversation on SMS, WhatsApp, Telegram and Kornekt.
 *   GET /v2/conversations?status=open&channel=sms&unread=true
 *   GET, PATCH /v2/conversations/:id   { status: open | closed, read: true }
 *   GET, POST /v2/conversations/:id/messages   POST { text } replies on the same channel
 */
export function conversationsRouter(sendLimiter: RequestHandler): Router {
  const r = Router();
  const own = async (appId: string, id: string) => {
    const c = await Conversation.findOne({ _id: id, app_id: appId });
    if (!c) throw notFound('Conversation');
    return c;
  };

  r.get('/', wrap(async (req, res) => {
    const filter: Record<string, unknown> = { app_id: req.emailApp!._id };
    if (typeof req.query.status === 'string') filter.status = req.query.status;
    if (typeof req.query.channel === 'string') filter.channel = req.query.channel;
    if (req.query.unread === 'true') filter.unread = { $gt: 0 };
    res.json(await listPage(Conversation, req, filter, serialize));
  }));

  r.get('/:id', wrap(async (req, res) => res.json(serialize(await own(req.emailApp!._id, req.params.id)))));

  r.patch('/:id', wrap(async (req, res) => {
    const c = await own(req.emailApp!._id, req.params.id);
    if (req.body?.status !== undefined) {
      if (!['open', 'closed'].includes(req.body.status)) throw validation('status must be open or closed');
      c.status = req.body.status;
    }
    if (req.body?.read === true) c.unread = 0;
    await c.save();
    res.json(serialize(c));
  }));

  r.get('/:id/messages', wrap(async (req, res) => {
    const c = await own(req.emailApp!._id, req.params.id);
    res.json(await listPage(InboxMessage, req, { conversation_id: c._id }, serializeMsg));
  }));

  r.post('/:id/messages', sendLimiter, wrap(async (req, res) => {
    const c = await own(req.emailApp!._id, req.params.id);
    const text = str(req.body?.text, 'text', { required: true, max: 4096 })!;
    const m = await createMessage(req.emailApp!, { channel: c.channel, to: c.address, text, provider: req.body?.provider });
    res.json({ object: 'reply', conversation_id: c._id, message_id: m._id, status: m.status });
  }));

  return r;
}

/**
 * POST /v2/inbound { channel, from, text } — hand Kor Send a message a customer
 * sent through a gateway it does not know (or simulate one in the sandbox). It
 * lands in the inbox and fires message.received.
 */
export function inboundRouter(): Router {
  const r = Router();
  r.post('/', wrap(async (req, res) => {
    const channel = str(req.body?.channel, 'channel', { required: true }) as MessageChannel;
    if (!CHANNELS.includes(channel)) throw validation(`channel must be one of ${CHANNELS.join(', ')}`);
    const from = str(req.body?.from, 'from', { required: true, max: 64 })!.trim();
    const problem = recipientProblem(channel, from);
    if (problem) throw validation(problem.replace(/^to /, 'from '));
    const text = str(req.body?.text, 'text', { required: true, max: 4096 })!;
    const optedOut = await handleInbound(req.emailApp!._id, channel, from, text, str(req.body?.provider, 'provider', { max: 50 }) ?? 'api');
    const conv = await Conversation.findOne({ app_id: req.emailApp!._id, channel, address: from });
    res.status(201).json({ object: 'inbound', conversation_id: conv?._id ?? null, opted_out: optedOut });
  }));
  return r;
}
