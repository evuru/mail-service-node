import { Schema, model, Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

export interface IIconPreset {
  shape: 'circle' | 'rounded' | 'square' | 'hexagon';
  glyph: string;            // "initials" or one of the built-in glyph names
  text: string;             // up to 2 characters, used when glyph is "initials"
  background: string;       // #rrggbb
  background_to: string | null;  // second colour for a diagonal gradient
  foreground: string;       // #rrggbb
}

/** An app's icon: a default design, or an uploaded logo of at most 50 KB. Kept apart from EmailApp so v1 responses stay the same. */
export interface IAppIcon extends Document<string> {
  _id: string;
  app_id: string;
  kind: 'preset' | 'upload';
  preset: IIconPreset | null;
  content_type: string | null;   // image/svg+xml, image/png, image/webp, image/jpeg
  data: Buffer | null;
  bytes: number;
  etag: string;
  updated_at: Date;
}

const PresetSchema = new Schema<IIconPreset>(
  {
    shape: { type: String, required: true },
    glyph: { type: String, required: true },
    text: { type: String, default: '' },
    background: { type: String, required: true },
    background_to: { type: String, default: null },
    foreground: { type: String, required: true },
  },
  { _id: false },
);

const AppIconSchema = new Schema<IAppIcon>(
  {
    _id: { type: String, default: uuidv4 },
    app_id: { type: String, required: true, unique: true },
    kind: { type: String, enum: ['preset', 'upload'], required: true },
    preset: { type: PresetSchema, default: null },
    content_type: { type: String, default: null },
    data: { type: Buffer, default: null },
    bytes: { type: Number, default: 0 },
    etag: { type: String, required: true },
  },
  { _id: false, timestamps: { createdAt: false, updatedAt: 'updated_at' } },
);

export const AppIcon = model<IAppIcon>('AppIcon', AppIconSchema);
