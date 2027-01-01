import { Schema, model, Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

// Extensions can add their own job types (see src/extensions.ts).
export type JobType = 'email.send' | 'webhook.deliver' | 'broadcast.send' | 'message.send' | (string & {});
export type JobStatus = 'pending' | 'running' | 'done' | 'failed' | 'canceled';

/** A unit of background work. MongoDB is the queue, so no extra service is needed. */
export interface IJob extends Document<string> {
  _id: string;
  type: JobType;
  ref_id: string;
  app_id: string | null;
  status: JobStatus;
  run_at: Date;
  attempts: number;
  max_attempts: number;
  locked_until: Date | null;
  last_error: string | null;
  created_at: Date;
  updated_at: Date;
}

const JobSchema = new Schema<IJob>(
  {
    _id: { type: String, default: uuidv4 },
    type: { type: String, required: true },
    ref_id: { type: String, required: true },
    app_id: { type: String, default: null },
    status: { type: String, enum: ['pending', 'running', 'done', 'failed', 'canceled'], default: 'pending' },
    run_at: { type: Date, default: Date.now },
    attempts: { type: Number, default: 0 },
    max_attempts: { type: Number, default: 5 },
    locked_until: { type: Date, default: null },
    last_error: { type: String, default: null },
  },
  { _id: false, timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } },
);

JobSchema.index({ status: 1, run_at: 1 });
JobSchema.index({ type: 1, ref_id: 1 });
// Finished jobs are kept 7 days for debugging, then removed.
JobSchema.index({ updated_at: 1 }, { expireAfterSeconds: 7 * 24 * 3600, partialFilterExpression: { status: { $in: ['done', 'canceled'] } } });

export const Job = model<IJob>('Job', JobSchema);
