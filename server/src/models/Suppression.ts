import { Schema, model, Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

export type SuppressionChannel = 'email' | 'sms' | 'whatsapp' | 'telegram' | 'kornekt';
export type SuppressionReason = 'bounce' | 'complaint' | 'manual' | 'opt_out';

/**
 * v2 suppression list: addresses v2 will not send to on a channel. v1's own
 * unsubscribe list (Unsubscribe) is also honoured by v2 for email, but v1 never
 * reads this list, so v1 behaviour is unchanged.
 */
export interface ISuppression extends Document<string> {
  _id: string;
  app_id: string;
  channel: SuppressionChannel;
  address: string;
  reason: SuppressionReason;
  source: string | null;        // e.g. the email id that bounced
  created_at: Date;
}

const SuppressionSchema = new Schema<ISuppression>(
  {
    _id: { type: String, default: uuidv4 },
    app_id: { type: String, required: true },
    channel: { type: String, enum: ['email', 'sms', 'whatsapp', 'telegram', 'kornekt'], required: true },
    address: { type: String, required: true, lowercase: true, trim: true },
    reason: { type: String, enum: ['bounce', 'complaint', 'manual', 'opt_out'], required: true },
    source: { type: String, default: null },
  },
  { _id: false, timestamps: { createdAt: 'created_at', updatedAt: false } },
);
SuppressionSchema.index({ app_id: 1, channel: 1, address: 1 }, { unique: true });
SuppressionSchema.index({ app_id: 1, created_at: -1, _id: -1 });

export const Suppression = model<ISuppression>('Suppression', SuppressionSchema);
