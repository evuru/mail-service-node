import http from 'http';
import type { AddressInfo } from 'net';
import { processDueJobs } from '../../src/v2/queue';
import { Job } from '../../src/models/Job';

/** Runs queued jobs until none are due (jobs can queue more jobs, e.g. webhooks). */
export async function drain(rounds = 10): Promise<void> {
  for (let i = 0; i < rounds; i++) if ((await processDueJobs()) === 0) return;
}

/** Makes every pending job due now (to test retries without waiting). */
export async function makeJobsDue(): Promise<void> {
  await Job.updateMany({ status: 'pending' }, { $set: { run_at: new Date(Date.now() - 1000) } });
}

export interface Received { headers: http.IncomingHttpHeaders; body: string; url: string }

/** A local HTTP server that records requests and answers with `status()`. */
export async function startReceiver(status: () => number = () => 200, reply: (r: Received) => unknown = () => ({ ok: true })) {
  const got: Received[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const r = { headers: req.headers, body: Buffer.concat(chunks).toString('utf8'), url: req.url ?? '' };
      got.push(r);
      res.writeHead(status(), { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(reply(r)));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  return { url: `http://127.0.0.1:${port}`, got, close: () => new Promise<void>((r) => server.close(() => r())) };
}

/** Fake DNS for TXT lookups. */
export function fakeDns(records: Record<string, string[]>) {
  return async (host: string) => {
    if (!(host in records)) { const e = new Error('nf') as Error & { code: string }; e.code = 'ENOTFOUND'; throw e; }
    return records[host].map((r) => [r.slice(0, 200), r.slice(200)].filter(Boolean));
  };
}
