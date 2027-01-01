import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { startHarness, Harness } from '../helpers/harness';
import { drain, startReceiver } from '../helpers/v2';
import { signToken } from '../../src/middleware/auth';
import { User } from '../../src/models/User';
import { AppMember } from '../../src/models/AppMember';
import { Organization } from '../../src/models/Organization';
import { Plan } from '../../src/models/Plan';
import { PlanEntitlement } from '../../src/models/AccountSettings';
import { OutboundMessage } from '../../src/models/OutboundMessage';

let h: Harness;
let ownerJwt: string;
let viewerJwt: string;
let viewerId: string;

beforeAll(async () => {
  h = await startHarness();
  ownerJwt = signToken(h.owner._id);
  // The harness made the apps directly; give the owner memberships like the dashboard does.
  for (const app of [h.mainApp, h.otherApp]) {
    await AppMember.create({ app_id: app._id, user_id: h.owner._id, role: 'owner', can_read: true, can_write: true, can_delete: true, can_manage: true });
  }
  const viewer = await User.create({ name: 'Vee Viewer', email: 'viewer@example.com', password_hash: await bcrypt.hash('x', 4), email_verified: true });
  viewerId = viewer._id;
  viewerJwt = signToken(viewer._id);
  await AppMember.create({ app_id: h.mainApp._id, user_id: viewer._id, role: 'viewer', can_read: true, can_write: false, can_delete: false, can_manage: false });
});
afterAll(async () => { await h.stop(); });

const owner = () => ({ Authorization: `Bearer ${ownerJwt}` });

