import { Schema, model, Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

/** Idempotency-Key bookkeeping for v2 POSTs, kept 24 hours. */
export interface IIdempotencyRecord extends Document<string> {
  _id: string;
  app_id: string;
  key: string;
  route: string;
  request_hash: string;
  state: 'in_progress' | 'done';
  status_code: number | null;
  response: unknown;
  created_at: Date;
}

const IdempotencyRecordSchema = new Schema<IIdempotencyRecord>(
  {
    _id: { type: String, default: uuidv4 },
    app_id: { type: String, required: true },
    key: { type: String, required: true },
    route: { type: String, required: true },
    request_hash: { type: String, required: true },
    state: { type: String, enum: ['in_progress', 'done'], default: 'in_progress' },
    status_code: { type: Number, default: null },
    response: { type: Schema.Types.Mixed, default: null },
  },
  { _id: false, timestamps: { createdAt: 'created_at', updatedAt: false } },
);

IdempotencyRecordSchema.index({ app_id: 1, route: 1, key: 1 }, { unique: true });
IdempotencyRecordSchema.index({ created_at: 1 }, { expireAfterSeconds: 24 * 3600 });

export const IdempotencyRecord = model<IIdempotencyRecord>('IdempotencyRecord', IdempotencyRecordSchema);
