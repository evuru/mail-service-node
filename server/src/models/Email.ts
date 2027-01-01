import { Schema, model, Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

export type EmailEventType =
  | 'queued' | 'scheduled' | 'sent' | 'delivered' | 'delivery_delayed' | 'bounced'
  | 'complained' | 'opened' | 'clicked' | 'failed' | 'canceled' | 'suppressed';

export interface IEmailAttachment {
  filename: string;
  content_type: string | null;
  size: number;
  content_id: string | null;   // for inline images: <img src="cid:…">
  content: string | null;      // base64; cleared once sent
  path: string | null;         // or a URL to fetch at send time
}

/** One v2 email (POST /v2/emails). v1 sends keep using EmailLog. */
export interface IEmail extends Document<string> {
  _id: string;
  app_id: string;
  api_key_id: string | null;
  from: string;
  from_email: string;
  to: string[];
  cc: string[];
  bcc: string[];
  reply_to: string[];
  subject: string;
  html: string | null;
  text: string | null;
  headers: Record<string, string>;
  tags: { name: string; value: string }[];
  attachments: IEmailAttachment[];
  template: { id: string; slug: string; version: number | null } | null;
  alias_name: string | null;
  domain_id: string | null;
  open_tracking: boolean;
  click_tracking: boolean;
  last_event: EmailEventType;
  scheduled_at: Date | null;
  sent_at: Date | null;
  message_id: string | null;
  attempts: number;
  error_message: string | null;
  broadcast_id: string | null;
  contact_id: string | null;
  created_at: Date;
  updated_at: Date;
}

const AttachmentSchema = new Schema<IEmailAttachment>(
  {
    filename: { type: String, required: true },
    content_type: { type: String, default: null },
    size: { type: Number, default: 0 },
    content_id: { type: String, default: null },
    content: { type: String, default: null },
    path: { type: String, default: null },
  },
  { _id: false },
);

const EVENTS = ['queued', 'scheduled', 'sent', 'delivered', 'delivery_delayed', 'bounced', 'complained', 'opened', 'clicked', 'failed', 'canceled', 'suppressed'];

const EmailSchema = new Schema<IEmail>(
  {
    _id: { type: String, default: uuidv4 },
    app_id: { type: String, required: true, ref: 'EmailApp' },
    api_key_id: { type: String, default: null },
    from: { type: String, required: true },
    from_email: { type: String, required: true },
    to: { type: [String], required: true },
    cc: { type: [String], default: [] },
    bcc: { type: [String], default: [] },
    reply_to: { type: [String], default: [] },
    subject: { type: String, required: true },
    html: { type: String, default: null },
    text: { type: String, default: null },
    headers: { type: Schema.Types.Mixed, default: {} },
    tags: { type: [{ name: String, value: String, _id: false }], default: [] },
    attachments: { type: [AttachmentSchema], default: [] },
    template: { type: new Schema({ id: String, slug: String, version: Number }, { _id: false }), default: null },
    alias_name: { type: String, default: null },
    domain_id: { type: String, default: null },
    open_tracking: { type: Boolean, default: false },
    click_tracking: { type: Boolean, default: false },
    last_event: { type: String, enum: EVENTS, default: 'queued' },
    scheduled_at: { type: Date, default: null },
    sent_at: { type: Date, default: null },
    message_id: { type: String, default: null },
    attempts: { type: Number, default: 0 },
    error_message: { type: String, default: null },
    broadcast_id: { type: String, default: null },
    contact_id: { type: String, default: null },
  },
  { _id: false, timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, minimize: false },
);

EmailSchema.index({ app_id: 1, created_at: -1, _id: -1 });
EmailSchema.index({ message_id: 1 }, { sparse: true });
EmailSchema.index({ broadcast_id: 1 }, { sparse: true });

export const Email = model<IEmail>('Email', EmailSchema);

/** Every event on a v2 email, newest last. */
export interface IEmailEvent extends Document<string> {
  _id: string;
  app_id: string;
  email_id: string;
  type: EmailEventType;
  data: Record<string, unknown>;
  created_at: Date;
}

const EmailEventSchema = new Schema<IEmailEvent>(
  {
    _id: { type: String, default: uuidv4 },
    app_id: { type: String, required: true },
    email_id: { type: String, required: true, index: true },
    type: { type: String, enum: EVENTS, required: true },
    data: { type: Schema.Types.Mixed, default: {} },
  },
  { _id: false, timestamps: { createdAt: 'created_at', updatedAt: false }, minimize: false },
);
EmailEventSchema.index({ app_id: 1, created_at: -1 });

export const EmailEvent = model<IEmailEvent>('EmailEvent', EmailEventSchema);