describe('people on v2: sessions, access tokens and app switching', () => {
  it('GET /v2 lists the API versions without a key', async () => {
    const r = await request(h.app).get('/v2');
    expect(r.body.current_version).toBe('v2');
    expect(r.body.versions.map((v: { version: string; status: string }) => `${v.version}:${v.status}`)).toEqual(['v1:stable', 'v2:current']);
  });

  it('shows the account with apps grouped by owner', async () => {
    const r = await request(h.app).get('/v2/account').set(owner());
    expect(r.status).toBe(200);
    expect(r.body.user.email).toBe('owner@example.com');
    expect(r.body.accounts[0].apps.map((a: { name: string }) => a.name).sort()).toEqual(['Acme', 'Other']);
    expect(r.body.entitlements.marketing).toBe(false);
    // App keys cannot use account routes.
    const k = await request(h.app).get('/v2/account').set('Authorization', `Bearer ${h.key}`);
    expect(k.status).toBe(401);
    expect(k.body.name).toBe('user_token_required');
  });

  it('acts on the app in Kor-App-Id, or the active app, with member permissions', async () => {
    const none = await request(h.app).get('/v2/emails').set(owner());
    expect(none.status).toBe(400);
    expect(none.body.name).toBe('app_required');
    const a = await request(h.app).get('/v2/templates').set(owner()).set('Kor-App-Id', h.mainApp._id);
    expect(a.status).toBe(200);
    await request(h.app).put('/v2/account/active-app').set(owner()).send({ app_id: h.otherApp._id }).expect(200);
    const b = await request(h.app).get('/v2/templates?limit=100').set(owner());
    expect(b.body.data.map((t: { slug: string }) => t.slug)).toContain('other-only');
    expect((await request(h.app).get('/v2/account').set(owner())).body.active_app_id).toBe(h.otherApp._id);

    // A viewer can read but not send, and cannot manage keys.
    const v = { Authorization: `Bearer ${viewerJwt}`, 'Kor-App-Id': h.mainApp._id };
    expect((await request(h.app).get('/v2/emails').set(v)).status).toBe(200);
    const send = await request(h.app).post('/v2/emails').set(v).send({ to: 'a@example.com', subject: 's', html: 'h' });
    expect(send.status).toBe(403);
    expect(send.body.name).toBe('forbidden');
    expect((await request(h.app).get('/v2/api-keys').set(v)).status).toBe(403);
    // Not a member of the other app.
    expect((await request(h.app).get('/v2/emails').set({ Authorization: `Bearer ${viewerJwt}`, 'Kor-App-Id': h.otherApp._id })).status).toBe(404);
    expect((await request(h.app).put('/v2/account/active-app').set({ Authorization: `Bearer ${viewerJwt}` }).send({ app_id: h.otherApp._id })).status).toBe(404);
  });

  it('personal access tokens work like a session and can be revoked', async () => {
    const t = await request(h.app).post('/v2/account/tokens').set(owner()).send({ name: 'SDK', expires_in_days: 30 });
    expect(t.status).toBe(201);
    expect(t.body.token).toMatch(/^kpat_/);
    const pat = { Authorization: `Bearer ${t.body.token}` };
    expect((await request(h.app).get('/v2/apps').set(pat)).body.data).toHaveLength(2);
    expect((await request(h.app).get('/v2/account/tokens').set(pat)).body.data[0]).not.toHaveProperty('token');
    await request(h.app).delete(`/v2/account/tokens/${t.body.id}`).set(owner()).expect(200);
    expect((await request(h.app).get('/v2/apps').set(pat)).status).toBe(403);
  });

  it('creates, edits and deletes apps and members, never returning the SMTP password', async () => {
    const c = await request(h.app).post('/v2/apps').set(owner()).send({ name: 'Notor', smtp: { host: 'smtp.zoho.com', port: 465, secure: true, user: 'u@notor.test', password: 'secret-pass' } });
    expect(c.status).toBe(201);
    expect(JSON.stringify(c.body)).not.toContain('secret-pass');
    expect(c.body).toMatchObject({ name: 'Notor', role: 'owner', smtp: { host: 'smtp.zoho.com', password_set: true }, icon_url: expect.stringContaining(`/icons/${c.body.id}`) });
    expect(c.body.api_key).toBeTruthy();
    const p = await request(h.app).patch(`/v2/apps/${c.body.id}`).set(owner()).send({ name: 'Notor Live' });
    expect(p.body.name).toBe('Notor Live');
    const m = await request(h.app).post(`/v2/apps/${c.body.id}/members`).set(owner()).send({ email: 'viewer@example.com', role: 'editor' });
    expect(m.body).toMatchObject({ role: 'editor', permissions: { read: true, write: true, delete: false, manage: false } });
    // The editor sees the app but no key, and cannot change SMTP.
    const asEditor = await request(h.app).get(`/v2/apps/${c.body.id}`).set({ Authorization: `Bearer ${viewerJwt}` });
    expect(asEditor.body).not.toHaveProperty('api_key');
    expect((await request(h.app).patch(`/v2/apps/${c.body.id}`).set({ Authorization: `Bearer ${viewerJwt}` }).send({ smtp: { host: 'x' } })).status).toBe(403);
    const rot = await request(h.app).post(`/v2/apps/${c.body.id}/api-key/rotate`).set(owner());
    expect(rot.body.api_key).not.toBe(c.body.api_key);
    await request(h.app).delete(`/v2/apps/${c.body.id}/members/${viewerId}`).set(owner()).expect(200);
    expect((await request(h.app).delete(`/v2/apps/${c.body.id}`).set(owner()).send({})).status).toBe(422);
    await request(h.app).delete(`/v2/apps/${c.body.id}`).set(owner()).send({ confirm: 'Notor Live' }).expect(200);
  });
});

