import { Router, Request, Response, NextFunction } from 'express';
import { SmsDevice, ISmsDevice } from '../../models/SmsDevice';
import { OutboundMessage, MessageStatus } from '../../models/OutboundMessage';
import { authenticateDevice, claimMessages, heartbeat, registerDevice, reportStatus, ONLINE_WINDOW_MS } from '../../channels/deviceGateway';
import { MessageError, isE164 } from '../../channels/types';
import { wrap, str, iso } from '../http';
import { v2Error, notFound, validation, V2Error } from '../errors';
import { emitEvent, WebhookEventType } from '../webhooks/events';
import { handleInbound, messageWebhookData } from '../messages/service';

declare module 'express-serve-static-core' {
  interface Request { smsDevice?: ISmsDevice }
}

const serialize = (d: ISmsDevice) => ({
  object: 'device', id: d._id, name: d.name, phone_number: d.phone_number, enabled: d.enabled,
  online: !!d.last_seen_at && Date.now() - d.last_seen_at.getTime() < ONLINE_WINDOW_MS,
  last_seen_at: iso(d.last_seen_at), created_at: iso(d.created_at),
});

const asV2 = (e: unknown) => (e instanceof MessageError ? new V2Error(e.code === 'not_found' ? 404 : e.code === 'invalid_state' ? 409 : 422, e.code, e.message) : e);

/**
 * Phones that send SMS for an app (the plain, open-source device gateway).
 * Managed with an API key: GET, POST /v2/devices, DELETE /v2/devices/:id.
 */
export function devicesRouter(): Router {
  const r = Router();
  r.get('/', wrap(async (req, res) => {
    const devices = await SmsDevice.find({ app_id: req.emailApp!._id }).sort({ created_at: -1 });
    res.json({ object: 'list', has_more: false, data: devices.map(serialize) });
  }));
  r.post('/', wrap(async (req, res) => {
    try {
      const { device, token } = await registerDevice(req.emailApp!._id, { name: req.body?.name, phone_number: req.body?.phone_number });
      res.status(201).json({ ...serialize(device), token });
    } catch (e) { throw asV2(e); }
  }));
  r.patch('/:id', wrap(async (req, res) => {
    const d = await SmsDevice.findOne({ _id: req.params.id, app_id: req.emailApp!._id });
    if (!d) throw notFound('Device');
    if (typeof req.body?.enabled !== 'boolean') throw validation('enabled (true or false) is required');
    d.enabled = req.body.enabled;
    await d.save();
    res.json(serialize(d));
  }));
  r.delete('/:id', wrap(async (req, res) => {
    const d = await SmsDevice.findOneAndDelete({ _id: req.params.id, app_id: req.emailApp!._id });
    if (!d) throw notFound('Device');
    // Messages waiting on this phone go back to nobody: fail them so the caller knows.
    const waiting = await OutboundMessage.find({ device_id: d._id, status: { $in: ['queued', 'sending'] } });
    for (const m of waiting) {
      await OutboundMessage.updateOne({ _id: m._id }, { $set: { status: 'failed', error_message: 'The sending phone was removed' } });
      m.status = 'failed'; m.error_message = 'The sending phone was removed';
      await emitEvent(m.app_id, 'message.failed', messageWebhookData(m));
    }
    res.json({ object: 'device', id: d._id, deleted: true });
  }));
  return r;
}

async function requireDevice(req: Request, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.match(/^Device\s+(.+)$/i)?.[1]?.trim();
  const device = await authenticateDevice(token).catch(() => null);
  if (!device) { v2Error(res, 401, 'invalid_device_token', 'Send Authorization: Device <token> with a token from POST /v2/devices.'); return; }
  req.smsDevice = device;
  next();
}

/**
 * The phone's side, authenticated with its own device token:
 *   POST /v2/device/heartbeat
 *   POST /v2/device/messages/claim       { limit? }  up to 50 messages, now "sending"
 *   POST /v2/device/messages/:id/status  { status: sent | delivered | failed, error? }
 *   POST /v2/device/inbound              { from, text }  messages customers send to the phone (filed in the inbox; STOP opts out)
 */
export function devicePhoneRouter(): Router {
  const r = Router();
  r.use(requireDevice);
  r.post('/heartbeat', wrap(async (req, res) => {
    await heartbeat(req.smsDevice!);
    res.json({ object: 'heartbeat', device_id: req.smsDevice!._id, ok: true });
  }));
  r.post('/messages/claim', wrap(async (req, res) => {
    const limit = req.body?.limit ?? 10;
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw validation('limit must be a whole number from 1 to 50');
    const msgs = await claimMessages(req.smsDevice!, limit);
    res.json({ object: 'list', has_more: false, data: msgs.map((m) => ({ id: m._id, to: m.to, text: m.text, attempts: m.attempts })) });
  }));
  r.post('/messages/:id/status', wrap(async (req, res) => {
    const status = str(req.body?.status, 'status', { required: true }) as MessageStatus;
    if (!['sent', 'delivered', 'failed'].includes(status)) throw validation('status must be sent, delivered or failed');
    try {
      const m = await reportStatus(req.smsDevice!, req.params.id, status, str(req.body?.error, 'error', { max: 500 }));
      await emitEvent(m.app_id, `message.${status}` as WebhookEventType, messageWebhookData(m));
      res.json({ object: 'message', id: m._id, status: m.status });
    } catch (e) { throw asV2(e); }
  }));
  r.post('/inbound', wrap(async (req, res) => {
    const from = str(req.body?.from, 'from', { required: true, max: 20 })!;
    if (!isE164(from)) throw validation('from must be a phone number in E.164 format');
    const text = str(req.body?.text, 'text', { max: 1600 }) ?? '';
    const optedOut = await handleInbound(req.smsDevice!.app_id, 'sms', from, text, 'device');
    res.json({ object: 'inbound', opted_out: optedOut });
  }));
  return r;
}
