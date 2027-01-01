import { Router, Request } from 'express';
import { Broadcast, IBroadcast } from '../../models/Broadcast';
import { Segment, Topic } from '../../models/Contact';
import { Email } from '../../models/Email';
import { wrap, str, iso, addressList, parseAddress } from '../http';
import { listPage } from '../list';
import { notFound, validation, V2Error } from '../errors';
import { parseScheduledAt } from '../emails/pipeline';
import { startBroadcast, cancelBroadcast } from '../contacts/broadcasts';

const serialize = (b: IBroadcast) => ({
  object: 'broadcast', id: b._id, name: b.name, segment_id: b.segment_id, topic_id: b.topic_id,
  from: b.from, reply_to: b.reply_to, subject: b.subject, html: b.html, text: b.text,
  status: b.status, scheduled_at: iso(b.scheduled_at), sent_at: iso(b.sent_at), stats: b.stats, created_at: iso(b.created_at),
});

async function apply(req: Request, b: Partial<IBroadcast>, body: Record<string, unknown>, creating: boolean) {
  const appId = req.emailApp!._id;
  if (creating || body.segment_id !== undefined) {
    const id = str(body.segment_id, 'segment_id', { required: true })!;
    if (!await Segment.exists({ _id: id, app_id: appId })) throw validation('segment_id must be a segment of this app');
    b.segment_id = id;
  }
  if (body.topic_id !== undefined) {
    const id = str(body.topic_id, 'topic_id');
    if (id && !await Topic.exists({ _id: id, app_id: appId })) throw validation('topic_id must be a topic of this app');
    b.topic_id = id ?? null;
  }
  if (creating || body.from !== undefined) {
    const from = str(body.from, 'from', { required: true, max: 320 })!;
    if (!parseAddress(from)) throw validation('from must be an email address, or "Name <address>"');
    b.from = from;
  }
  if (body.reply_to !== undefined) b.reply_to = addressList(body.reply_to, 'reply_to', { max: 10 });
  if (creating || body.subject !== undefined) b.subject = str(body.subject, 'subject', { required: true, max: 998 });
  if (body.html !== undefined) b.html = str(body.html, 'html') ?? null;
  if (body.text !== undefined) b.text = str(body.text, 'text') ?? null;
  if (body.name !== undefined) b.name = str(body.name, 'name', { max: 200 }) ?? '';
  if (creating && !b.html && !b.text) throw validation('Send html or text');
  for (const [field, tpl] of [['subject', b.subject], ['html', b.html], ['text', b.text]] as const) {
    if (!tpl) continue;
    try { (await import('handlebars')).default.precompile(tpl); } catch (e) { throw validation(`${field} has a template error: ${(e as Error).message.split('\n')[0]}`); }
  }
}

/** Broadcasts: one email to every subscribed contact in a segment. */
export function broadcastsRouter(): Router {
  const r = Router();
  const own = async (req: Request) => {
    const b = await Broadcast.findOne({ _id: req.params.id, app_id: req.emailApp!._id });
    if (!b) throw notFound('Broadcast');
    return b;
  };

  r.get('/', wrap(async (req, res) => res.json(await listPage(Broadcast, req, { app_id: req.emailApp!._id }, serialize))));

  r.post('/', wrap(async (req, res) => {
    const fields: Partial<IBroadcast> = { app_id: req.emailApp!._id };
    await apply(req, fields, req.body ?? {}, true);
    // Check scheduled_at before saving, so a bad date doesn't leave a draft behind.
    const at = req.body?.send === true ? parseScheduledAt(req.body?.scheduled_at) : null;
    const b = await Broadcast.create(fields);
    if (req.body?.send === true) await startBroadcast(b, at);
    res.status(201).json(serialize(b));
  }));

  r.get('/:id', wrap(async (req, res) => res.json(serialize(await own(req)))));

  r.patch('/:id', wrap(async (req, res) => {
    const b = await own(req);
    if (b.status !== 'draft') throw new V2Error(409, 'invalid_state', 'Only draft broadcasts can be edited.');
    await apply(req, b, req.body ?? {}, false);
    if (!b.html && !b.text) throw validation('Send html or text');
    await b.save();
    res.json(serialize(b));
  }));

  r.delete('/:id', wrap(async (req, res) => {
    const b = await own(req);
    if (!['draft', 'scheduled'].includes(b.status)) throw new V2Error(409, 'invalid_state', 'Only draft or scheduled broadcasts can be deleted. Cancel a sending broadcast instead.');
    if (b.status === 'scheduled') await cancelBroadcast(b);
    await b.deleteOne();
    res.json({ object: 'broadcast', id: b._id, deleted: true });
  }));

  r.post('/:id/send', wrap(async (req, res) => {
    const b = await own(req);
    await startBroadcast(b, parseScheduledAt(req.body?.scheduled_at));
    res.json(serialize(b));
  }));

  r.post('/:id/cancel', wrap(async (req, res) => {
    const b = await own(req);
    await cancelBroadcast(b);
    res.json(serialize(b));
  }));

  r.get('/:id/recipients', wrap(async (req, res) => {
    const b = await own(req);
    res.json(await listPage(Email, req, { app_id: b.app_id, broadcast_id: b._id }, (e) => ({
      object: 'broadcast_recipient', email_id: e._id, contact_id: e.contact_id, to: e.to[0], last_event: e.last_event, created_at: iso(e.created_at),
    })));
  }));

  return r;
}
