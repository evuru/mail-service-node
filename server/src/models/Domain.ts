import { Schema, model, Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

export type DomainStatus = 'not_started' | 'pending' | 'verified' | 'partially_verified' | 'failed';

export interface IDomainRecord {
  record: 'DKIM' | 'SPF' | 'DMARC';
  name: string;
  type: 'TXT';
  value: string;
  required: boolean;
  status: 'not_started' | 'pending' | 'verified' | 'failed';
}

/** A sending domain. Kor Send signs its mail with DKIM once the key is published. */
export interface IDomain extends Document<string> {
  _id: string;
  app_id: string;
  name: string;
  status: DomainStatus;
  dkim_selector: string;
  dkim_public_key: string;      // base64 SPKI, as published in p=
  dkim_private_key: string;     // sealed (lib/secretBox)
  spf_include: string | null;
  records: IDomainRecord[];
  open_tracking: boolean;
  click_tracking: boolean;
  last_checked_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

const RecordSchema = new Schema<IDomainRecord>(
  {
    record: { type: String, required: true },
    name: { type: String, required: true },
    type: { type: String, default: 'TXT' },
    value: { type: String, required: true },
    required: { type: Boolean, default: true },
    status: { type: String, default: 'not_started' },
  },
  { _id: false },
);

const DomainSchema = new Schema<IDomain>(
  {
    _id: { type: String, default: uuidv4 },
    app_id: { type: String, required: true, ref: 'EmailApp' },
    name: { type: String, required: true, lowercase: true, trim: true },
    status: { type: String, enum: ['not_started', 'pending', 'verified', 'partially_verified', 'failed'], default: 'not_started' },
    dkim_selector: { type: String, required: true },
    dkim_public_key: { type: String, required: true },
    dkim_private_key: { type: String, required: true },
    spf_include: { type: String, default: null },
    records: { type: [RecordSchema], default: [] },
    open_tracking: { type: Boolean, default: false },
    click_tracking: { type: Boolean, default: false },
    last_checked_at: { type: Date, default: null },
  },
  { _id: false, timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } },
);

DomainSchema.index({ app_id: 1, name: 1 }, { unique: true });

export const Domain = model<IDomain>('Domain', DomainSchema);
