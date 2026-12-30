import { Schema, model, Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

/** A converted SVG Tiny PS logo (and optional VMC/CMC certificate) hosted for one sending domain. */
export interface IBimiLogo extends Document<string> {
  _id: string;
  app_id: string;
  domain: string;           // lower-case
  svg: string;              // SVG Tiny PS
  certificate_pem: string | null;
  created_at: Date;
  updated_at: Date;
}

const BimiLogoSchema = new Schema<IBimiLogo>(
  {
    _id:             { type: String, default: uuidv4 },
    app_id:          { type: String, required: true, ref: 'EmailApp' },
    domain:          { type: String, required: true, lowercase: true, trim: true },
    svg:             { type: String, required: true },
    certificate_pem: { type: String, default: null },
  },
  { _id: false, timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);

// One logo per app and domain. The domain's own BIMI record decides which hosted logo counts,
// so one app can't block another from setting up the same domain.
BimiLogoSchema.index({ app_id: 1, domain: 1 }, { unique: true });

export const BimiLogo = model<IBimiLogo>('BimiLogo', BimiLogoSchema);