describe('versions', () => {
  it('counts calls per API version for the migration view', async () => {
    await request(h.app).get('/v1/logs').set('X-API-KEY', h.key).expect(200);
    await request(h.app).get('/v1/logs').set('X-API-KEY', h.key).expect(200);
    await request(h.app).get('/v2/emails').set('Authorization', `Bearer ${h.key}`).expect(200);
    await new Promise((r) => setTimeout(r, 100));
    const u = await request(h.app).get('/v2/usage').set('Authorization', `Bearer ${h.key}`);
    expect(u.body.versions.v1.routes['GET /logs']).toBe(2);
    expect(u.body.versions.v2.calls).toBeGreaterThanOrEqual(1);
  });

  it('publishes, rolls back, restores and deletes template versions', async () => {
    const k = { Authorization: `Bearer ${h.key}` };
    const t = await request(h.app).post('/v2/templates').set(k).send({ name: 'Rollback', subject: 'v1 subject', html: '<p>one</p>' });
    await request(h.app).post(`/v2/templates/${t.body.id}/publish`).set(k).expect(200);
    await request(h.app).patch(`/v2/templates/${t.body.id}`).set(k).send({ html: '<p>two</p>', subject: 'v2 subject' });
    expect((await request(h.app).get(`/v2/templates/${t.body.id}`).set(k)).body.draft_changed).toBe(true);
    await request(h.app).post(`/v2/templates/${t.body.id}/publish`).set(k).expect(200);
    expect((await request(h.app).get(`/v2/templates/${t.body.id}`).set(k)).body.draft_changed).toBe(false);
    const back = await request(h.app).post(`/v2/templates/${t.body.id}/versions/1/publish`).set(k);
    expect(back.body.published_version).toBe(1);
    const render = await request(h.app).post(`/v2/templates/${t.body.id}/render`).set(k).send({});
    expect(render.body.subject).toBe('v1 subject');
    expect((await request(h.app).get(`/v2/templates/${t.body.id}/versions/2`).set(k)).body.html).toBe('<p>two</p>');
    expect((await request(h.app).delete(`/v2/templates/${t.body.id}/versions/1`).set(k)).status).toBe(409);
    await request(h.app).post(`/v2/templates/${t.body.id}/versions/1/restore`).set(k).expect(200);
    expect((await request(h.app).get(`/v2/templates/${t.body.id}`).set(k)).body.html).toBe('<p>one</p>');
    await request(h.app).delete(`/v2/templates/${t.body.id}/versions/2`).set(k).expect(200);
  });
});

