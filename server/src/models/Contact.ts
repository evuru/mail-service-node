import { Schema, model, Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

export interface IContact extends Document<string> {
  _id: string;
  app_id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;           // E.164, for SMS and WhatsApp
  telegram: string | null;        // Telegram chat id or @username
  unsubscribed: boolean;
  properties: Record<string, string | number>;
  segment_ids: string[];
  topics: { topic_id: string; subscription: 'opt_in' | 'opt_out' }[];
  created_at: Date;
  updated_at: Date;
}

const ContactSchema = new Schema<IContact>(
  {
    _id: { type: String, default: uuidv4 },
    app_id: { type: String, required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    first_name: { type: String, default: null },
    last_name: { type: String, default: null },
    phone: { type: String, default: null },
    telegram: { type: String, default: null },
    unsubscribed: { type: Boolean, default: false },
    properties: { type: Schema.Types.Mixed, default: {} },
    segment_ids: { type: [String], default: [] },
    topics: { type: [{ topic_id: String, subscription: String, _id: false }], default: [] },
  },
  { _id: false, timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, minimize: false },
);
ContactSchema.index({ app_id: 1, email: 1 }, { unique: true });
ContactSchema.index({ app_id: 1, created_at: -1, _id: -1 });
ContactSchema.index({ app_id: 1, segment_ids: 1 });
ContactSchema.index({ app_id: 1, phone: 1 }, { sparse: true });

export const Contact = model<IContact>('Contact', ContactSchema);

export interface ISegment extends Document<string> { _id: string; app_id: string; name: string; created_at: Date }
const SegmentSchema = new Schema<ISegment>(
  { _id: { type: String, default: uuidv4 }, app_id: { type: String, required: true }, name: { type: String, required: true, trim: true, maxlength: 100 } },
  { _id: false, timestamps: { createdAt: 'created_at', updatedAt: false } },
);
SegmentSchema.index({ app_id: 1, created_at: -1, _id: -1 });
export const Segment = model<ISegment>('Segment', SegmentSchema);

export interface ITopic extends Document<string> {
  _id: string; app_id: string; name: string; description: string;
  default_subscription: 'opt_in' | 'opt_out'; visibility: 'public' | 'private'; created_at: Date;
}
const TopicSchema = new Schema<ITopic>(
  {
    _id: { type: String, default: uuidv4 },
    app_id: { type: String, required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, default: '' },
    default_subscription: { type: String, enum: ['opt_in', 'opt_out'], default: 'opt_in' },
    visibility: { type: String, enum: ['public', 'private'], default: 'public' },
  },
  { _id: false, timestamps: { createdAt: 'created_at', updatedAt: false } },
);
TopicSchema.index({ app_id: 1, created_at: -1, _id: -1 });
export const Topic = model<ITopic>('Topic', TopicSchema);

export interface IContactProperty extends Document<string> {
  _id: string; app_id: string; key: string; type: 'string' | 'number'; fallback_value: string | number | null; created_at: Date;
}
const ContactPropertySchema = new Schema<IContactProperty>(
  {
    _id: { type: String, default: uuidv4 },
    app_id: { type: String, required: true },
    key: { type: String, required: true, trim: true },
    type: { type: String, enum: ['string', 'number'], required: true },
    fallback_value: { type: Schema.Types.Mixed, default: null },
  },
  { _id: false, timestamps: { createdAt: 'created_at', updatedAt: false } },
);
ContactPropertySchema.index({ app_id: 1, key: 1 }, { unique: true });
ContactPropertySchema.index({ app_id: 1, created_at: -1, _id: -1 });
export const ContactProperty = model<IContactProperty>('ContactProperty', ContactPropertySchema);
