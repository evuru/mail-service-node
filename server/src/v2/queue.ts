import { Job, IJob, JobType } from '../models/Job';

/**
 * Background work on MongoDB: emails, scheduled sends, webhook deliveries and
 * broadcasts. Several server instances can run workers at once; each job is
 * claimed by one of them with an atomic update and a lock that expires, so a
 * crashed worker's jobs are picked up again.
 */
export type JobHandler = (job: IJob) => Promise<JobResult | void>;
export interface JobResult { retryAt?: Date; error?: string }

const LOCK_MS = 2 * 60 * 1000;
const handlers = new Map<JobType, JobHandler>();

export function registerJobHandler(type: JobType, handler: JobHandler): void {
  handlers.set(type, handler);
}

export async function enqueue(type: JobType, refId: string, opts: { appId?: string | null; runAt?: Date; maxAttempts?: number } = {}): Promise<IJob> {
  return Job.create({ type, ref_id: refId, app_id: opts.appId ?? null, run_at: opts.runAt ?? new Date(), max_attempts: opts.maxAttempts ?? 5 });
}

export async function cancelJobs(type: JobType, refId: string): Promise<number> {
  const r = await Job.updateMany({ type, ref_id: refId, status: 'pending' }, { $set: { status: 'canceled' } });
  return r.modifiedCount;
}

export async function rescheduleJobs(type: JobType, refId: string, runAt: Date): Promise<number> {
  const r = await Job.updateMany({ type, ref_id: refId, status: 'pending' }, { $set: { run_at: runAt } });
  return r.modifiedCount;
}

async function claim(now: Date): Promise<IJob | null> {
  return Job.findOneAndUpdate(
    {
      $or: [
        { status: 'pending', run_at: { $lte: now } },
        { status: 'running', locked_until: { $lt: now } },
      ],
    },
    { $set: { status: 'running', locked_until: new Date(now.getTime() + LOCK_MS) }, $inc: { attempts: 1 } },
    { sort: { run_at: 1 }, new: true },
  );
}

/** Runs every job that is due now, one at a time. Returns how many ran. */
export async function processDueJobs(limit = 100, now = () => new Date()): Promise<number> {
  let ran = 0;
  for (; ran < limit; ran++) {
    const job = await claim(now());
    if (!job) break;
    const handler = handlers.get(job.type);
    try {
      if (!handler) throw new Error(`No handler for job type ${job.type}`);
      const result = await handler(job);
      if (result?.retryAt && job.attempts < job.max_attempts) {
        await Job.updateOne({ _id: job._id }, { $set: { status: 'pending', run_at: result.retryAt, locked_until: null, last_error: result.error ?? null } });
      } else if (result?.retryAt || result?.error) {
        await Job.updateOne({ _id: job._id }, { $set: { status: 'failed', locked_until: null, last_error: result.error ?? 'Gave up after retries' } });
      } else {
        await Job.updateOne({ _id: job._id }, { $set: { status: 'done', locked_until: null } });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[queue] ${job.type} ${job.ref_id} failed:`, message);
      const retry = job.attempts < job.max_attempts;
      await Job.updateOne({ _id: job._id }, {
        $set: { status: retry ? 'pending' : 'failed', run_at: new Date(Date.now() + backoffMs(job.attempts)), locked_until: null, last_error: message.slice(0, 500) },
      });
    }
  }
  return ran;
}

export const backoffMs = (attempt: number) => Math.min(30_000 * 2 ** (attempt - 1), 6 * 3600_000);

let timer: NodeJS.Timeout | null = null;
let running = false;

/** Starts polling for due jobs. Called by index.ts, not by tests. */
export function startWorker(intervalMs = Number(process.env.KORSEND_QUEUE_POLL_MS) || 1000): void {
  if (timer) return;
  timer = setInterval(() => {
    if (running) return;
    running = true;
    processDueJobs().catch((e) => console.error('[queue]', e)).finally(() => { running = false; });
  }, intervalMs);
  timer.unref();
  console.log(`[queue] worker polling every ${intervalMs} ms`);
}

export function stopWorker(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
