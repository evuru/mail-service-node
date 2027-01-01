import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startHarness, Harness } from '../helpers/harness';
import { drain, makeJobsDue, startReceiver } from '../helpers/v2';
import { rawHeader } from '../helpers/smtpSink';
import { Contact } from '../../src/models/Contact';
import { Template } from '../../src/models/Template';
import { parseCsv } from '../../src/v2/contacts/csv';

let h: Harness;
const auth = () => ({ Authorization: `Bearer ${h.key}` });

beforeAll(async () => { h = await startHarness(); });
afterAll(async () => { await h.stop(); });
beforeEach(async () => { await drain(); h.smtp.clear(); });

describe('parseCsv', () => {
  it('handles quotes, commas, newlines and a BOM', () => {
    expect(parseCsv('\uFEFFemail,name\r\n"a@b.co","Smith, ""Jo""\nJr"\n\nc@d.co,x')).toEqual([['email', 'name'], ['a@b.co', 'Smith, "Jo"\nJr'], ['c@d.co', 'x']]);
  });
});

describe('contacts, segments, topics and properties', () => {
  let segment: string; let topic: string;

  it('creates the building blocks', async () => {
    segment = (await request(h.app).post('/v2/segments').set(auth()).send({ name: 'Customers' }).expect(201)).body.id;
    topic = (await request(h.app).post('/v2/topics').set(auth()).send({ name: 'Product news', default_subscription: 'opt_in' }).expect(201)).body.id;
    await request(h.app).post('/v2/contact-properties').set(auth()).send({ key: 'city', type: 'string', fallback_value: 'your city' }).expect(201);
    await request(h.app).post('/v2/contact-properties').set(auth()).send({ key: 'orders', type: 'number' }).expect(201);
    expect((await request(h.app).post('/v2/contact-properties').set(auth()).send({ key: 'email', type: 'string' })).status).toBe(422);
  });

  it('creates, reads by id or email, updates and refuses unknown properties', async () => {
    const rx = await startReceiver();
    try {
      await request(h.app).post('/v2/webhooks').set(auth()).send({ endpoint: rx.url, events: ['contact.created', 'contact.updated', 'contact.deleted'] }).expect(201);
      const c = await request(h.app).post('/v2/contacts').set(auth()).send({ email: 'Ada@Example.com', first_name: 'Ada', properties: { city: 'Lagos' }, segment_ids: [segment] });
      expect(c.status).toBe(201);
      expect(c.body).toMatchObject({ email: 'ada@example.com', properties: { city: 'Lagos' }, segment_ids: [segment] });
      expect((await request(h.app).post('/v2/contacts').set(auth()).send({ email: 'ada@example.com' })).status).toBe(409);
      expect((await request(h.app).post('/v2/contacts').set(auth()).send({ email: 'x@example.com', properties: { shoe: 4 } })).status).toBe(422);
      expect((await request(h.app).post('/v2/contacts').set(auth()).send({ email: 'x@example.com', properties: { orders: 'many' } })).status).toBe(422);
      const byEmail = await request(h.app).get('/v2/contacts/ada@example.com').set(auth());
      expect(byEmail.body.id).toBe(c.body.id);
      const p = await request(h.app).patch(`/v2/contacts/${c.body.id}`).set(auth()).send({ properties: { orders: 3 }, last_name: 'Lovelace' });
      expect(p.body).toMatchObject({ last_name: 'Lovelace', properties: { city: 'Lagos', orders: 3 } });
      const tmp = await request(h.app).post('/v2/contacts').set(auth()).send({ email: 'tmp@example.com' });
      await request(h.app).delete(`/v2/contacts/${tmp.body.id}`).set(auth()).expect(200);
      await drain();
      expect(rx.got.map((g) => JSON.parse(g.body).type)).toEqual(['contact.created', 'contact.updated', 'contact.created', 'contact.deleted']);
      await request(h.app).get('/v2/webhooks').set(auth()).then(async (l) => {
        for (const w of l.body.data) await request(h.app).delete(`/v2/webhooks/${w.id}`).set(auth());
      });
    } finally { await rx.close(); }
  });

  it('imports a CSV, updating existing contacts and reporting bad rows', async () => {
    const csv = 'email,first_name,city,orders,colour\nada@example.com,Ada,Abuja,4,red\nbola@example.com,Bola,,2,\nnot-an-email,X,,,\ncee@example.com,Cee,Enugu,lots,\ndee@example.com,Dee,Kano,1,';
    const r = await request(h.app).post('/v2/contacts/imports').set(auth()).send({ csv, segment_id: segment });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ created: 2, updated: 1, skipped: 2, ignored_columns: ['colour'] });
    expect(r.body.errors.map((e: { row: number }) => e.row)).toEqual([4, 5]);
    const ada = await Contact.findOne({ email: 'ada@example.com' });
    expect(ada!.properties).toEqual({ city: 'Abuja', orders: 4 });
    const seg = await request(h.app).get(`/v2/segments/${segment}`).set(auth());
    expect(seg.body.contacts).toBe(3);
    const list = await request(h.app).get(`/v2/contacts?segment_id=${segment}`).set(auth());
    expect(list.body.data).toHaveLength(3);
  });

  it('sends a broadcast to subscribed contacts with personalisation and unsubscribe links', async () => {
    await request(h.app).patch('/v2/contacts/bola@example.com').set(auth()).send({ topics: [{ id: topic, subscription: 'opt_out' }] }).expect(200);
    await request(h.app).post('/v2/contacts').set(auth()).send({ email: 'gone@example.com', unsubscribed: true, segment_ids: [segment] }).expect(201);

    const b = await request(h.app).post('/v2/broadcasts').set(auth()).send({
      name: 'January news', segment_id: segment, topic_id: topic, from: 'Acme <news@acme.test>',
      subject: 'Hi {{first_name}}', html: '<p>News for {{properties.city}}. <a href="{{{unsubscribe_url}}}">Leave</a></p>',
    });
    expect(b.status).toBe(201);
    expect(b.body.status).toBe('draft');
    expect((await request(h.app).post('/v2/broadcasts').set(auth()).send({ segment_id: segment, from: 'a@acme.test', subject: '{{#if}}', html: 'x' })).status).toBe(422);

    await request(h.app).post(`/v2/broadcasts/${b.body.id}/send`).set(auth()).expect(200);
    await drain(); await drain();
    const sent = await request(h.app).get(`/v2/broadcasts/${b.body.id}`).set(auth());
    expect(sent.body).toMatchObject({ status: 'sent', stats: { recipients: 2, queued: 2, skipped: 0 } });
    const subjects = h.smtp.messages.map((m) => m.parsed.subject).sort();
    expect(subjects).toEqual(['Hi Ada', 'Hi Dee']); // Bola opted out of the topic, gone@ unsubscribed
    const ada = h.smtp.messages.find((m) => m.parsed.subject === 'Hi Ada')!;
    expect(ada.parsed.html).toContain('News for Abuja');
    const unsub = rawHeader(ada.parsed, 'list-unsubscribe')!.replace(/[<>]/g, '');
    expect(rawHeader(ada.parsed, 'list-unsubscribe-post')).toBe('List-Unsubscribe=One-Click');

    const recipients = await request(h.app).get(`/v2/broadcasts/${b.body.id}/recipients`).set(auth());
    expect(recipients.body.data.map((r: { to: string }) => r.to).sort()).toEqual(['ada@example.com', 'dee@example.com']);

    // GET only shows a button; POST (one-click) opts Ada out of the topic.
    const path = new URL(unsub).pathname;
    expect((await request(h.app).get(path)).text).toContain('Product news');
    expect((await Contact.findOne({ email: 'ada@example.com' }))!.topics).toEqual([]);
    await request(h.app).post(path).type('form').send('List-Unsubscribe=One-Click').expect(200);
    expect((await Contact.findOne({ email: 'ada@example.com' }))!.topics[0]).toMatchObject({ topic_id: topic, subscription: 'opt_out' });
    expect((await request(h.app).post(path.replace(/.$/, path.endsWith('a') ? 'b' : 'a'))).status).toBe(404);

    expect((await request(h.app).post(`/v2/broadcasts/${b.body.id}/send`).set(auth())).status).toBe(409);
  });

  it('schedules and cancels a broadcast, adding a footer link when the html has none', async () => {
    const b = await request(h.app).post('/v2/broadcasts').set(auth()).send({ segment_id: segment, from: 'news@acme.test', subject: 'Later', html: '<p>no link here</p>', send: true, scheduled_at: 'in 1 hour' });
    expect(b.body.status).toBe('scheduled');
    await request(h.app).post(`/v2/broadcasts/${b.body.id}/cancel`).set(auth()).expect(200);
    await makeJobsDue(); await drain();
    expect(h.smtp.messages).toHaveLength(0);

    const before = await request(h.app).get('/v2/broadcasts?limit=100').set(auth());
    const far = await request(h.app).post('/v2/broadcasts').set(auth()).send({ segment_id: segment, from: 'news@acme.test', subject: 'Too far', html: '<p>x</p>', send: true, scheduled_at: new Date(Date.now() + 40 * 86400_000).toISOString() });
    expect(far.status).toBe(422);
    expect((await request(h.app).get('/v2/broadcasts?limit=100').set(auth())).body.data.length).toBe(before.body.data.length);
    const now = await request(h.app).post('/v2/broadcasts').set(auth()).send({ segment_id: segment, from: 'news@acme.test', subject: 'Now', html: '<p>no link here</p>', send: true });
    await drain(); await drain();
    expect((await request(h.app).get(`/v2/broadcasts/${now.body.id}`).set(auth())).body.status).toBe('sent');
    expect(h.smtp.messages[0].parsed.html).toMatch(/href="http:\/\/korsend\.test\/u\/[^"]+"[^>]*>Unsubscribe<\/a>/);
  });
});