describe('messaging without a provider, and the inbox', () => {
  const k = () => ({ Authorization: `Bearer ${h.key}` });

  it('the sandbox runs the whole flow on every channel without sending anything', async () => {
    const rx = await startReceiver();
    try {
      await request(h.app).post('/v2/webhooks').set(k()).send({ endpoint: rx.url, events: ['message.sent', 'message.delivered', 'message.received'] }).expect(201);
      const none = await request(h.app).post('/v2/messages').set(k()).send({ channel: 'sms', to: '+2348012345678', text: 'hi' });
      expect(none.body.message).toMatch(/sandbox/);
      await request(h.app).post('/v2/channels').set(k()).send({ channel: 'kornekt', provider: 'sandbox', credentials: {} }).expect(201);
      const m = await request(h.app).post('/v2/messages').set(k()).send({ channel: 'kornekt', to: 'kor_usr_8f2c', text: 'Your ride is close' });
      const s = await request(h.app).post('/v2/messages').set(k()).send({ channel: 'sms', provider: 'sandbox', to: '+2348012345678', text: 'Code 1234' });
      await drain();
      expect((await OutboundMessage.findById(m.body.id))!.status).toBe('delivered');
      expect((await OutboundMessage.findById(s.body.id))!.provider_message_id).toMatch(/^sbx_/);

      // A customer writes in (customer-first conversation), and the app replies from the inbox.
      const inbound = await request(h.app).post('/v2/inbound').set(k()).send({ channel: 'whatsapp', from: '+2348077777777', text: 'Is my order ready?' });
      expect(inbound.status).toBe(201);
      const list = await request(h.app).get('/v2/conversations?unread=true').set(k());
      const conv = list.body.data.find((c: { address: string }) => c.address === '+2348077777777');
      expect(conv).toMatchObject({ channel: 'whatsapp', started_by: 'customer', unread: 1, last_preview: 'Is my order ready?' });
      const reply = await request(h.app).post(`/v2/conversations/${conv.id}/messages`).set(k()).send({ text: 'Yes, pick it up at 5', provider: 'sandbox' });
      expect(reply.status).toBe(200);
      await drain();
      const msgs = await request(h.app).get(`/v2/conversations/${conv.id}/messages`).set(k());
      expect(msgs.body.data.map((x: { direction: string }) => x.direction)).toEqual(['outbound', 'inbound']);
      await request(h.app).patch(`/v2/conversations/${conv.id}`).set(k()).send({ read: true, status: 'closed' }).expect(200);
      expect((await request(h.app).get(`/v2/conversations/${conv.id}`).set(k())).body).toMatchObject({ unread: 0, status: 'closed' });
      // Outbound messages also start conversations (app-first).
      const kconv = (await request(h.app).get('/v2/conversations?channel=kornekt').set(k())).body.data[0];
      expect(kconv).toMatchObject({ address: 'kor_usr_8f2c', started_by: 'app' });

      const types = rx.got.map((g) => JSON.parse(g.body).type);
      expect(types).toContain('message.received');
      expect(types.filter((t) => t === 'message.delivered')).toHaveLength(3);
    } finally { await rx.close(); }
  });

  it('links conversations to contacts by phone', async () => {
    await request(h.app).post('/v2/contacts').set(k()).send({ email: 'ifeoma@example.com', phone: '+2348066666666' }).expect(201);
    await request(h.app).post('/v2/inbound').set(k()).send({ channel: 'sms', from: '+2348066666666', text: 'hello' }).expect(201);
    const conv = (await request(h.app).get('/v2/conversations?channel=sms').set(k())).body.data.find((c: { address: string }) => c.address === '+2348066666666');
    expect(conv.contact_id).toBeTruthy();
    expect((await request(h.app).post('/v2/contacts').set(k()).send({ email: 'x@example.com', phone: '0801' })).status).toBe(422);
  });

  it('takes Telegram replies on the receipt URL, checked by the secret token', async () => {
    const c = await request(h.app).post('/v2/channels').set(k()).send({ channel: 'telegram', provider: 'telegram', credentials: { bot_token: `123456:${'B'.repeat(35)}` } });
    const path = new URL(c.body.receipt_url).pathname;
    const token = path.split('/').pop()!;
    const update = JSON.stringify({ update_id: 1, message: { message_id: 9, chat: { id: 555666777 }, text: 'Thanks!' } });
    expect((await request(h.app).post(path).set('Content-Type', 'application/json').set('X-Telegram-Bot-Api-Secret-Token', 'wrong').send(update)).status).toBe(403);
    await request(h.app).post(path).set('Content-Type', 'application/json').set('X-Telegram-Bot-Api-Secret-Token', token).send(update).expect(200);
    const conv = (await request(h.app).get('/v2/conversations?channel=telegram').set(k())).body.data[0];
    expect(conv).toMatchObject({ address: '555666777', last_preview: 'Thanks!' });
  });
});

