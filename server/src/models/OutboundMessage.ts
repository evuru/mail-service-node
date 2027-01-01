import { Schema, model, Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

export type MessageChannel = 'sms' | 'whatsapp' | 'telegram' | 'kornekt';
export type MessageStatus = 'queued' | 'sending' | 'sent' | 'delivered' | 'read' | 'failed';

/** One non-email message (v2 messages API). Email keeps using EmailLog. */
export interface IOutboundMessage extends Document<string> {
  _id: string;
  app_id: string;
  channel: MessageChannel;
  provider: string;          // e.g. "device"
  to: string;
  text: string;
  status: MessageStatus;
  device_id: string | null;  // device gateway only
  attempts: number;
  error_message: string | null;
  claimed_at: Date | null;
  sent_at: Date | null;
  delivered_at: Date | null;
  read_at: Date | null;
  provider_message_id: string | null;  // the provider's id, used to match delivery receipts
  template: { name: string; language: string; parameters: string[] } | null;  // WhatsApp approved template, when used
  tags: { name: string; value: string }[];
  created_at: Date;
  updated_at: Date;
}

const OutboundMessageSchema = new Schema<IOutboundMessage>(
  {
    _id:           { type: String, default: uuidv4 },
    app_id:        { type: String, required: true, ref: 'EmailApp' },
    channel:       { type: String, enum: ['sms', 'whatsapp', 'telegram', 'kornekt'], required: true },
    provider:      { type: String, required: true },
    to:            { type: String, required: true },
    text:          { type: String, default: '' },
    status:        { type: String, enum: ['queued', 'sending', 'sent', 'delivered', 'read', 'failed'], default: 'queued' },
    device_id:     { type: String, ref: 'SmsDevice', default: null },
    attempts:      { type: Number, default: 0 },
    error_message: { type: String, default: null },
    claimed_at:    { type: Date, default: null },
    sent_at:       { type: Date, default: null },
    delivered_at:  { type: Date, default: null },
    read_at:       { type: Date, default: null },
    provider_message_id: { type: String, default: null },
    template:      { type: new Schema({ name: String, language: String, parameters: [String] }, { _id: false }), default: null },
    tags:          { type: [{ name: String, value: String, _id: false }], default: [] },
  },
  { _id: false, timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);

OutboundMessageSchema.index({ app_id: 1, created_at: -1 });
OutboundMessageSchema.index({ device_id: 1, status: 1, created_at: 1 });
OutboundMessageSchema.index({ provider: 1, provider_message_id: 1 }, { sparse: true });

export const OutboundMessage = model<IOutboundMessage>('OutboundMessage', OutboundMessageSchema);
