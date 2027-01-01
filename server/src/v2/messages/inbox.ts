import { Conversation, IConversation, InboxMessage } from '../../models/Conversation';
import { Contact } from '../../models/Contact';
import type { IOutboundMessage, MessageChannel } from '../../models/OutboundMessage';
import { emitEvent } from '../webhooks/events';

async function contactFor(appId: string, channel: MessageChannel, address: string): Promise<string | null> {
  const field = channel === 'telegram' ? 'telegram' : channel === 'kornekt' ? null : 'phone';
  if (!field) return null;
  const c = await Contact.findOne({ app_id: appId, [field]: address }).select('_id').lean();
  return c?._id ?? null;
}

async function upsertConversation(appId: string, channel: MessageChannel, address: string, direction: 'inbound' | 'outbound', text: string): Promise<IConversation> {
  const now = new Date();
  const preview = text.slice(0, 140);
  const contactId = await contactFor(appId, channel, address);
  const conv = await Conversation.findOneAndUpdate(
    { app_id: appId, channel, address },
    {
      $set: { last_message_at: now, last_preview: preview, last_direction: direction, ...(direction === 'inbound' ? { status: 'open' } : {}), ...(contactId ? { contact_id: contactId } : {}) },
      $inc: { unread: direction === 'inbound' ? 1 : 0 },
      $setOnInsert: { started_by: direction === 'inbound' ? 'customer' : 'app' },
    },
    { upsert: true, new: true },
  );
  return conv!;
}

/** A customer wrote in: file it in their conversation and tell webhooks (message.received). */
export async function recordInbound(appId: string, channel: MessageChannel, from: string, text: string, provider: string | null, providerMessageId: string | null = null) {
  const conv = await upsertConversation(appId, channel, from, 'inbound', text);
  const msg = await InboxMessage.create({ app_id: appId, conversation_id: conv._id, direction: 'inbound', text, provider, provider_message_id: providerMessageId });
  await emitEvent(appId, 'message.received', {
    conversation_id: conv._id, inbox_message_id: msg._id, channel, from, text, provider, contact_id: conv.contact_id, received_at: msg.created_at.toISOString(),
  });
  return { conv, msg };
}

/** The app sent a message: add it to the customer's conversation. */
export async function recordOutbound(m: IOutboundMessage): Promise<void> {
  const conv = await upsertConversation(m.app_id, m.channel, m.to, 'outbound', m.text || (m.template ? `[template ${m.template.name}]` : ''));
  await InboxMessage.create({ app_id: m.app_id, conversation_id: conv._id, direction: 'outbound', text: m.text, message_id: m._id, provider: m.provider });
}
