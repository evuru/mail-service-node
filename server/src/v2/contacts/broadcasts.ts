import Handlebars from 'handlebars';
import { Broadcast, IBroadcast } from '../../models/Broadcast';
import { Contact, ContactProperty, IContact, Topic } from '../../models/Contact';
import { EmailApp } from '../../models/EmailApp';
import { publicBaseNoReq } from '../http';
import { enqueue, registerJobHandler, cancelJobs } from '../queue';
import { prepareEmail, persistEmail } from '../emails/pipeline';
import { V2Error } from '../errors';
import { unsubscribeToken } from './unsubscribe';

const CHUNK = 500;

/** Which contacts of the segment get the broadcast, given the topic's default. */
export function contactFilter(b: IBroadcast, topicDefault: 'opt_in' | 'opt_out' | null) {
  const filter: Record<string, unknown> = { app_id: b.app_id, segment_ids: b.segment_id, unsubscribed: { $ne: true } };
  if (b.topic_id) {
    filter.topics = topicDefault === 'opt_out'
      ? { $elemMatch: { topic_id: b.topic_id, subscription: 'opt_in' } }
      : { $not: { $elemMatch: { topic_id: b.topic_id, subscription: 'opt_out' } } };
  }
  return filter;
}

function variables(c: IContact, fallbacks: Record<string, string | number | null>, unsubscribeUrl: string) {
  const properties: Record<string, unknown> = { ...fallbacks };
  for (const [k, v] of Object.entries(c.properties ?? {})) properties[k] = v;
  return {
    email: c.email, first_name: c.first_name ?? '', last_name: c.last_name ?? '',
    contact: { email: c.email, first_name: c.first_name ?? '', last_name: c.last_name ?? '', properties },
    properties, unsubscribe_url: unsubscribeUrl,
  };
}

/** Queues sending now or at scheduled_at. */
export async function startBroadcast(b: IBroadcast, at: Date | null): Promise<void> {
  if (!['draft', 'scheduled'].includes(b.status)) throw new V2Error(409, 'invalid_state', `This broadcast is ${b.status} and cannot be sent again.`);
  await cancelJobs('broadcast.send', b._id);
  b.status = at ? 'scheduled' : 'queued';
  b.scheduled_at = at;
  b.cursor = null;
  await b.save();
  await enqueue('broadcast.send', b._id, { appId: b.app_id, runAt: at ?? new Date(), maxAttempts: 3 });
}

export async function cancelBroadcast(b: IBroadcast): Promise<void> {
  if (!['scheduled', 'queued', 'sending'].includes(b.status)) throw new V2Error(409, 'invalid_state', `This broadcast is ${b.status}; only scheduled or sending broadcasts can be canceled.`);
  await cancelJobs('broadcast.send', b._id);
  b.status = 'canceled';
  await b.save();
}

registerJobHandler('broadcast.send', async (job) => {
  const b = await Broadcast.findById(job.ref_id);
  if (!b || !['queued', 'scheduled', 'sending'].includes(b.status)) return;
  const app = await EmailApp.findById(b.app_id);
  if (!app) { b.status = 'failed'; await b.save(); return; }
  const topic = b.topic_id ? await Topic.findById(b.topic_id).lean() : null;
  const fallbacks = Object.fromEntries((await ContactProperty.find({ app_id: b.app_id }).lean()).map((p) => [p.key, p.fallback_value]));
  if (b.status !== 'sending') { b.status = 'sending'; await b.save(); }

  const filter = contactFilter(b, topic?.default_subscription ?? null);
  const contacts = await Contact.find({ ...filter, ...(b.cursor ? { _id: { $gt: b.cursor } } : {}) }).sort({ _id: 1 }).limit(CHUNK);
  const base = publicBaseNoReq();
  const subject = Handlebars.compile(b.subject);
  const html = b.html ? Handlebars.compile(b.html) : null;
  const text = b.text ? Handlebars.compile(b.text) : null;
  const ctx = { app, key: { id: null, permission: 'full_access', domain_id: null }, allowAttachments: false, allowSchedule: false };

  let queued = 0; let skipped = 0;
  for (const c of contacts) {
    const url = `${base}/u/${unsubscribeToken(c._id, b.topic_id)}`;
    const vars = variables(c, fallbacks, url);
    let body = html ? html(vars) : undefined;
    if (body && !b.html!.includes('unsubscribe_url')) {
      body += `<p style="font-size:12px;color:#888;margin-top:24px"><a href="${url}" style="color:#888">Unsubscribe</a></p>`;
    }
    try {
      const prepared = await prepareEmail({
        from: b.from, to: c.email, reply_to: b.reply_to.length ? b.reply_to : undefined,
        subject: subject(vars), html: body, text: text ? `${text(vars)}\n\nUnsubscribe: ${url}` : undefined,
        tags: [{ name: 'broadcast', value: b._id }],
      }, { ...ctx, extra: { broadcast_id: b._id, contact_id: c._id, headers: { 'List-Unsubscribe': `<${url}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } });
      await persistEmail(prepared);
      queued++;
    } catch {
      skipped++;
    }
  }

  const done = contacts.length < CHUNK;
  await Broadcast.updateOne({ _id: b._id, status: 'sending' }, {
    $inc: { 'stats.recipients': contacts.length, 'stats.queued': queued, 'stats.skipped': skipped },
    $set: { cursor: contacts.length ? contacts[contacts.length - 1]._id : b.cursor, ...(done ? { status: 'sent', sent_at: new Date() } : {}) },
  });
  if (!done) await enqueue('broadcast.send', b._id, { appId: b.app_id, maxAttempts: 3 });
});
