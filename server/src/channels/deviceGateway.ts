import crypto from 'crypto';
import { SmsDevice, ISmsDevice } from '../models/SmsDevice';
import { OutboundMessage, IOutboundMessage, MessageStatus } from '../models/OutboundMessage';
import { ChannelProvider, MessageError, MessageRequest, isE164 } from './types';

/**
 * Device gateway: SMS sent by phones that belong to the app (the subscriber or
 * their customers). This is the plain, open-source version: a queue that phones
 * pull from, with status reports. Any phone app that speaks this contract can be
 * the gateway. Not mounted on any route yet; v2 will expose it.
 *
 * Contract for the phone (planned v2 routes):
 *   POST /v2/devices/heartbeat           Authorization: Device <token>
 *   POST /v2/devices/messages/claim      → up to N queued messages, now "sending"
 *   POST /v2/devices/messages/:id/status { status: sent | delivered | failed, error? }
 */

export const ONLINE_WINDOW_MS = 2 * 60 * 1000;   // a device is online if seen in the last 2 minutes
export const CLAIM_TIMEOUT_MS = 5 * 60 * 1000;   // a claimed message goes back to the queue after 5 minutes
export const MAX_ATTEMPTS = 3;

const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

/** Registers a phone for an app. The token is returned once and only its hash is stored. */
export async function registerDevice(appId: string, input: { name: string; phone_number: string }) {
  if (!input.name?.trim()) throw new MessageError('validation_error', 'name is required');
  if (!isE164(input.phone_number ?? '')) throw new MessageError('validation_error', 'phone_number must be in E.164 format, e.g. +2348012345678');
  const token = `kdev_${crypto.randomBytes(24).toString('hex')}`;
  const device = await SmsDevice.create({
    app_id: appId, name: input.name.trim(), phone_number: input.phone_number, token_hash: hashToken(token),
  });
  return { device, token };
}

export async function authenticateDevice(token: string | undefined): Promise<ISmsDevice | null> {
  if (!token) return null;
  return SmsDevice.findOne({ token_hash: hashToken(token), enabled: true });
}

export async function heartbeat(device: ISmsDevice, now = new Date()): Promise<void> {
  await SmsDevice.updateOne({ _id: device._id }, { $set: { last_seen_at: now } });
}

/** Picks the online device used longest ago, so load spreads across phones. */
async function pickDevice(appId: string, deviceId: unknown, now: Date): Promise<ISmsDevice> {
  if (deviceId !== undefined) {
    const d = await SmsDevice.findOne({ _id: String(deviceId), app_id: appId, enabled: true });
    if (!d) throw new MessageError('not_found', `Device "${String(deviceId)}" not found on this app`);
    return d;
  }
  const since = new Date(now.getTime() - ONLINE_WINDOW_MS);
  const d = await SmsDevice.findOneAndUpdate(
    { app_id: appId, enabled: true, last_seen_at: { $gte: since } },
    { $set: { last_used_at: now } },
    { sort: { last_used_at: 1 }, new: true },
  );
  if (!d) throw new MessageError('no_device', 'No sending device is online for this app');
  return d;
}

export const deviceGatewayProvider: ChannelProvider = {
  id: 'device',
  channels: ['sms'],
  async send(req: MessageRequest): Promise<IOutboundMessage> {
    if (req.channel !== 'sms') throw new MessageError('validation_error', 'The device gateway only sends SMS');
    if (!isE164(req.to ?? '')) throw new MessageError('validation_error', 'to must be a phone number in E.164 format, e.g. +2348012345678');
    if (!req.text?.trim()) throw new MessageError('validation_error', 'text is required');
    const device = await pickDevice(req.appId, req.options?.device_id, new Date());
    return OutboundMessage.create({
      app_id: req.appId, channel: 'sms', provider: 'device', to: req.to, text: req.text, device_id: device._id, status: 'queued',
    });
  },
};

/**
 * Hands the device up to `limit` of its queued messages, oldest first, marking
 * them "sending". Messages claimed longer than CLAIM_TIMEOUT_MS ago without a
 * report are offered again until MAX_ATTEMPTS.
 */
export async function claimMessages(device: ISmsDevice, limit = 10, now = new Date()): Promise<IOutboundMessage[]> {
  await heartbeat(device, now);
  const stale = new Date(now.getTime() - CLAIM_TIMEOUT_MS);
  await OutboundMessage.updateMany(
    { device_id: device._id, status: 'sending', claimed_at: { $lt: stale }, attempts: { $gte: MAX_ATTEMPTS } },
    { $set: { status: 'failed', error_message: 'Device did not report a result' } },
  );
  const claimed: IOutboundMessage[] = [];
  for (let i = 0; i < Math.min(Math.max(limit, 1), 50); i++) {
    const msg = await OutboundMessage.findOneAndUpdate(
      {
        device_id: device._id,
        $or: [
          { status: 'queued' },
          { status: 'sending', claimed_at: { $lt: stale }, attempts: { $lt: MAX_ATTEMPTS } },
        ],
      },
      { $set: { status: 'sending', claimed_at: now }, $inc: { attempts: 1 } },
      { sort: { created_at: 1 }, new: true },
    );
    if (!msg) break;
    claimed.push(msg);
  }
  return claimed;
}

const NEXT: Record<MessageStatus, MessageStatus[]> = {
  queued: [],
  sending: ['sent', 'delivered', 'failed'],
  sent: ['delivered', 'failed'],
  delivered: [],
  read: [],
  failed: [],
};

/** Records what the phone says happened to a message it claimed. */
export async function reportStatus(
  device: ISmsDevice, messageId: string, status: MessageStatus, error?: string, now = new Date(),
): Promise<IOutboundMessage> {
  const msg = await OutboundMessage.findOne({ _id: messageId, device_id: device._id });
  if (!msg) throw new MessageError('not_found', 'Message not found for this device');
  if (!NEXT[msg.status].includes(status)) {
    throw new MessageError('invalid_state', `Cannot move a "${msg.status}" message to "${status}"`);
  }
  msg.status = status;
  if (status === 'sent') msg.sent_at = now;
  if (status === 'delivered') { msg.delivered_at = now; msg.sent_at = msg.sent_at ?? now; }
  if (status === 'failed') msg.error_message = error?.slice(0, 500) || 'Device reported a failure';
  await msg.save();
  return msg;
}
