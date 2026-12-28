import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { SmsDevice } from '../../src/models/SmsDevice';
import { OutboundMessage } from '../../src/models/OutboundMessage';
import {
  registerDevice, authenticateDevice, heartbeat, claimMessages, reportStatus, deviceGatewayProvider,
  CLAIM_TIMEOUT_MS, ONLINE_WINDOW_MS,
} from '../../src/channels/deviceGateway';
import { getProvider, MessageError } from '../../src/channels';

// Device gateway: SMS sent from phones that belong to the app. Not a v1 route.
beforeAll(async () => {
  await mongoose.connect(process.env.MONGODB_URI_TEST!.replace(/\/[^/]*$/, '/korsend_channels'));
  await mongoose.connection.dropDatabase();
  await Promise.all([SmsDevice.syncIndexes(), OutboundMessage.syncIndexes()]);
});
afterAll(async () => { await mongoose.disconnect(); });

const APP = 'app-1';
const send = (to: string, text = 'hi', options?: Record<string, unknown>) =>
  deviceGatewayProvider.send({ appId: APP, channel: 'sms', to, text, options });

describe('device registration', () => {
  it('returns a token once and stores only its hash', async () => {
    const { device, token } = await registerDevice(APP, { name: 'Shop phone', phone_number: '+2348012345678' });
    expect(token).toMatch(/^kdev_[0-9a-f]{48}$/);
    expect(device.token_hash).not.toContain(token);
    expect((await authenticateDevice(token))?._id).toBe(device._id);
    expect(await authenticateDevice('kdev_wrong')).toBeNull();
    expect(await authenticateDevice(undefined)).toBeNull();
  });

  it('rejects a missing name or a non-E.164 number', async () => {
    await expect(registerDevice(APP, { name: '', phone_number: '+2348012345678' })).rejects.toThrow('name is required');
    await expect(registerDevice(APP, { name: 'x', phone_number: '08012345678' })).rejects.toThrow(/E\.164/);
  });

  it('is registered under the provider id "device"', () => {
    expect(getProvider('device')).toBe(deviceGatewayProvider);
  });
});

describe('sending through devices', () => {
  it('fails with no_device when no phone is online', async () => {
    await expect(send('+2348011111111')).rejects.toMatchObject({ code: 'no_device' });
  });

  it('queues on an online device and spreads load across devices', async () => {
    const a = await registerDevice(APP, { name: 'A', phone_number: '+2348020000001' });
    const b = await registerDevice(APP, { name: 'B', phone_number: '+2348020000002' });
    await heartbeat(a.device);
    await heartbeat(b.device);
    const m1 = await send('+2348011111111');
    const m2 = await send('+2348011111112');
    expect(m1.status).toBe('queued');
    expect(new Set([m1.device_id, m2.device_id])).toEqual(new Set([a.device._id, b.device._id]));
  });

  it('ignores devices not seen within the online window', async () => {
    const old = await registerDevice('app-2', { name: 'Old', phone_number: '+2348030000001' });
    await heartbeat(old.device, new Date(Date.now() - ONLINE_WINDOW_MS - 1000));
    await expect(deviceGatewayProvider.send({ appId: 'app-2', channel: 'sms', to: '+2348011111111', text: 'x' }))
      .rejects.toBeInstanceOf(MessageError);
  });

  it('can target one device with options.device_id, but only the app\'s own', async () => {
    const own = await registerDevice(APP, { name: 'Target', phone_number: '+2348040000001' });
    const msg = await send('+2348011111113', 'hi', { device_id: own.device._id });
    expect(msg.device_id).toBe(own.device._id);
    const other = await registerDevice('app-3', { name: 'Other', phone_number: '+2348040000002' });
    await expect(send('+2348011111113', 'hi', { device_id: other.device._id })).rejects.toMatchObject({ code: 'not_found' });
  });

  it('validates recipient, text and channel', async () => {
    await expect(send('not-a-number')).rejects.toThrow(/E\.164/);
    await expect(send('+2348011111111', '  ')).rejects.toThrow('text is required');
    await expect(deviceGatewayProvider.send({ appId: APP, channel: 'whatsapp', to: '+2348011111111', text: 'x' }))
      .rejects.toThrow('only sends SMS');
  });
});

describe('claim and report', () => {
  it('a device claims its oldest queued messages, then reports sent and delivered', async () => {
    const { device } = await registerDevice('app-4', { name: 'C', phone_number: '+2348050000001' });
    await heartbeat(device);
    const q = (to: string) => deviceGatewayProvider.send({ appId: 'app-4', channel: 'sms', to, text: 'x' });
    const first = await q('+2348011110001');
    await q('+2348011110002');
    await q('+2348011110003');

    const claimed = await claimMessages(device, 2);
    expect(claimed.map((m) => m._id)[0]).toBe(first._id);
    expect(claimed).toHaveLength(2);
    expect(claimed.every((m) => m.status === 'sending' && m.attempts === 1)).toBe(true);

    const sent = await reportStatus(device, first._id, 'sent');
    expect(sent.status).toBe('sent');
    expect(sent.sent_at).toBeInstanceOf(Date);
    const delivered = await reportStatus(device, first._id, 'delivered');
    expect(delivered.delivered_at).toBeInstanceOf(Date);
    await expect(reportStatus(device, first._id, 'failed')).rejects.toMatchObject({ code: 'invalid_state' });

    expect((await claimMessages(device, 10)).map((m) => m.to)).toEqual(['+2348011110003']);
  });

  it('a device cannot report on another device\'s message', async () => {
    const one = await registerDevice('app-5', { name: 'One', phone_number: '+2348060000001' });
    const two = await registerDevice('app-5', { name: 'Two', phone_number: '+2348060000002' });
    const msg = await deviceGatewayProvider.send({ appId: 'app-5', channel: 'sms', to: '+2348011111111', text: 'x', options: { device_id: one.device._id } });
    await expect(reportStatus(two.device, msg._id, 'sent')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('an unreported claim is offered again, and fails after 3 attempts', async () => {
    const { device } = await registerDevice('app-6', { name: 'D', phone_number: '+2348070000001' });
    const msg = await deviceGatewayProvider.send({ appId: 'app-6', channel: 'sms', to: '+2348011111111', text: 'x', options: { device_id: device._id } });
    let t = Date.now();
    for (let i = 1; i <= 3; i++) {
      const got = await claimMessages(device, 5, new Date(t));
      expect(got.map((m) => m.attempts)).toEqual([i]);
      t += CLAIM_TIMEOUT_MS + 1000;
    }
    expect(await claimMessages(device, 5, new Date(t))).toHaveLength(0);
    const final = await OutboundMessage.findById(msg._id).lean();
    expect(final).toMatchObject({ status: 'failed', error_message: 'Device did not report a result' });
  });

  it('failed reports keep a short error', async () => {
    const { device } = await registerDevice('app-7', { name: 'E', phone_number: '+2348080000001' });
    const msg = await deviceGatewayProvider.send({ appId: 'app-7', channel: 'sms', to: '+2348011111111', text: 'x', options: { device_id: device._id } });
    await claimMessages(device);
    const failed = await reportStatus(device, msg._id, 'failed', 'x'.repeat(900));
    expect(failed.error_message).toHaveLength(500);
  });
});
