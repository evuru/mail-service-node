import { Schema, model, Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

export type ApiKeyPermission = 'full_access' | 'sending_access';

/** A v2 API key (ks_live_…). Only its hash is stored; the token is shown once. */
export interface IApiKey extends Document<string> {
  _id: string;
  app_id: string;
  name: string;
  token_hash: string;
  token_prefix: string;
  permission: ApiKeyPermission;
  domain_id: string | null;     // sending_access keys can be limited to one domain
  last_used_at: Date | null;
  created_at: Date;
}

const ApiKeySchema = new Schema<IApiKey>(
  {
    _id: { type: String, default: uuidv4 },
    app_id: { type: String, required: true, ref: 'EmailApp', index: true },
    name: { type: String, required: true, trim: true, maxlength: 50 },
    token_hash: { type: String, required: true, unique: true },
    token_prefix: { type: String, required: true },
    permission: { type: String, enum: ['full_access', 'sending_access'], default: 'full_access' },
    domain_id: { type: String, ref: 'Domain', default: null },
    last_used_at: { type: Date, default: null },
  },
  { _id: false, timestamps: { createdAt: 'created_at', updatedAt: false } },
);

export const ApiKey = model<IApiKey>('ApiKey', ApiKeySchema);
