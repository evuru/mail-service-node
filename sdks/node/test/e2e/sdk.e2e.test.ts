/* End-to-end: every SDK resource against the real server over HTTP. Globals come from vitest. */
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { KorSend, KorSendAccount, KorSendDevice, KorSendV1, verifyWebhook } from '../../src/index.ts';

const serverDir = process.env.KOR_SEND_SERVER_DIR!;
const load = (p: string) => import(path.join(serverDir, p));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let h: any; let helpers: any; let listener: Server; let baseUrl: string; let ks: KorSend;
const dns: Record<string, string[]> = {};

/** Unwraps a result, failing the test with the API's error if there is one. */
function ok<T>(r: { data: T | null; error: { name: string; message: string } | null }): T {
  if (r.error) throw new Error(`${r.error.name}: ${r.error.message}`);
  return r.data as T;
}

beforeAll(async () => {
  const { startHarness } = await load('test/helpers/harness.ts');
  helpers = await load('test/helpers/v2.ts');
  const resolver = helpers.fakeDns(dns);
  h = await startHarness({ resolveTxt: (host: string) => resolver(host) });
  listener = h.app.listen(0, '127.0.0.1');
  await new Promise((r) => listener.once('listening', r));
  baseUrl = `http://127.0.0.1:${(listener.address() as AddressInfo).port}`;
  ks = new KorSend(h.key, { baseUrl, maxRetries: 0 });
  // BIMI logo URLs must be https (the server builds them from PUBLIC_API_URL).
  process.env.PUBLIC_API_URL = 'https://korsend.test';
});
afterAll(async () => { listener?.close(); await h?.stop(); });
beforeEach(async () => { await helpers.drain(); h.smtp.clear(); });

describe('emails', () => {
  it('sends, reads, lists, shows events, and the email really goes out', async () => {
    const { id } = ok(await ks.emails.send({ from: 'Acme <receipts@acme.test>', to: ['ada@example.com'], subject: 'Receipt', html: '<p>Thanks</p>', tags: [{ name: 'kind', value: 'receipt' }] }));
    await helpers.drain();
    const email = ok(await ks.emails.get(id));
    expect(email).toMatchObject({ object: 'email', id, to: ['ada@example.com'], subject: 'Receipt', last_event: 'sent' });
    expect(h.smtp.messages.length).toBe(1);
    const events = ok(await ks.emails.events(id));
    expect(events.data.map((e) => e.type)).toContain('sent');
    const list = ok(await ks.emails.list({ limit: 5 }));
    expect(list.data[0].id).toBe(id);
  });

  it('an idempotency key returns the first email instead of sending twice', async () => {
    const p = { from: 'receipts@acme.test', to: 'bo@example.com', subject: 'Once', text: 'once' };
    const a = ok(await ks.emails.send(p, { idempotencyKey: 'order-42' }));
    const b = ok(await ks.emails.send(p, { idempotencyKey: 'order-42' }));
    expect(b.id).toBe(a.id);
  });

  it('schedules, reschedules and cancels', async () => {
    const { id } = ok(await ks.emails.send({ from: 'receipts@acme.test', to: 'cy@example.com', subject: 'Later', text: 'later', scheduled_at: 'in 1 hour' }));
    ok(await ks.emails.reschedule(id, new Date(Date.now() + 7200_000).toISOString()));
    ok(await ks.emails.cancel(id));
    expect(ok(await ks.emails.get(id)).last_event).toBe('canceled');
  });

  it('batch: strict fails as a whole, permissive lists the bad ones', async () => {
    const good = { from: 'receipts@acme.test', to: 'a@example.com', subject: 's', text: 't' };
    const strict = await ks.emails.batch([good, { ...good, to: 'nope' }]);
    expect(strict.error?.name).toBe('validation_error');
    const loose = ok(await ks.emails.batch([good, { ...good, to: 'nope' }], { validation: 'permissive' }));
    expect(loose.data.length).toBe(1);
    expect(loose.errors?.[0].index).toBe(1);
  });

  it('validation errors come back as values', async () => {
    const r = await ks.emails.send({ to: 'not-an-address', subject: 'x', html: 'x' });
    expect(r.data).toBeNull();
    expect(r.error).toMatchObject({ statusCode: 422, name: 'validation_error' });
  });
});

