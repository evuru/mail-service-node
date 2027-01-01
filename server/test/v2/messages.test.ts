import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'crypto';
import request from 'supertest';
import { startHarness, Harness } from '../helpers/harness';
import { drain, makeJobsDue, startReceiver } from '../helpers/v2';
import { setChannelFetch } from '../../src/channels/net';
import { twilioSignature } from '../../src/channels/providers';
import { OutboundMessage } from '../../src/models/OutboundMessage';
import { ChannelConfig } from '../../src/models/ChannelConfig';

let h: Harness;
const auth = () => ({ Authorization: `Bearer ${h.key}` });
const calls: { url: string; init: RequestInit }[] = [];
let answer: (url: string) => { status: number; body: unknown } = () => ({ status: 200, body: {} });

beforeAll(async () => {
  h = await startHarness();
  setChannelFetch((async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const a = answer(String(url));
    return new Response(JSON.stringify(a.body), { status: a.status, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch);
});
afterAll(async () => { setChannelFetch(null); await h.stop(); });

const TWILIO_SID = `AC${'a'.repeat(32)}`;

describe('channels', () => {
  it('lists providers and refuses bad setups', async () => {
    const l = await request(h.app).get('/v2/channels').set(auth());
    expect(l.body.providers.map((p: { id: string }) => p.id)).toEqual(expect.arrayContaining(['device', 'termii', 'twilio', 'africastalking', 'http', 'whatsapp_cloud', 'telegram']));
    for (const body of [
      { channel: 'sms', provider: 'telegram', credentials: { bot_token: 'x' } },
      { channel: 'sms', provider: 'termii', credentials: {} },
      { channel: 'sms', provider: 'termii', credentials: { api_key: 'k' } }, // no sender
      { channel: 'sms', provider: 'termii', credentials: { api_key: 'k', base_url: 'https://evil.test' }, sender: 'Acme' },
      { channel: 'telegram', provider: 'telegram', credentials: { bot_token: 'nope' } },
      { channel: 'kornekt', provider: 'x', credentials: {} },
    ]) {
      expect((await request(h.app).post('/v2/channels').set(auth()).send(body)).status, JSON.stringify(body)).toBe(422);
    }
  });

  it('stores credentials sealed and never returns them', async () => {
    const r = await request(h.app).post('/v2/channels').set(auth()).send({ channel: 'sms', provider: 'termii', credentials: { api_key: 'termii-secret' }, sender: 'Acme' });
    expect(r.status).toBe(201);
    expect(JSON.stringify(r.body)).not.toContain('termii-secret');
    const c = await ChannelConfig.findById(r.body.id);
    expect(c!.credentials).not.toContain('termii-secret');
  });

  it('needs a connected provider before sending', async () => {
    const r = await request(h.app).post('/v2/messages').set(auth()).send({ channel: 'telegram', to: '@acme_user', text: 'hi' });
    expect(r.status).toBe(422);
    expect(r.body.name).toBe('channel_not_configured');
  });
});

describe('POST /v2/messages', () => {
  it('sends an SMS through Termii', async () => {
    answer = () => ({ status: 200, body: { message_id: 'tm-1', message: 'Successfully Sent' } });
    calls.length = 0;
    const r = await request(h.app).post('/v2/messages').set(auth()).send({ channel: 'sms', to: '+2348012345678', text: 'Your code is 1234', tags: [{ name: 'kind', value: 'otp' }] });
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('queued');
    await drain();
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://api.ng.termii.com/api/sms/send');
    expect(JSON.parse(calls[0].init.body as string)).toMatchObject({ api_key: 'termii-secret', to: '2348012345678', from: 'Acme', sms: 'Your code is 1234' });
    const m = await request(h.app).get(`/v2/messages/${r.body.id}`).set(auth());
    expect(m.body).toMatchObject({ object: 'message', status: 'sent', provider: 'termii', provider_message_id: 'tm-1', segments: 1, tags: [{ name: 'kind', value: 'otp' }] });
  });

  it('retries when the provider is down and fails on a refusal', async () => {
    answer = () => ({ status: 503, body: { error: 'busy' } });
    const r = await request(h.app).post('/v2/messages').set(auth()).send({ channel: 'sms', to: '+2348012345678', text: 'retry me' });
    await drain();
    expect((await OutboundMessage.findById(r.body.id))!.status).toBe('queued');
    answer = () => ({ status: 200, body: { message_id: 'tm-2' } });
    await makeJobsDue(); await drain();
    expect((await OutboundMessage.findById(r.body.id))!.status).toBe('sent');

    answer = () => ({ status: 400, body: { message: 'Insufficient balance' } });
    const f = await request(h.app).post('/v2/messages').set(auth()).send({ channel: 'sms', to: '+2348012345678', text: 'no money' });
    await drain();
    const failed = await OutboundMessage.findById(f.body.id);
    expect(failed!.status).toBe('failed');
    expect(failed!.error_message).toMatch(/Insufficient balance/);
  });

  it('checks recipients and counts SMS segments', async () => {
    expect((await request(h.app).post('/v2/messages').set(auth()).send({ channel: 'sms', to: '08012345678', text: 'x' })).status).toBe(422);
    expect((await request(h.app).post('/v2/messages').set(auth()).send({ channel: 'sms', to: '+2348012345678' })).status).toBe(422);
    answer = () => ({ status: 200, body: { message_id: 'tm-3' } });
    const r = await request(h.app).post('/v2/messages').set(auth()).send({ channel: 'sms', to: '+2348012345678', text: 'a'.repeat(161) });
    expect((await request(h.app).get(`/v2/messages/${r.body.id}`).set(auth())).body.segments).toBe(2);
  });

  it('does not send to an opted-out number', async () => {
    await request(h.app).post('/v2/suppressions').set(auth()).send({ channel: 'sms', address: '+2348099999999' }).expect(201);
    await drain();
    calls.length = 0;
    const r = await request(h.app).post('/v2/messages').set(auth()).send({ channel: 'sms', to: '+2348099999999', text: 'hi' });
    expect(r.body.status).toBe('failed');
    await drain();
    expect(calls).toHaveLength(0);
  });

  it('sends WhatsApp templates through the Cloud API and applies signed receipts', async () => {
    const c = await request(h.app).post('/v2/channels').set(auth()).send({
      channel: 'whatsapp', provider: 'whatsapp_cloud', credentials: { access_token: 'wa-token', phone_number_id: '1234567890', app_secret: 'meta-secret' },
    });
    expect(c.status).toBe(201);
    expect(c.body.receipt_url).toMatch(/^http:\/\/korsend\.test\/v2\/receipts\/.+/);
    answer = () => ({ status: 200, body: { messages: [{ id: 'wamid.1' }] } });
    calls.length = 0;
    const r = await request(h.app).post('/v2/messages').set(auth()).send({
      channel: 'whatsapp', to: '+2348012345678', whatsapp_template: { name: 'order_ready', language: 'en', parameters: ['Ada', '#123'] },
    });
    expect(r.status).toBe(200);
    await drain();
    expect(calls[0].url).toBe('https://graph.facebook.com/v21.0/1234567890/messages');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer wa-token');
    expect(JSON.parse(calls[0].init.body as string)).toMatchObject({
      to: '2348012345678', type: 'template',
      template: { name: 'order_ready', language: { code: 'en' }, components: [{ type: 'body', parameters: [{ type: 'text', text: 'Ada' }, { type: 'text', text: '#123' }] }] },
    });

    const path = new URL(c.body.receipt_url).pathname;
    const token = path.split('/').pop()!;
    const verify = await request(h.app).get(`${path}?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=abc`);
    expect(verify.text).toBe('abc');
    expect((await request(h.app).get(`${path}?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=abc`)).status).toBe(403);

    const body = JSON.stringify({ entry: [{ changes: [{ value: {
      statuses: [{ id: 'wamid.1', status: 'delivered' }, { id: 'wamid.1', status: 'read' }],
      messages: [{ from: '2348055555555', type: 'text', text: { body: 'STOP' } }],
    } }] }] });
    const sig = `sha256=${crypto.createHmac('sha256', 'meta-secret').update(body).digest('hex')}`;
    expect((await request(h.app).post(path).set('Content-Type', 'application/json').set('X-Hub-Signature-256', 'sha256=bad').send(body)).status).toBe(403);
    expect((await request(h.app).post(path).set('Content-Type', 'application/json').set('X-Hub-Signature-256', sig).send(body)).status).toBe(200);
    const m = await OutboundMessage.findById(r.body.id);
    expect(m!.status).toBe('read');
    expect(m!.delivered_at).toBeTruthy();
    const sup = await request(h.app).get('/v2/suppressions?channel=whatsapp').set(auth());
    expect(sup.body.data.map((s: { address: string }) => s.address)).toContain('+2348055555555');
  });

  it('sends SMS through Twilio and checks Twilio\'s signature on status callbacks', async () => {
    const c = await request(h.app).post('/v2/channels').set(auth()).send({ channel: 'sms', provider: 'twilio', credentials: { account_sid: TWILIO_SID, auth_token: 'tw-token' }, sender: '+15550001111' });
    expect(c.status).toBe(200); // replaces Termii on sms
    answer = () => ({ status: 201, body: { sid: 'SM1' } });
    calls.length = 0;
    const r = await request(h.app).post('/v2/messages').set(auth()).send({ channel: 'sms', to: '+2348012345678', text: 'tw' });
    await drain();
    expect(calls[0].url).toBe(`https://api.twilio.com/2010-04-01/Accounts/${TWILIO_SID}/Messages.json`);
    const form = new URLSearchParams(calls[0].init.body as string);
    expect(form.get('From')).toBe('+15550001111');
    expect(form.get('StatusCallback')).toBe(c.body.receipt_url);

    const params = { MessageSid: 'SM1', MessageStatus: 'delivered' };
    const sig = twilioSignature('tw-token', c.body.receipt_url, params);
    const path = new URL(c.body.receipt_url).pathname;
    expect((await request(h.app).post(path).type('form').set('X-Twilio-Signature', 'nope').send(params)).status).toBe(403);
    expect((await request(h.app).post(path).type('form').set('X-Twilio-Signature', sig).send(params)).status).toBe(200);
    expect((await OutboundMessage.findById(r.body.id))!.status).toBe('delivered');
  });

  it('sends Telegram messages', async () => {
    await request(h.app).post('/v2/channels').set(auth()).send({ channel: 'telegram', provider: 'telegram', credentials: { bot_token: `123456:${'A'.repeat(35)}` } }).expect(201);
    answer = () => ({ status: 200, body: { ok: true, result: { message_id: 77 } } });
    calls.length = 0;
    const r = await request(h.app).post('/v2/messages').set(auth()).send({ channel: 'telegram', to: '-1001234567', text: 'hello group' });
    await drain();
    expect(calls[0].url).toBe(`https://api.telegram.org/bot123456:${'A'.repeat(35)}/sendMessage`);
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ chat_id: '-1001234567', text: 'hello group' });
    expect((await OutboundMessage.findById(r.body.id))!.provider_message_id).toBe('77');
  });

  it('batch sends and lists by channel', async () => {
    answer = () => ({ status: 200, body: { ok: true, result: { message_id: 1 } } });
    const b = await request(h.app).post('/v2/messages/batch').set(auth()).send([
      { channel: 'telegram', to: '@acme_fan', text: 'one' },
      { channel: 'telegram', to: 'bad', text: 'two' },
    ]);
    expect(b.body.data).toHaveLength(1);
    expect(b.body.errors[0].index).toBe(1);
    const l = await request(h.app).get('/v2/messages?channel=telegram').set(auth());
    expect(l.body.data.every((m: { channel: string }) => m.channel === 'telegram')).toBe(true);
  });
});

describe('phone-sent SMS (device gateway)', () => {
  it('registers a phone, queues for it, and takes its reports', async () => {
    await drain();
    const rx = await startReceiver();
    try {
      await request(h.app).post('/v2/webhooks').set(auth()).send({ endpoint: rx.url, events: ['message.queued', 'message.sent', 'message.delivered'] }).expect(201);
      const d = await request(h.app).post('/v2/devices').set(auth()).send({ name: 'Shop phone', phone_number: '+2348011112222' });
      expect(d.status).toBe(201);
      expect(d.body.token).toMatch(/^kdev_/);
      const phone = { Authorization: `Device ${d.body.token}` };

      // Offline phone: nothing to send through.
      const off = await request(h.app).post('/v2/messages').set(auth()).send({ channel: 'sms', provider: 'device', to: '+2348012345678', text: 'hi' });
      expect(off.status).toBe(422);
      expect(off.body.name).toBe('no_device');

      await request(h.app).post('/v2/device/heartbeat').set(phone).expect(200);
      expect((await request(h.app).get('/v2/devices').set(auth())).body.data[0].online).toBe(true);
      const m = await request(h.app).post('/v2/messages').set(auth()).send({ channel: 'sms', provider: 'device', to: '+2348012345678', text: 'from my phone' });
      expect(m.body.status).toBe('queued');

      const claim = await request(h.app).post('/v2/device/messages/claim').set(phone).send({ limit: 5 });
      expect(claim.body.data).toEqual([{ id: m.body.id, to: '+2348012345678', text: 'from my phone', attempts: 1 }]);
      await request(h.app).post(`/v2/device/messages/${m.body.id}/status`).set(phone).send({ status: 'sent' }).expect(200);
      await request(h.app).post(`/v2/device/messages/${m.body.id}/status`).set(phone).send({ status: 'delivered' }).expect(200);
      expect((await request(h.app).post(`/v2/device/messages/${m.body.id}/status`).set(phone).send({ status: 'sent' })).status).toBe(409);

      const stop = await request(h.app).post('/v2/device/inbound').set(phone).send({ from: '+2348012345678', text: 'Stop' });
      expect(stop.body.opted_out).toBe(true);
      const after = await request(h.app).post('/v2/messages').set(auth()).send({ channel: 'sms', provider: 'device', to: '+2348012345678', text: 'again' });
      expect(after.body.status).toBe('failed');

      await drain();
      expect(rx.got.map((g) => JSON.parse(g.body).type)).toEqual(['message.queued', 'message.sent', 'message.delivered']);
      expect((await request(h.app).post('/v2/device/heartbeat').set({ Authorization: 'Device wrong' })).status).toBe(401);
      await request(h.app).delete(`/v2/devices/${d.body.id}`).set(auth()).expect(200);
      expect((await request(h.app).post('/v2/device/heartbeat').set(phone)).status).toBe(401);
    } finally {
      await rx.close();
    }
  });

  it('the Kornekt channel has no real provider yet, only the sandbox', async () => {
    const r = await request(h.app).post('/v2/messages').set(auth()).send({ channel: 'kornekt', to: 'user_1', text: 'hi', provider: 'twilio' });
    expect(r.status).toBe(422);
    expect(r.body.name).toBe('channel_unavailable');
    const ok = await request(h.app).post('/v2/messages').set(auth()).send({ channel: 'kornekt', to: 'user_1', text: 'hi', provider: 'sandbox' });
    expect(ok.status).toBe(200);
  });
});
