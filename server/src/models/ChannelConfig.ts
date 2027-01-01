import { Schema, model, Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import type { MessageChannel } from './OutboundMessage';

/** Which provider an app uses for a channel, with its credentials (sealed). */
export interface IChannelConfig extends Document<string> {
  _id: string;
  app_id: string;
  channel: MessageChannel;
  provider: string;
  credentials: string;          // sealed JSON
  sender: string | null;        // sender id, phone number or bot name
  receipt_token: string;        // part of the delivery receipt URL
  enabled: boolean;
  created_at: Date;
  updated_at: Date;
}

const ChannelConfigSchema = new Schema<IChannelConfig>(
  {
    _id: { type: String, default: uuidv4 },
    app_id: { type: String, required: true, ref: 'EmailApp' },
    channel: { type: String, enum: ['sms', 'whatsapp', 'telegram', 'kornekt'], required: true },
    provider: { type: String, required: true },
    credentials: { type: String, required: true },
    sender: { type: String, default: null },
    receipt_token: { type: String, required: true, unique: true },
    enabled: { type: Boolean, default: true },
  },
  { _id: false, timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } },
);
ChannelConfigSchema.index({ app_id: 1, channel: 1 }, { unique: true });

export const ChannelConfig = model<IChannelConfig>('ChannelConfig', ChannelConfigSchema);