describe('app controls: API keys', () => {
  it('a sending_access key can send but not manage; a removed key stops working', async () => {
    const key = ok(await ks.apiKeys.create({ name: 'Checkout service', permission: 'sending_access' }));
    expect(key.token).toMatch(/^ks_live_/);
    const sender = new KorSend(key.token, { baseUrl, maxRetries: 0 });
    expect(sender.keyType).toBe('v2_key');
    ok(await sender.emails.send({ from: 'receipts@acme.test', to: 'a@example.com', subject: 's', text: 't' }));
    const denied = await sender.domains.list();
    expect(denied.error).toMatchObject({ statusCode: 401, name: 'restricted_api_key' });
    expect(ok(await ks.apiKeys.list()).data.map((k) => k.name)).toContain('Checkout service');
    ok(await ks.apiKeys.remove(key.id));
    expect((await sender.emails.send({ from: 'receipts@acme.test', to: 'a@example.com', subject: 's', text: 't' })).error?.name).toBe('invalid_api_key');
  });
});

describe('domains, BIMI and webhooks', () => {
  it('adds, verifies, updates and removes a domain', async () => {
    const d = ok(await ks.domains.create({ name: 'mail.acme.test' }));
    expect(d.records.length).toBeGreaterThan(0);
    for (const r of d.records) dns[r.name.endsWith('mail.acme.test') ? r.name : `${r.name}.mail.acme.test`] = [r.value];
    for (const r of d.records) dns[r.name] = [r.value];
    const v = ok(await ks.domains.verify(d.id));
    expect(['verified', 'pending', 'partially_verified']).toContain(v.status);
    expect(ok(await ks.domains.update(d.id, { open_tracking: true })).open_tracking).toBe(true);
    expect(ok(await ks.domains.get(d.id)).bimi).toBeDefined();
    const all: string[] = [];
    for await (const x of ks.domains.listAll()) all.push(x.name);
    expect(all).toContain('mail.acme.test');
    expect(ok(await ks.domains.remove(d.id)).deleted).toBe(true);
  });

  it('BIMI: checks DMARC, hosts a logo and returns the record', async () => {
    dns['_dmarc.brand.test'] = ['v=DMARC1; p=reject'];
    const check = ok(await ks.bimi.check('brand.test'));
    expect(check.dmarc.ready).toBe(true);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><title>Acme</title><rect width="100" height="100" fill="#0a0"/></svg>';
    const logo = ok(await ks.bimi.uploadLogo({ domain: 'brand.test', svg }));
    expect(logo.logo_url).toContain('/bimi/');
    expect(ok(await ks.bimi.get('brand.test')).id).toBe(logo.id);
  });

  it('delivers signed events that verifyWebhook accepts', async () => {
    const receiver = await helpers.startReceiver();
    try {
      const w = ok(await ks.webhooks.create({ endpoint: receiver.url, events: ['email.sent', 'contact.created'], description: 'test' }));
      expect(w.signing_secret).toMatch(/^whsec_/);
      ok(await ks.emails.send({ from: 'receipts@acme.test', to: 'hook@example.com', subject: 's', text: 't' }));
      await helpers.drain();
      const got = receiver.got.find((r: { body: string }) => JSON.parse(r.body).type === 'email.sent');
      const event = verifyWebhook({ payload: got.body, headers: got.headers, secret: w.signing_secret });
      expect(event.type).toBe('email.sent');
      const log = ok(await ks.webhooks.events(w.id));
      expect(log.data.length).toBeGreaterThan(0);
      ok(await ks.webhooks.replay(w.id, log.data[0].id));
      ok(await ks.webhooks.disable(w.id));
      expect(ok(await ks.webhooks.get(w.id)).status).toBe('disabled');
      const rotated = ok(await ks.webhooks.rotateSecret(w.id));
      expect(ok(await ks.webhooks.getSecret(w.id)).signing_secret).toBe(rotated.signing_secret);
      ok(await ks.webhooks.remove(w.id));
    } finally { await receiver.close(); }
  });
});

describe('suppressions, metrics, feedback', () => {
  it('works end to end', async () => {
    const s = ok(await ks.suppressions.create({ address: 'gone@example.com' }));
    expect(ok(await ks.suppressions.list({ channel: 'email' })).data.map((x) => x.address)).toContain('gone@example.com');
    ok(await ks.suppressions.remove(s.id));
    const { id } = ok(await ks.emails.send({ from: 'receipts@acme.test', to: 'fb@example.com', subject: 's', text: 't' }));
    await helpers.drain();
    expect(ok(await ks.feedback.create({ email_id: id, type: 'delivered' })).last_event).toBe('delivered');
    const m = ok(await ks.metrics.get({ from: new Date(Date.now() - 3600_000) }));
    expect(m.emails.events.sent).toBeGreaterThan(0);
  });
});

