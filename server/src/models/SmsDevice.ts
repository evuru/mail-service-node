import { Schema, model, Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

/**
 * A phone that sends SMS for an app (device gateway). The phone runs a gateway
 * app, authenticates with its own token, pulls queued messages and reports
 * what happened to each. Part of the planned v2 messages API; no v1 route uses it.
 */
export interface ISmsDevice extends Document<string> {
  _id: string;
  app_id: string;
  name: string;
  phone_number: string;      // E.164, the number recipients see
  token_hash: string;        // sha256 of the device token; the token itself is shown once
  enabled: boolean;
  last_seen_at: Date | null;
  last_used_at: Date | null; // for spreading load across devices
  created_at: Date;
  updated_at: Date;
}

const SmsDeviceSchema = new Schema<ISmsDevice>(
  {
    _id:          { type: String, default: uuidv4 },
    app_id:       { type: String, required: true, ref: 'EmailApp', index: true },
    name:         { type: String, required: true, trim: true },
    phone_number: { type: String, required: true, trim: true },
    token_hash:   { type: String, required: true, unique: true },
    enabled:      { type: Boolean, default: true },
    last_seen_at: { type: Date, default: null },
    last_used_at: { type: Date, default: null },
  },
  { _id: false, timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);

export const SmsDevice = model<ISmsDevice>('SmsDevice', SmsDeviceSchema);