describe('app icons', () => {
  const k = () => ({ Authorization: `Bearer ${h.key}` });

  it('starts with initials, takes a preset design, then a small upload', async () => {
    const d = await request(h.app).get('/v2/app-icon').set(k());
    expect(d.body).toMatchObject({ kind: 'default', preset: { glyph: 'initials', text: 'AC' } });
    const img = await request(h.app).get(`/icons/${h.mainApp._id}`);
    expect(img.headers['content-type']).toMatch(/image\/svg\+xml/);
    expect(img.body.toString()).toContain('>AC</text>');

    const opts = await request(h.app).get('/v2/app-icon/options').set(k());
    expect(opts.body.glyphs).toContain('rocket');
    const p = await request(h.app).put('/v2/app-icon').set(k()).send({ preset: { shape: 'circle', glyph: 'rocket', background: '#5F7AED', background_to: '#e1478f', foreground: '#ffffff' } });
    expect(p.body).toMatchObject({ kind: 'preset', preset: { shape: 'circle', glyph: 'rocket', background: '#5f7aed' } });
    const svg = (await request(h.app).get(`/icons/${h.mainApp._id}`)).body.toString();
    expect(svg).toContain('linearGradient');
    expect((await request(h.app).put('/v2/app-icon').set(k()).send({ preset: { glyph: 'nope' } })).status).toBe(422);
    expect((await request(h.app).put('/v2/app-icon').set(k()).send({ preset: { background: 'red' } })).status).toBe(422);

    const png = Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.from([0, 0, 0, 64, 0, 0, 0, 64]), Buffer.alloc(40)]);
    const u = await request(h.app).put('/v2/app-icon').set(k()).send({ upload: { content_type: 'image/png', data: png.toString('base64') } });
    expect(u.body).toMatchObject({ kind: 'upload', content_type: 'image/png', bytes: png.length });
    const served = await request(h.app).get(`/icons/${h.mainApp._id}`);
    expect(served.headers['content-type']).toBe('image/png');
    expect(served.headers['x-content-type-options']).toBe('nosniff');
    const again = await request(h.app).get(`/icons/${h.mainApp._id}`).set('If-None-Match', served.headers.etag);
    expect(again.status).toBe(304);

    await request(h.app).delete('/v2/app-icon').set(k()).expect(200);
    expect((await request(h.app).get('/v2/app-icon').set(k())).body.kind).toBe('default');
  });

  it('refuses big files, fake types and active SVGs', async () => {
    const k2 = k();
    const big = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(51 * 1024)]);
    expect((await request(h.app).put('/v2/app-icon').set(k2).send({ upload: { content_type: 'image/png', data: big.toString('base64') } })).status).toBe(422);
    expect((await request(h.app).put('/v2/app-icon').set(k2).send({ upload: { content_type: 'image/png', data: Buffer.from('GIF89a').toString('base64') } })).status).toBe(422);
    for (const svg of [
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.test/x.png"/></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><rect style="fill:url(https://evil.test/a)"/></svg>',
    ]) {
      expect((await request(h.app).put('/v2/app-icon').set(k2).send({ upload: { content_type: 'image/svg+xml', data: Buffer.from(svg).toString('base64') } })).status, svg).toBe(422);
    }
    const ok = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><linearGradient id="a"/></defs><rect width="10" height="10" fill="url(#a)"/><use href="#a"/></svg>';
    expect((await request(h.app).put('/v2/app-icon').set(k2).send({ upload: { content_type: 'image/svg+xml', data: Buffer.from(ok).toString('base64') } })).status).toBe(200);
    // A viewer cannot change the icon.
    expect((await request(h.app).put('/v2/app-icon').set({ Authorization: `Bearer ${viewerJwt}`, 'Kor-App-Id': h.mainApp._id }).send({ preset: { glyph: 'star' } })).status).toBe(403);
  });
});

describe('plan entitlements', () => {
  it('reads what the owner\'s plan unlocks', async () => {
    const plan = await Plan.create({ name: 'Pro', slug: 'pro', price_monthly: 1, price_yearly: 1 });
    await PlanEntitlement.create({ plan_id: plan._id, marketing: true });
    await Organization.create({ name: 'Acme Org', slug: 'acme-org', created_by: h.owner._id, plan_id: plan._id });
    await User.updateOne({ _id: h.owner._id }, { $set: { org_id: (await Organization.findOne({ slug: 'acme-org' }))!._id } });
    const r = await request(h.app).get('/v2/account').set(owner());
    expect(r.body.entitlements.marketing).toBe(true);
    expect(r.body.organization.plan.slug).toBe('pro');
  });
});