describe('templates (versions) and aliases', () => {
  it('create, edit draft, publish, list versions, render, send with a pinned version, duplicate, remove', async () => {
    const t = ok(await ks.templates.create({ name: 'Order shipped', subject: 'Shipped {{order}}', html: '<p>v1 {{order}}</p>' }));
    expect(t.published_version).toBeNull();
    ok(await ks.templates.publish(t.id, { note: 'first' }));
    ok(await ks.templates.update(t.slug, { html: '<p>v2 {{order}}</p>' }));
    const p2 = ok(await ks.templates.publish(t.slug, { note: 'second' }));
    expect(p2.published_version).toBe(2);
    const versions = ok(await ks.templates.versions(t.id));
    expect(versions.data.map((v) => [v.version, v.published])).toEqual([[2, true], [1, false]]);
    expect(ok(await ks.templates.render(t.id, { variables: { order: 'A1' }, version: 1 })).html).toContain('v1 A1');
    const { id } = ok(await ks.emails.send({ from: 'receipts@acme.test', to: 'tp@example.com', template: { id: t.slug, version: 1, variables: { order: 'B2' } } }));
    expect(ok(await ks.emails.get(id)).template).toMatchObject({ slug: t.slug, version: 1 });
    const copy = ok(await ks.templates.duplicate(t.id));
    ok(await ks.templates.remove(copy.id));
    ok(await ks.templates.remove(t.id));
  });

  it('lists, adds and removes sender aliases', async () => {
    expect(ok(await ks.aliases.list()).data.map((a) => a.name)).toContain('billing');
    const a = ok(await ks.aliases.create({ name: 'support', from_email: 'support@acme.test', from_name: 'Acme Support' }));
    expect(a.verified).toBe(false);
    ok(await ks.aliases.remove('support'));
  });
});

describe('messages, channels and phones', () => {
  it('connects the phone gateway, sends an SMS from a phone, and the phone reports back', async () => {
    const chans = ok(await ks.channels.list());
    expect(chans.providers.map((p) => p.id)).toContain('twilio');
    ok(await ks.channels.connect({ channel: 'sms', provider: 'device' }));
    const dev = ok(await ks.devices.create({ name: 'Shop phone', phone_number: '+2348011112222' }));
    const phone = new KorSendDevice(dev.token, { baseUrl, maxRetries: 0 });
    ok(await phone.heartbeat());
    const sent = ok(await ks.messages.send({ channel: 'sms', provider: 'device', to: '+2348012345678', text: 'Your code is 1234' }));
    const claimed = ok(await phone.claim({ limit: 5 }));
    expect(claimed.data.map((m) => m.id)).toContain(sent.id);
    ok(await phone.reportStatus(sent.id, { status: 'sent' }));
    ok(await phone.reportStatus(sent.id, { status: 'delivered' }));
    expect(ok(await ks.messages.get(sent.id)).status).toBe('delivered');
    expect(ok(await phone.inbound({ from: '+2348012345678', text: 'STOP' })).opted_out).toBe(true);
    expect(ok(await ks.messages.list({ channel: 'sms' })).data.length).toBeGreaterThan(0);
    ok(await ks.channels.disable('sms'));
    ok(await ks.devices.update(dev.id, { enabled: false }));
    ok(await ks.devices.remove(dev.id));
    ok(await ks.channels.disconnect('sms'));
  });
});

describe('contacts, segments, topics, properties, broadcasts', () => {
  it('full audience flow, pagination and a broadcast that sends', async () => {
    const prop = ok(await ks.contactProperties.create({ key: 'plan', type: 'string', fallback_value: 'free' }));
    const seg = ok(await ks.segments.create({ name: 'Customers' }));
    const topic = ok(await ks.topics.create({ name: 'Product news', default_subscription: 'opt_in' }));
    const c = ok(await ks.contacts.create({ email: 'ada@example.com', first_name: 'Ada', properties: { plan: 'pro' }, topics: [{ id: topic.id, subscription: 'opt_in' }] }));
    ok(await ks.contacts.addToSegment('ada@example.com', seg.id));
    expect(ok(await ks.contacts.update(c.id, { last_name: 'Lovelace' })).last_name).toBe('Lovelace');
    const imp = ok(await ks.contacts.import({ csv: 'email,first_name,plan\nbo@example.com,Bo,free\ncy@example.com,Cy,pro\nbad,X,\n', segment_id: seg.id }));
    expect(imp).toMatchObject({ created: 2, skipped: 1 });
    expect(ok(await ks.segments.get(seg.id)).contacts).toBe(3);

    const page = ok(await ks.contacts.list({ segment_id: seg.id, limit: 2 }));
    expect(page.has_more).toBe(true);
    const emails: string[] = [];
    for await (const x of ks.contacts.listAll({ segment_id: seg.id })) emails.push(x.email);
    expect(emails.sort()).toEqual(['ada@example.com', 'bo@example.com', 'cy@example.com']);

    const b = ok(await ks.broadcasts.create({ segment_id: seg.id, from: 'news@acme.test', subject: 'Hi {{first_name}}', html: '<p>News</p>', name: 'Jan news' }));
    expect(b.status).toBe('draft');
    ok(await ks.broadcasts.update(b.id, { subject: 'Hello {{first_name}}' }));
    ok(await ks.broadcasts.send(b.id));
    await helpers.drain(20);
    const recipients: string[] = [];
    for await (const r of ks.broadcasts.listAllRecipients(b.id)) recipients.push(r.to);
    expect(recipients.length).toBe(3);

    ok(await ks.contacts.removeFromSegment(c.id, seg.id));
    ok(await ks.contactProperties.update(prop.id, { fallback_value: 'starter' }));
    ok(await ks.topics.update(topic.id, { visibility: 'private' }));
    ok(await ks.contacts.remove('ada@example.com'));
    ok(await ks.topics.remove(topic.id));
    ok(await ks.contactProperties.remove(prop.id));
  });
});

