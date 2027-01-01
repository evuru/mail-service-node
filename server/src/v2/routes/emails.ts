import { Router, Request } from 'express';
import { Email, EmailEvent, IEmail } from '../../models/Email';
import { wrap, iso } from '../http';
import { idempotency } from '../idempotency';
import { listPage } from '../list';
import { notFound, validation, V2Error } from '../errors';
import { createEmail, cancelEmail, rescheduleEmail, parseScheduledAt, CreateEmailInput, prepareEmail, persistEmail, PreparedEmail } from '../emails/pipeline';
import { requireFullAccess } from '../auth';

export function serializeEmail(e: IEmail) {
  return {
    object: 'email', id: e._id, from: e.from, to: e.to, cc: e.cc, bcc: e.bcc, reply_to: e.reply_to,
    subject: e.subject, html: e.html, text: e.text, tags: e.tags, headers: e.headers,
    attachments: e.attachments.map((a) => ({ filename: a.filename, content_type: a.content_type, size: a.size, content_id: a.content_id })),
    alias: e.alias_name, template: e.template, last_event: e.last_event,
    scheduled_at: iso(e.scheduled_at), sent_at: iso(e.sent_at), created_at: iso(e.created_at),
    message_id: e.message_id, broadcast_id: e.broadcast_id,
  };
}

const ctx = (req: Request) => ({ app: req.emailApp!, key: req.v2Key! });

async function own(req: Request): Promise<IEmail> {
  const e = await Email.findOne({ _id: req.params.id, app_id: req.emailApp!._id });
  if (!e) throw notFound('Email');
  return e;
}

export function emailsRouter(sendLimiter: import('express').RequestHandler): Router {
  const r = Router();

  r.post('/', sendLimiter, idempotency, wrap(async (req, res) => {
    const email = await createEmail(req.body as CreateEmailInput, ctx(req));
    res.json({ id: email._id });
  }));

  // Up to 100 emails. Strict by default: one bad email fails the whole batch.
  // x-batch-validation: permissive sends the good ones and lists the errors.
  r.post('/batch', sendLimiter, idempotency, wrap(async (req, res) => {
    const items = req.body;
    if (!Array.isArray(items) || items.length === 0) throw validation('The body must be a list of 1 to 100 emails');
    if (items.length > 100) throw validation('A batch can hold at most 100 emails');
    const permissive = String(req.headers['x-batch-validation'] ?? 'strict').toLowerCase() === 'permissive';
    if (!permissive) {
      for (const [i, item] of items.entries()) {
        if (item && typeof item === 'object' && (item.attachments?.length || item.scheduled_at)) {
          throw validation(`emails[${i}]: attachments and scheduled_at are not supported in batch sends`);
        }
      }
    }
    const opts = { ...ctx(req), allowSchedule: false, allowAttachments: false };
    const data: { id: string }[] = [];
    const errors: { index: number; message: string }[] = [];
    if (!permissive) {
      // Check every email first, so a bad one means nothing is sent.
      const prepared: PreparedEmail[] = [];
      for (const [i, item] of items.entries()) {
        try { prepared.push(await prepareEmail(item, opts)); } catch (e) {
          if (e instanceof V2Error) throw new V2Error(e.statusCode, e.errName, `emails[${i}]: ${e.message}`);
          throw e;
        }
      }
      for (const p of prepared) data.push({ id: (await persistEmail(p))._id });
    } else {
      for (const [i, item] of items.entries()) {
        try {
          if (item && typeof item === 'object' && (item.attachments?.length || item.scheduled_at)) throw validation('attachments and scheduled_at are not supported in batch sends');
          data.push({ id: (await createEmail(item, opts))._id });
        } catch (e) {
          if (!(e instanceof V2Error)) throw e;
          errors.push({ index: i, message: e.message });
        }
      }
    }
    res.json(permissive ? { data, errors } : { data });
  }));

  r.get('/', requireFullAccess, wrap(async (req, res) => {
    res.json(await listPage(Email, req, { app_id: req.emailApp!._id }, serializeEmail));
  }));

  r.get('/:id', requireFullAccess, wrap(async (req, res) => {
    res.json(serializeEmail(await own(req)));
  }));

  r.get('/:id/events', requireFullAccess, wrap(async (req, res) => {
    const e = await own(req);
    const events = await EmailEvent.find({ email_id: e._id }).sort({ created_at: 1 }).lean();
    res.json({ object: 'list', has_more: false, data: events.map((ev) => ({ object: 'email_event', id: ev._id, type: ev.type, data: ev.data, created_at: iso(ev.created_at) })) });
  }));

  r.patch('/:id', requireFullAccess, wrap(async (req, res) => {
    const e = await own(req);
    const at = parseScheduledAt(req.body?.scheduled_at);
    if (!at) throw validation('scheduled_at is required');
    await rescheduleEmail(e, at);
    res.json({ object: 'email', id: e._id });
  }));

  r.post('/:id/cancel', requireFullAccess, wrap(async (req, res) => {
    const e = await own(req);
    await cancelEmail(e);
    res.json({ object: 'email', id: e._id });
  }));

  return r;
}
