import { Schema, model, Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import type { MessageChannel } from './OutboundMessage';

/**
 * Two-way messaging inbox. A conversation is one customer on one channel. It
 * starts when the customer writes in (the customer-first, "reverse" direction)
 * or when the app messages them, and holds both sides.
 */
export interface IConversation extends Document<string> {
  _id: string;
  app_id: string;
  channel: MessageChannel;
  address: string;              // the customer's phone, chat id or Kornekt user id
  contact_id: string | null;
  status: 'open' | 'closed';
  unread: number;
  started_by: 'customer' | 'app';
  last_message_at: Date;
  last_preview: string;
  last_direction: 'inbound' | 'outbound';
  created_at: Date;
  updated_at: Date;
}

const ConversationSchema = new Schema<IConversation>(
  {
    _id: { type: String, default: uuidv4 },
    app_id: { type: String, required: true },
    channel: { type: String, enum: ['sms', 'whatsapp', 'telegram', 'kornekt'], required: true },
    address: { type: String, required: true },
    contact_id: { type: String, default: null },
    status: { type: String, enum: ['open', 'closed'], default: 'open' },
    unread: { type: Number, default: 0 },
    started_by: { type: String, enum: ['customer', 'app'], required: true },
    last_message_at: { type: Date, default: Date.now },
    last_preview: { type: String, default: '' },
    last_direction: { type: String, enum: ['inbound', 'outbound'], required: true },
  },
  { _id: false, timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } },
);
ConversationSchema.index({ app_id: 1, channel: 1, address: 1 }, { unique: true });
ConversationSchema.index({ app_id: 1, created_at: -1, _id: -1 });
ConversationSchema.index({ app_id: 1, last_message_at: -1 });

export const Conversation = model<IConversation>('Conversation', ConversationSchema);

export interface IInboxMessage extends Document<string> {
  _id: string;
  app_id: string;
  conversation_id: string;
  direction: 'inbound' | 'outbound';
  text: string;
  message_id: string | null;        // the OutboundMessage, for replies
  provider: string | null;
  provider_message_id: string | null;
  created_at: Date;
}

const InboxMessageSchema = new Schema<IInboxMessage>(
  {
    _id: { type: String, default: uuidv4 },
    app_id: { type: String, required: true },
    conversation_id: { type: String, required: true },
    direction: { type: String, enum: ['inbound', 'outbound'], required: true },
    text: { type: String, default: '' },
    message_id: { type: String, default: null },
    provider: { type: String, default: null },
    provider_message_id: { type: String, default: null },
  },
  { _id: false, timestamps: { createdAt: 'created_at', updatedAt: false } },
);
InboxMessageSchema.index({ conversation_id: 1, created_at: -1, _id: -1 });

export const InboxMessage = model<IInboxMessage>('InboxMessage', InboxMessageSchema);