describe('the frozen v1 client', () => {
  it('sends, previews, reads templates and logs with the app key', async () => {
    const v1 = ks.v1;
    expect(v1).toBeInstanceOf(KorSendV1);
    ok(await v1.send({ template_slug: 'welcome', recipient: 'old@example.com', data: { name: 'Ada' } }));
    expect(h.smtp.messages.length).toBe(1);
    const tpls = ok(await v1.templates.list()) as { slug: string }[];
    expect(tpls.map((t) => t.slug)).toContain('welcome');
    expect((ok(await v1.templates.versions('receipt')) as { versions: unknown[] }).versions.length).toBe(2);
    const prev = ok(await v1.preview({ template_slug: 'welcome', data: { name: 'Ada' } })) as { html: string };
    expect(prev.html).toContain('Hello Ada');
    expect(ok(await v1.logs.list({ limit: 5 }))).toBeDefined();
    expect((await new KorSendV1('wrong', { baseUrl, maxRetries: 0 }).send({ template_slug: 'welcome', recipient: 'x@example.com' })).error?.statusCode).toBe(401);
  });
});

describe('the account client (dashboard side)', () => {
  it('signs in, lists apps, switches the active app, manages apps and members', async () => {
    const login = ok(await KorSendAccount.login('owner@example.com', 'password123', { baseUrl, maxRetries: 0 }));
    const account = login.account;
    expect(ok(await account.me()).email).toBe('owner@example.com');
    const created = ok(await account.apps.create({ app_name: 'SDK made' }));
    expect(created.my_role).toBe('owner');
    const second = ok(await account.apps.create({ app_name: 'SDK second' }));
    const apps = ok(await account.apps.list());
    expect(apps.map((a) => a.app_name)).toEqual(expect.arrayContaining(['SDK made', 'SDK second']));
    expect(apps[0].my_permissions).toMatchObject({ can_manage: true });

    // Switching the active app: each client is bound to its own app.
    const first = ok(await account.switchApp(created._id));
    expect(account.activeAppId).toBe(created._id);
    ok(await first.contacts.create({ email: 'only-in-first@example.com' }));
    ok(await account.switchApp(second._id));
    expect(account.activeAppId).toBe(second._id);
    expect((await account.app.contacts.get('only-in-first@example.com')).error?.statusCode).toBe(404);
    expect(ok(await first.contacts.get('only-in-first@example.com')).email).toBe('only-in-first@example.com');
    expect((await account.switchApp(h.mainApp._id)).error?.statusCode).toBe(404); // not a member
    expect(account.activeAppId).toBe(second._id);

    ok(await account.apps.update(created._id, { app_url: 'https://sdk.test' }));
    const newKey = ok(await account.apps.regenerateKey(created._id));
    expect((await first.contacts.list()).error?.name).toBe('invalid_api_key'); // old key is dead
    expect(newKey.api_key).toBeTruthy();
    expect((ok(await account.apps.members.list(created._id)) as unknown[]).length).toBe(1);
    ok(await account.apps.remove(created._id));
    ok(await account.apps.remove(second._id));
    expect((await account.apps.get(created._id)).error?.statusCode).toBe(404);
    expect((await KorSendAccount.login('owner@example.com', 'wrong', { baseUrl, maxRetries: 0 })).error?.statusCode).toBe(401);
  });
});
