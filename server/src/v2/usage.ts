import { Request, Response, NextFunction, Router } from 'express';
import { ApiUsage } from '../models/AccountSettings';
import { wrap } from './http';
import { validation } from './errors';

/** "POST /send", "GET /templates/:id" — the route shape without ids, so counts group well. */
function routeKey(req: Request): string {
  const path = req.originalUrl.split('?')[0].replace(/^\/v[12]/, '') || '/';
  const shaped = path.split('/').map((seg) =>
    /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(seg) || /^\d+$/.test(seg) || seg.includes('@') ? ':id' : seg,
  ).join('/');
  return `${req.method} ${shaped}`.slice(0, 120);
}

/**
 * Counts API calls per app, day, version and route after each response, so the
 * dashboard can show who still depends on v1 before anyone plans a change.
 * It only reads the request after the response is sent and never changes it.
 */
export function usageTracker(req: Request, res: Response, next: NextFunction): void {
  const version = req.originalUrl.startsWith('/v1/') ? 'v1' : req.originalUrl.startsWith('/v2/') ? 'v2' : null;
  if (!version) return next();
  res.on('finish', () => {
    const appId = req.emailApp?._id;
    if (!appId) return;
    const day = new Date().toISOString().slice(0, 10);
    ApiUsage.updateOne(
      { app_id: appId, day, version, route: routeKey(req) },
      { $inc: { count: 1, error_count: res.statusCode >= 400 ? 1 : 0 } },
      { upsert: true },
    ).catch(() => undefined);
  });
  next();
}

/** GET /v2/usage?from=YYYY-MM-DD&to=YYYY-MM-DD — calls by version and route. */
export function usageRouter(): Router {
  const r = Router();
  r.get('/', wrap(async (req, res) => {
    const to = typeof req.query.to === 'string' ? req.query.to : new Date().toISOString().slice(0, 10);
    const from = typeof req.query.from === 'string' ? req.query.from : new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw validation('from and to must be dates like 2027-01-31');
    const rows = await ApiUsage.find({ app_id: req.emailApp!._id, day: { $gte: from, $lte: to } }).lean();
    const versions: Record<string, { calls: number; errors: number; routes: Record<string, number>; last_day: string | null }> = {
      v1: { calls: 0, errors: 0, routes: {}, last_day: null }, v2: { calls: 0, errors: 0, routes: {}, last_day: null },
    };
    const daily: Record<string, { v1: number; v2: number }> = {};
    for (const r0 of rows) {
      const v = versions[r0.version];
      v.calls += r0.count; v.errors += r0.error_count; v.routes[r0.route] = (v.routes[r0.route] ?? 0) + r0.count;
      if (!v.last_day || r0.day > v.last_day) v.last_day = r0.day;
      (daily[r0.day] ??= { v1: 0, v2: 0 })[r0.version] += r0.count;
    }
    res.json({
      object: 'usage', from, to, versions,
      daily: Object.entries(daily).sort(([a], [b]) => a.localeCompare(b)).map(([day, c]) => ({ day, ...c })),
    });
  }));
  return r;
}
