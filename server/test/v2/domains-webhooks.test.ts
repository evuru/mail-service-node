import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startHarness, Harness } from '../helpers/harness';
import { drain, makeJobsDue, startReceiver, fakeDns } from '../helpers/v2';
import { verifyWebhook } from '../../src/v2/webhooks/signing';
import { Email } from '../../src/models/Email';
import { Domain } from '../../src/models/Domain';
import { WebhookDelivery } from '../../src/models/Webhook';
import { rawHeader } from '../helpers/smtpSink';

let h: Harness;
const dns: Record<string, string[]> = {};
const resolver = fakeDns(dns);
const auth = () => ({ Authorization: `Bearer ${h.key}` });

beforeAll(async () => { h = await startHarness({ resolveTxt: (host) => resolver(host) }); });
afterAll(async () => { await h.stop(); });
beforeEach(async () => { await drain(); h.smtp.clear(); });

describe('domains and DKIM', () => {
  let domainId: string;

  it('adds a domain with DKIM, SPF and DMARC records', async () => {
    const r = await request(h.app).post('/v2/domains').set(auth()).send({ name: 'Acme.test' });
    expect(r.status).toBe(201);
    domainId = r.body.id;
    expect(r.body).toMatchObject({ object: 'domain', name: 'acme.test', status: 'not_started' });
    const dkim = r.body.records.find((x: { record: string }) => x.record === 'DKIM');
    expect(dkim).toMatchObject({ name: 'korsend._domainkey.acme.test', type: 'TXT', required: true });
    expect(dkim.value).toMatch(/^v=DKIM1; k=rsa; p=[A-Za-z0-9+/=]{300,}$/);
    expect(r.body.records.find((x: { record: string }) => x.record === 'DMARC').name).toBe('_dmarc.acme.test');
    expect(JSON.stringify(r.body)).not.toMatch(/PRIVATE KEY/);
    expect((await Domain.findById(domainId))!.dkim_private_key).toMatch(/^v1:/); // stored sealed
    expect((await request(h.app).post('/v2/domains').set(auth()).send({ name: 'acme.test' })).status).toBe(409);
    expect((await request(h.app).post('/v2/domains').set(auth()).send({ name: 'not a domain' })).status).toBe(422);
  });

  it('stays pending until the DKIM record is published, then verifies', async () => {
    const pending = await request(h.app).post(`/v2/domains/${domainId}/verify`).set(auth());
    expect(pending.body.status).toBe('pending');
    const d = await Domain.findById(domainId);
    dns['korsend._domainkey.acme.test'] = [d!.records[0].value];
    dns['_dmarc.acme.test'] = ['v=DMARC1; p=none'];
    const ok = await request(h.app).post(`/v2/domains/${domainId}/verify`).set(auth());
    expect(ok.body.status).toBe('verified');
    expect(ok.body.records.find((x: { record: string }) => x.record === 'DMARC').status).toBe('verified');
  });

  it('signs mail from a verified domain with DKIM', async () => {
    const r = await request(h.app).post('/v2/emails').set(auth()).send({ from: 'hello@acme.test', to: 'a@example.com', subject: 'signed', html: '<p>s</p>' });
    await drain();
    const m = h.smtp.messages.find((x) => x.parsed.subject === 'signed')!;
    const sig = rawHeader(m.parsed, 'dkim-signature')!;
    expect(sig).toMatch(/d=acme\.test/);
    expect(sig).toMatch(/s=korsend/);
    // Mail from a domain that is not verified is sent without a signature.
    await request(h.app).post('/v2/emails').set(auth()).send({ from: 'hi@unverified.test', to: 'a@example.com', subject: 'plain', html: 'p' });
    await drain();
    expect(rawHeader(h.smtp.messages.find((x) => x.parsed.subject === 'plain')!.parsed, 'dkim-signature')).toBeUndefined();
    expect(r.status).toBe(200);
  });

  it('limits a sending key to one domain', async () => {
    const k = await request(h.app).post('/v2/api-keys').set(auth()).send({ name: 'acme only', permission: 'sending_access', domain_id: domainId });
    expect(k.status).toBe(201);
    const ok = await request(h.app).post('/v2/emails').set('Authorization', `Bearer ${k.body.token}`).send({ from: 'x@acme.test', to: 'a@example.com', subject: 's', html: 'h' });
    expect(ok.status).toBe(200);
    const no = await request(h.app).post('/v2/emails').set('Authorization', `Bearer ${k.body.token}`).send({ from: 'x@elsewhere.test', to: 'a@example.com', subject: 's', html: 'h' });
    expect(no.status).toBe(403);
    expect(no.body.name).toBe('restricted_api_key');
    expect((await request(h.app).delete(`/v2/domains/${domainId}`).set(auth())).status).toBe(409);
    await request(h.app).delete(`/v2/api-keys/${k.body.id}`).set(auth()).expect(200);
  });

  it('tracks opens and clicks when the domain turns them on', async () => {
    const p = await request(h.app).patch(`/v2/domains/${domainId}`).set(auth()).send({ open_tracking: true, click_tracking: true });
    expect(p.body).toMatchObject({ open_tracking: true, click_tracking: true });
    const r = await request(h.app).post('/v2/emails').set(auth()).send({
      from: 'hello@acme.test', to: 'a@example.com', subject: 'tracked',
      html: '<html><body><a href="https://kornekt.com/x?a=1&amp;b=2">Go</a></body></html>',
    });
    await drain();
    const html = h.smtp.messages.find((x) => x.parsed.subject === 'tracked')!.parsed.html as string;
    const pixel = html.match(/src="http:\/\/korsend\.test(\/t\/o\/[^"]+)"/)![1];
    const link = html.match(/href="http:\/\/korsend\.test(\/t\/c\/[^"]+)"/)![1].replace(/&amp;/g, '&');

    const o = await request(h.app).get(pixel);
    expect(o.status).toBe(200);
    expect(o.headers['content-type']).toBe('image/gif');
    const c = await request(h.app).get(link);
    expect(c.status).toBe(302);
    expect(c.headers.location).toBe('https://kornekt.com/x?a=1&b=2');
    // A changed target is refused, so the redirect cannot be abused.
    const forged = await request(h.app).get(link.replace(encodeURIComponent('https://kornekt.com/x?a=1&b=2'), encodeURIComponent('https://evil.test')));
    expect(forged.status).toBe(404);

    await new Promise((res) => setTimeout(res, 100));
    const events = await request(h.app).get(`/v2/emails/${r.body.id}/events`).set(auth());
    expect(events.body.data.map((e: { type: string }) => e.type)).toEqual(['sent', 'opened', 'clicked']);
    expect((await Email.findById(r.body.id))!.last_event).toBe('clicked');
  });
});

