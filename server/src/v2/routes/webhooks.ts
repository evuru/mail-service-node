import { Router, Request } from 'express';
import { Webhook, WebhookDelivery, IWebhook, IWebhookDelivery } from '../../models/Webhook';
import { seal, open } from '../../lib/secretBox';
import { checkUrlShape, assertPublicHost } from '../../lib/netGuard';
import { wrap, str, iso } from '../http';
import { listPage } from '../list';
import { notFound, validation } from '../errors';
import { WEBHOOK_EVENTS, replayDelivery } from '../webhooks/events';
import { newWebhookSecret } from '../webhooks/signing';

const serialize = (w: IWebhook) => ({
  object: 'webhook', id: w._id, endpoint: w.endpoint, events: w.events, status: w.status,
  description: w.description, created_at: iso(w.created_at),
});

const serializeDelivery = (d: IWebhookDelivery) => ({
  object: 'webhook_event', id: d._id, event_id: d.event_id, type: d.type, status: d.status,
  attempts: d.attempts, response_status: d.response_status, response_body: d.response_body,
  last_attempt_at: iso(d.last_attempt_at), created_at: iso(d.created_at), payload: d.payload,
});

function parseEvents(v: unknown): string[] {
  if (!Array.isArray(v) || v.length === 0) throw validation(`events must be a list of event types: ${WEBHOOK_EVENTS.join(', ')}`);
  const bad = v.filter((e) => !(WEBHOOK_EVENTS as readonly string[]).includes(e));
  if (bad.length) throw validation(`Unknown event types: ${bad.join(', ')}`);
  return [...new Set(v as string[])];
}

async function parseEndpoint(v: unknown): Promise<string> {
  const problem = checkUrlShape(v);
  if (problem) throw validation(problem);
  try { await assertPublicHost(v as string); } catch (e) { throw validation((e as Error).message); }
  return v as string;
}

/** Signed webhooks with an event log and replay. */
export function webhooksRouter(): Router {
  const r = Router();
  const own = async (req: Request) => {
    const w = await Webhook.findOne({ _id: req.params.id, app_id: req.emailApp!._id });
    if (!w) throw notFound('Webhook');
    return w;
  };

  r.get('/', wrap(async (req, res) => {
    res.json(await listPage(Webhook, req, { app_id: req.emailApp!._id }, serialize));
  }));

  r.post('/', wrap(async (req, res) => {
    const endpoint = await parseEndpoint(req.body?.endpoint);
    const events = parseEvents(req.body?.events);
    const secret = newWebhookSecret();
    const w = await Webhook.create({
      app_id: req.emailApp!._id, endpoint, events, secret: seal(secret),
      description: str(req.body?.description, 'description', { max: 200 }) ?? '',
    });
    res.status(201).json({ ...serialize(w), signing_secret: secret });
  }));

  r.get('/:id', wrap(async (req, res) => res.json(serialize(await own(req)))));

  r.patch('/:id', wrap(async (req, res) => {
    const w = await own(req);
    const b = req.body ?? {};
    if (b.endpoint !== undefined) w.endpoint = await parseEndpoint(b.endpoint);
    if (b.events !== undefined) w.events = parseEvents(b.events);
    if (b.status !== undefined) {
      if (!['enabled', 'disabled'].includes(b.status)) throw validation('status must be enabled or disabled');
      w.status = b.status;
    }
    if (b.description !== undefined) w.description = str(b.description, 'description', { max: 200 }) ?? '';
    await w.save();
    res.json(serialize(w));
  }));

  r.delete('/:id', wrap(async (req, res) => {
    const w = await own(req);
    await w.deleteOne();
    await WebhookDelivery.deleteMany({ webhook_id: w._id });
    res.json({ object: 'webhook', id: w._id, deleted: true });
  }));

  r.get('/:id/events', wrap(async (req, res) => {
    const w = await own(req);
    res.json(await listPage(WebhookDelivery, req, { webhook_id: w._id }, serializeDelivery));
  }));

  r.post('/:id/events/:eid/replay', wrap(async (req, res) => {
    const w = await own(req);
    const old = await WebhookDelivery.findOne({ _id: req.params.eid, webhook_id: w._id });
    if (!old) throw notFound('Webhook event');
    const d = await replayDelivery(old._id, w.app_id);
    res.status(202).json(serializeDelivery(d!));
  }));

  r.post('/:id/signing-secret/rotate', wrap(async (req, res) => {
    const w = await own(req);
    const secret = newWebhookSecret();
    w.secret = seal(secret);
    await w.save();
    res.json({ ...serialize(w), signing_secret: secret });
  }));

  // Shows the current secret again, for setting up a receiver.
  r.get('/:id/signing-secret', wrap(async (req, res) => {
    const w = await own(req);
    res.json({ object: 'webhook_secret', id: w._id, signing_secret: open(w.secret) });
  }));

  return r;
}
