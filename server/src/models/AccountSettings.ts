import { Schema, model, Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

/**
 * v2 account settings kept apart from User and Plan, so v1 responses that return
 * those documents stay exactly the same.
 */
export interface IUserSettings extends Document<string> {
  _id: string;
  user_id: string;
  active_app_id: string | null;   // the app the dashboard and SDK act on by default
  updated_at: Date;
}
const UserSettingsSchema = new Schema<IUserSettings>(
  {
    _id: { type: String, default: uuidv4 },
    user_id: { type: String, required: true, unique: true },
    active_app_id: { type: String, default: null },
  },
  { _id: false, timestamps: { createdAt: false, updatedAt: 'updated_at' } },
);
export const UserSettings = model<IUserSettings>('UserSettings', UserSettingsSchema);

/** What a plan unlocks in v2 beyond v1's limits. No row means the free set. */
export interface IPlanEntitlement extends Document<string> {
  _id: string;
  plan_id: string;
  marketing: boolean;               // bulk messaging and marketing campaigns (pro)
  max_contacts: number;             // -1 = unlimited
  max_messages_per_month: number;   // -1 = unlimited
  updated_at: Date;
}
const PlanEntitlementSchema = new Schema<IPlanEntitlement>(
  {
    _id: { type: String, default: uuidv4 },
    plan_id: { type: String, required: true, unique: true, ref: 'Plan' },
    marketing: { type: Boolean, default: false },
    max_contacts: { type: Number, default: -1 },
    max_messages_per_month: { type: Number, default: -1 },
  },
  { _id: false, timestamps: { createdAt: false, updatedAt: 'updated_at' } },
);
export const PlanEntitlement = model<IPlanEntitlement>('PlanEntitlement', PlanEntitlementSchema);

/** A personal access token: acts as its user, for the SDK and scripts. */
export interface IAccessToken extends Document<string> {
  _id: string;
  user_id: string;
  name: string;
  token_hash: string;
  token_prefix: string;
  last_used_at: Date | null;
  expires_at: Date | null;
  created_at: Date;
}
const AccessTokenSchema = new Schema<IAccessToken>(
  {
    _id: { type: String, default: uuidv4 },
    user_id: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 50 },
    token_hash: { type: String, required: true, unique: true },
    token_prefix: { type: String, required: true },
    last_used_at: { type: Date, default: null },
    expires_at: { type: Date, default: null },
  },
  { _id: false, timestamps: { createdAt: 'created_at', updatedAt: false } },
);
export const AccessToken = model<IAccessToken>('AccessToken', AccessTokenSchema);

/** API calls per app, day, version and route group (for the migration view). */
export interface IApiUsage extends Document<string> {
  _id: string;
  app_id: string;
  day: string;          // YYYY-MM-DD (UTC)
  version: 'v1' | 'v2';
  route: string;        // e.g. "POST /send", "GET /templates"
  count: number;
  error_count: number;
}
const ApiUsageSchema = new Schema<IApiUsage>(
  {
    _id: { type: String, default: uuidv4 },
    app_id: { type: String, required: true },
    day: { type: String, required: true },
    version: { type: String, enum: ['v1', 'v2'], required: true },
    route: { type: String, required: true },
    count: { type: Number, default: 0 },
    error_count: { type: Number, default: 0 },
  },
  { _id: false, timestamps: false },
);
ApiUsageSchema.index({ app_id: 1, day: 1, version: 1, route: 1 }, { unique: true });
export const ApiUsage = model<IApiUsage>('ApiUsage', ApiUsageSchema);
