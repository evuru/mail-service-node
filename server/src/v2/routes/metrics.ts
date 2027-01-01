import { Router } from 'express';
import { EmailEvent } from '../../models/Email';
import { OutboundMessage } from '../../models/OutboundMessage';
import { wrap } from '../http';
import { validation } from '../errors';

function parseDate(v: unknown, field: string, fallback: Date): Date {
  if (v === undefined) return fallback;
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) throw validation(`${field} must be an ISO 8601 date`);
  return d;
}

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 10000) / 100 : 0);

/** GET /v2/metrics?from&to — counts and rates for emails and messages (default: last 30 days). */
export function metricsRouter(): Router {
  const r = Router();
  r.get('/', wrap(async (req, res) => {
    const to = parseDate(req.query.to, 'to', new Date());
    const from = parseDate(req.query.from, 'from', new Date(to.getTime() - 30 * 86_400_000));
    if (from >= to) throw validation('from must be before to');
    if (to.getTime() - from.getTime() > 366 * 86_400_000) throw validation('The range can be at most one year');
    const appId = req.emailApp!._id;
    const match = { app_id: appId, created_at: { $gte: from, $lt: to } };

    const [byType, daily, msgs] = await Promise.all([
      EmailEvent.aggregate([{ $match: match }, { $group: { _id: '$type', count: { $sum: 1 }, emails: { $addToSet: '$email_id' } } }]),
      EmailEvent.aggregate([
        { $match: { ...match, type: { $in: ['sent', 'delivered', 'opened', 'clicked', 'bounced', 'complained', 'failed'] } } },
        { $group: { _id: { day: { $dateToString: { format: '%Y-%m-%d', date: '$created_at' } }, type: '$type' }, count: { $sum: 1 } } },
        { $sort: { '_id.day': 1 } },
      ]),
      OutboundMessage.aggregate([{ $match: match }, { $group: { _id: { channel: '$channel', status: '$status' }, count: { $sum: 1 } } }]),
    ]);

    const events: Record<string, number> = {};
    const unique: Record<string, number> = {};
    for (const t of byType) { events[t._id] = t.count; unique[t._id] = t.emails.length; }
    const sent = unique.sent ?? 0;

    const days: Record<string, Record<string, number>> = {};
    for (const d of daily) (days[d._id.day] ??= {})[d._id.type] = d.count;

    const channels: Record<string, Record<string, number>> = {};
    for (const m of msgs) (channels[m._id.channel] ??= {})[m._id.status] = m.count;

    res.json({
      object: 'metrics', from: from.toISOString(), to: to.toISOString(),
      emails: {
        events,
        unique_emails: unique,
        rates: {
          delivery_rate: pct(unique.delivered ?? 0, sent),
          open_rate: pct(unique.opened ?? 0, sent),
          click_rate: pct(unique.clicked ?? 0, sent),
          bounce_rate: pct(unique.bounced ?? 0, sent),
          complaint_rate: pct(unique.complained ?? 0, sent),
        },
        daily: Object.entries(days).map(([date, counts]) => ({ date, ...counts })),
      },
      messages: channels,
    });
  }));
  return r;
}
