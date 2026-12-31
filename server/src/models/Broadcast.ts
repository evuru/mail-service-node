import { Schema, model, Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

export type BroadcastStatus = 'draft' | 'scheduled' | 'queued' | 'sending' | 'sent' | 'canceled' | 'failed';

export interface IBroadcast extends Document<string> {
  _id: string;
  app_id: string;
  name: string;
  segment_id: string;
  topic_id: string | null;
  from: string;
  reply_to: string[];
  subject: string;
  html: string | null;
  text: string | null;
  status: BroadcastStatus;
  scheduled_at: Date | null;
  sent_at: Date | null;
  stats: { recipients: number; queued: number; skipped: number };
  cursor: string | null;       // last contact id handled while sending
  created_at: Date;
  updated_at: Date;
}

const BroadcastSchema = new Schema<IBroadcast>(
  {
    _id: { type: String, default: uuidv4 },
    app_id: { type: String, required: true },
    name: { type: String, default: '' },
    segment_id: { type: String, required: true },
    topic_id: { type: String, default: null },
    from: { type: String, required: true },
    reply_to: { type: [String], default: [] },
    subject: { type: String, required: true },
    html: { type: String, default: null },
    text: { type: String, default: null },
    status: { type: String, enum: ['draft', 'scheduled', 'queued', 'sending', 'sent', 'canceled', 'failed'], default: 'draft' },
    scheduled_at: { type: Date, default: null },
    sent_at: { type: Date, default: null },
    cursor: { type: String, default: null },
    stats: { type: new Schema({ recipients: Number, queued: Number, skipped: Number }, { _id: false }), default: () => ({ recipients: 0, queued: 0, skipped: 0 }) },
  },
  { _id: false, timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } },
);
BroadcastSchema.index({ app_id: 1, created_at: -1, _id: -1 });

export const Broadcast = model<IBroadcast>('Broadcast', BroadcastSchema);