describe('v2 templates and aliases', () => {
  it('creates, edits, publishes, renders and sends a template', async () => {
    const t = await request(h.app).post('/v2/templates').set(auth()).send({ name: 'Order shipped', subject: 'Order {{id}} shipped', html: '<p>Hi {{name}}</p>' });
    expect(t.status).toBe(201);
    expect(t.body).toMatchObject({ slug: 'order-shipped', published_version: null });
    const p = await request(h.app).post(`/v2/templates/${t.body.id}/publish`).set(auth());
    expect(p.body.published_version).toBe(1);
    await request(h.app).patch('/v2/templates/order-shipped').set(auth()).send({ html: '<p>Hello {{name}}</p>' }).expect(200);
    // Draft edits do not change what sends use until published.
    const r1 = await request(h.app).post(`/v2/templates/${t.body.id}/render`).set(auth()).send({ variables: { name: 'Ada', id: 7 } });
    expect(r1.body).toMatchObject({ version: 1, subject: 'Order 7 shipped' });
    expect(r1.body.html).toContain('Hi Ada');
    await request(h.app).post(`/v2/templates/${t.body.id}/publish`).set(auth()).expect(200);
    const v = await request(h.app).get(`/v2/templates/${t.body.id}/versions`).set(auth());
    expect(v.body.data.map((x: { version: number; published: boolean }) => [x.version, x.published])).toEqual([[2, true], [1, false]]);

    // v1 sees the same template.
    const v1 = await request(h.app).post('/v1/send').set('X-API-KEY', h.key).send({ template_slug: 'order-shipped', recipient: 'a@example.com', data: { name: 'Bo', id: 9 } });
    expect(v1.body.success).toBe(true);
    expect(h.smtp.messages[0].parsed.html).toContain('Hello Bo');

    const d = await request(h.app).post(`/v2/templates/${t.body.id}/duplicate`).set(auth());
    expect(d.body.slug).toBe('order-shipped-copy');
    await request(h.app).delete(`/v2/templates/${d.body.id}`).set(auth()).expect(200);
    expect(await Template.exists({ _id: d.body.id })).toBeNull();
  });

  it('lists global templates but will not edit them', async () => {
    const l = await request(h.app).get('/v2/templates?limit=100').set(auth());
    expect(l.body.data.find((x: { slug: string }) => x.slug === 'global-hello')).toMatchObject({ global: true });
    expect((await request(h.app).patch('/v2/templates/global-hello').set(auth()).send({ name: 'mine' })).status).toBe(404);
    expect((await request(h.app).get('/v2/templates/other-only').set(auth())).status).toBe(404);
  });

  it('manages sender aliases with an API key', async () => {
    const l = await request(h.app).get('/v2/aliases').set(auth());
    expect(l.body.data.map((a: { name: string }) => a.name)).toEqual(['billing', 'pending', 'expired']);
    expect(JSON.stringify(l.body)).not.toContain('tok-pending');
    const c = await request(h.app).post('/v2/aliases').set(auth()).send({ name: 'Support', from_email: 'support@acme.test', from_name: 'Acme Support' });
    expect(c.status).toBe(201);
    expect(c.body).toMatchObject({ name: 'support', verified: false });
    expect((await request(h.app).post('/v2/aliases').set(auth()).send({ name: 'support', from_email: 'x@acme.test' })).status).toBe(409);
    expect((await request(h.app).post('/v2/aliases/billing/verify').set(auth())).status).toBe(409);
    await request(h.app).delete('/v2/aliases/support').set(auth()).expect(200);
  });
});