describe('webhooks', () => {
  it('refuses unknown events and bad endpoints', async () => {
    expect((await request(h.app).post('/v2/webhooks').set(auth()).send({ endpoint: 'https://x.test/h', events: ['email.nope'] })).status).toBe(422);
    expect((await request(h.app).post('/v2/webhooks').set(auth()).send({ endpoint: 'ftp://x.test', events: ['email.sent'] })).status).toBe(422);
  });

  it('delivers signed events, retries on failure, and replays', async () => {
    let code = 500;
    const rx = await startReceiver(() => code);
    try {
      const w = await request(h.app).post('/v2/webhooks').set(auth()).send({ endpoint: `${rx.url}/hook`, events: ['email.sent', 'email.bounced', 'email.suppressed'] });
      expect(w.status).toBe(201);
      expect(w.body.signing_secret).toMatch(/^whsec_/);
      const secret = w.body.signing_secret;

      const e = await request(h.app).post('/v2/emails').set(auth()).send({ to: 'web@example.com', subject: 'hooked', html: 'h', tags: [{ name: 'k', value: 'v' }] });
      await drain();
      expect(rx.got).toHaveLength(1); // first try answered 500
      let log = await request(h.app).get(`/v2/webhooks/${w.body.id}/events`).set(auth());
      expect(log.body.data[0]).toMatchObject({ type: 'email.sent', status: 'pending', attempts: 1, response_status: 500 });

      code = 200;
      await makeJobsDue();
      await drain();
      expect(rx.got).toHaveLength(2);
      const last = rx.got[1];
      expect(verifyWebhook(secret, last.headers as Record<string, string>, last.body)).toBe(true);
      expect(verifyWebhook(secret, last.headers as Record<string, string>, last.body.replace('hooked', 'h0oked'))).toBe(false);
      expect(rx.got[0].headers['webhook-id']).toBe(last.headers['webhook-id']); // same event id on retry
      const payload = JSON.parse(last.body);
      expect(payload).toMatchObject({ type: 'email.sent', data: { email_id: e.body.id, subject: 'hooked', tags: { k: 'v' } } });

      log = await request(h.app).get(`/v2/webhooks/${w.body.id}/events`).set(auth());
      expect(log.body.data[0]).toMatchObject({ status: 'succeeded', attempts: 2 });

      const rp = await request(h.app).post(`/v2/webhooks/${w.body.id}/events/${log.body.data[0].id}/replay`).set(auth());
      expect(rp.status).toBe(202);
      await drain();
      expect(rx.got).toHaveLength(3);
      expect(rx.got[2].headers['webhook-id']).toBe(last.headers['webhook-id']);

      const rot = await request(h.app).post(`/v2/webhooks/${w.body.id}/signing-secret/rotate`).set(auth());
      expect(rot.body.signing_secret).not.toBe(secret);

      // Bounce reported by the app's SMTP provider: event, suppression, next send suppressed.
      const fb = await request(h.app).post('/v2/feedback').set(auth()).send({ email_id: e.body.id, type: 'bounced', message: '550 no such user' });
      expect(fb.status).toBe(202);
      const again = await request(h.app).post('/v2/emails').set(auth()).send({ to: 'web@example.com', subject: 'again', html: 'h' });
      await drain();
      expect((await Email.findById(again.body.id))!.last_event).toBe('suppressed');
      const types = rx.got.slice(3).map((g) => JSON.parse(g.body).type);
      expect(types).toEqual(['email.bounced', 'email.suppressed']);
      const sup = await request(h.app).get('/v2/suppressions').set(auth());
      expect(sup.body.data.find((s: { address: string }) => s.address === 'web@example.com')).toMatchObject({ reason: 'bounce', source: e.body.id });

      // Disabled webhooks get nothing.
      await request(h.app).patch(`/v2/webhooks/${w.body.id}`).set(auth()).send({ status: 'disabled' }).expect(200);
      const before = rx.got.length;
      await request(h.app).post('/v2/emails').set(auth()).send({ to: 'z@example.com', subject: 'quiet', html: 'h' });
      await drain();
      expect(rx.got.length).toBe(before);
      await request(h.app).delete(`/v2/webhooks/${w.body.id}`).set(auth()).expect(200);
      expect(await WebhookDelivery.countDocuments({ webhook_id: w.body.id })).toBe(0);
    } finally {
      await rx.close();
    }
  });

  it('feedback matches by SMTP message id too', async () => {
    const e = await request(h.app).post('/v2/emails').set(auth()).send({ to: 'm@example.com', subject: 'mid', html: 'h' });
    await drain();
    const mid = (await Email.findById(e.body.id))!.message_id!;
    const fb = await request(h.app).post('/v2/feedback').set(auth()).send({ message_id: mid.replace(/[<>]/g, ''), type: 'delivered' });
    expect(fb.status).toBe(202);
    expect(fb.body.last_event).toBe('delivered');
    expect((await request(h.app).post('/v2/feedback').set(auth()).send({ email_id: e.body.id, type: 'opened' })).status).toBe(422);
  });
});

describe('verifyWebhook', () => {
  it('rejects old timestamps', () => {
    expect(verifyWebhook('whsec_dGVzdA==', { 'webhook-id': 'e', 'webhook-timestamp': '1000', 'webhook-signature': 'v1,x' }, '{}', 300, 5000)).toBe(false);
  });
});

describe('metrics', () => {
  it('counts events and rates for the range', async () => {
    const r = await request(h.app).get('/v2/metrics').set(auth());
    expect(r.status).toBe(200);
    expect(r.body.object).toBe('metrics');
    expect(r.body.emails.events.sent).toBeGreaterThan(3);
    expect(r.body.emails.rates.click_rate).toBeGreaterThan(0);
    expect(r.body.emails.daily.length).toBeGreaterThan(0);
    expect((await request(h.app).get('/v2/metrics?from=nope').set(auth())).status).toBe(422);
  });
});
