import { Schema, model, Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

export interface IWebhook extends Document<string> {
  _id: string;
  app_id: string;
  endpoint: string;
  events: string[];
  secret: string;               // sealed whsec_…
  status: 'enabled' | 'disabled';
  description: string;
  created_at: Date;
  updated_at: Date;
}

const WebhookSchema = new Schema<IWebhook>(
  {
    _id: { type: String, default: uuidv4 },
    app_id: { type: String, required: true, ref: 'EmailApp', index: true },
    endpoint: { type: String, required: true },
    events: { type: [String], required: true },
    secret: { type: String, required: true },
    status: { type: String, enum: ['enabled', 'disabled'], default: 'enabled' },
    description: { type: String, default: '' },
  },
  { _id: false, timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } },
);

export const Webhook = model<IWebhook>('Webhook', WebhookSchema);

/** One event sent (or to be sent) to one webhook: the event log behind replay. */
export interface IWebhookDelivery extends Document<string> {
  _id: string;
  app_id: string;
  webhook_id: string;
  event_id: string;             // same for every webhook that gets this event
  type: string;
  payload: Record<string, unknown>;
  status: 'pending' | 'succeeded' | 'failed';
  attempts: number;
  response_status: number | null;
  response_body: string | null;
  last_attempt_at: Date | null;
  created_at: Date;
}

const WebhookDeliverySchema = new Schema<IWebhookDelivery>(
  {
    _id: { type: String, default: uuidv4 },
    app_id: { type: String, required: true },
    webhook_id: { type: String, required: true },
    event_id: { type: String, required: true },
    type: { type: String, required: true },
    payload: { type: Schema.Types.Mixed, required: true },
    status: { type: String, enum: ['pending', 'succeeded', 'failed'], default: 'pending' },
    attempts: { type: Number, default: 0 },
    response_status: { type: Number, default: null },
    response_body: { type: String, default: null },
    last_attempt_at: { type: Date, default: null },
  },
  { _id: false, timestamps: { createdAt: 'created_at', updatedAt: false }, minimize: false },
);
WebhookDeliverySchema.index({ webhook_id: 1, created_at: -1, _id: -1 });
// Event log kept 30 days.
WebhookDeliverySchema.index({ created_at: 1 }, { expireAfterSeconds: 30 * 24 * 3600 });

export const WebhookDelivery = model<IWebhookDelivery>('WebhookDelivery', WebhookDeliverySchema);
