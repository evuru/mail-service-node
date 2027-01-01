import { Router, Request } from 'express';
import { Contact, IContact, Segment, ISegment, Topic, ITopic, ContactProperty, IContactProperty } from '../../models/Contact';
import { wrap, str, bool, obj, iso, isEmail } from '../http';
import { listPage } from '../list';
import { notFound, validation, V2Error } from '../errors';
import { emitEvent } from '../webhooks/events';
import { serializeContact } from '../contacts/serialize';
import { parseCsv } from '../contacts/csv';
import { isE164 } from '../../channels/types';

function phoneOf(v: unknown): string | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  if (typeof v !== 'string' || !isE164(v)) throw validation('phone must be in E.164 format, e.g. +2348012345678');
  return v;
}
function telegramOf(v: unknown): string | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  if (typeof v !== 'string' || !/^-?\d{5,20}$|^@[A-Za-z0-9_]{5,32}$/.test(v)) throw validation('telegram must be a chat id or @username');
  return v;
}

const KEY_RE = /^[a-z][a-z0-9_]{0,49}$/;
const MAX_IMPORT_ROWS = 10_000;

async function checkProperties(appId: string, v: unknown): Promise<Record<string, string | number>> {
  const props = obj(v, 'properties') ?? {};
  if (Object.keys(props).length === 0) return {};
  const defs = await ContactProperty.find({ app_id: appId, key: { $in: Object.keys(props) } }).lean();
  const byKey = new Map(defs.map((d) => [d.key, d]));
  const out: Record<string, string | number> = {};
  for (const [k, val] of Object.entries(props)) {
    const def = byKey.get(k);
    if (!def) throw validation(`properties.${k} is not a contact property. Create it with POST /v2/contact-properties first.`);
    if (def.type === 'number' && typeof val !== 'number') throw validation(`properties.${k} must be a number`);
    if (def.type === 'string' && typeof val !== 'string') throw validation(`properties.${k} must be a string`);
    out[k] = val as string | number;
  }
  return out;
}

async function checkSegments(appId: string, v: unknown): Promise<string[] | undefined> {
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) throw validation('segment_ids must be a list of segment ids');
  const found = await Segment.countDocuments({ app_id: appId, _id: { $in: v } });
  if (found !== new Set(v).size) throw validation('segment_ids has an id that is not a segment of this app');
  return [...new Set(v as string[])];
}

async function checkTopics(appId: string, v: unknown) {
  if (v === undefined) return undefined;
  if (!Array.isArray(v)) throw validation('topics must be a list of { id, subscription }');
  const list = v.map((t) => {
    if (typeof t?.id !== 'string' || !['opt_in', 'opt_out'].includes(t?.subscription)) throw validation('each topic needs id and subscription (opt_in or opt_out)');
    return { topic_id: t.id as string, subscription: t.subscription as 'opt_in' | 'opt_out' };
  });
  const found = await Topic.countDocuments({ app_id: appId, _id: { $in: list.map((t) => t.topic_id) } });
  if (found !== new Set(list.map((t) => t.topic_id)).size) throw validation('topics has an id that is not a topic of this app');
  return list;
}

/** Finds a contact by id or by email. */
async function findContact(req: Request): Promise<IContact> {
  const id = req.params.id;
  const c = await Contact.findOne({ app_id: req.emailApp!._id, ...(id.includes('@') ? { email: id.toLowerCase() } : { _id: id }) });
  if (!c) throw notFound('Contact');
  return c;
}

/** /v2/contacts, imports and the contact's segments. */
export function contactsRouter(): Router {
  const r = Router();

  r.get('/', wrap(async (req, res) => {
    const filter: Record<string, unknown> = { app_id: req.emailApp!._id };
    if (typeof req.query.segment_id === 'string') filter.segment_ids = req.query.segment_id;
    if (typeof req.query.email === 'string') filter.email = req.query.email.toLowerCase();
    res.json(await listPage(Contact, req, filter, serializeContact));
  }));

  r.post('/', wrap(async (req, res) => {
    const appId = req.emailApp!._id;
    const b = req.body ?? {};
    const email = str(b.email, 'email', { required: true, max: 320 })!.trim().toLowerCase();
    if (!isEmail(email)) throw validation('email must be an email address');
    if (await Contact.exists({ app_id: appId, email })) throw new V2Error(409, 'conflict', 'A contact with this email already exists. Use PATCH to change it.');
    const c = await Contact.create({
      app_id: appId, email,
      first_name: str(b.first_name, 'first_name', { max: 100 }) ?? null,
      last_name: str(b.last_name, 'last_name', { max: 100 }) ?? null,
      phone: phoneOf(b.phone) ?? null,
      telegram: telegramOf(b.telegram) ?? null,
      unsubscribed: bool(b.unsubscribed, 'unsubscribed') ?? false,
      properties: await checkProperties(appId, b.properties),
      segment_ids: (await checkSegments(appId, b.segment_ids)) ?? [],
      topics: (await checkTopics(appId, b.topics)) ?? [],
    });
    await emitEvent(appId, 'contact.created', serializeContact(c));
    res.status(201).json(serializeContact(c));
  }));

  // CSV import: a header row with email (required), first_name, last_name, unsubscribed,
  // and any contact property keys. Existing contacts (same email) are updated.
  r.post('/imports', wrap(async (req, res) => {
    const appId = req.emailApp!._id;
    const csv = str(req.body?.csv, 'csv', { required: true, max: 5 * 1024 * 1024 })!;
    const segments = (await checkSegments(appId, req.body?.segment_id ? [req.body.segment_id] : undefined)) ?? [];
    const rows = parseCsv(csv);
    if (rows.length < 2) throw validation('csv needs a header row and at least one contact');
    if (rows.length - 1 > MAX_IMPORT_ROWS) throw validation(`csv can hold at most ${MAX_IMPORT_ROWS} contacts per import`);
    const header = rows[0].map((h) => h.trim().toLowerCase());
    const emailCol = header.indexOf('email');
    if (emailCol < 0) throw validation('csv needs an email column');
    const defs = new Map((await ContactProperty.find({ app_id: appId }).lean()).map((d) => [d.key, d]));
    const unknown = header.filter((h) => h && !['email', 'first_name', 'last_name', 'unsubscribed', 'phone', 'telegram'].includes(h) && !defs.has(h));

    let created = 0; let updated = 0;
    const errors: { row: number; message: string }[] = [];
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const email = (row[emailCol] ?? '').trim().toLowerCase();
      if (!isEmail(email)) { errors.push({ row: i + 1, message: `"${email}" is not an email address` }); continue; }
      const set: Record<string, unknown> = {};
      let bad: string | null = null;
      header.forEach((h, col) => {
        const val = (row[col] ?? '').trim();
        if (col === emailCol || val === '') return;
        if (h === 'first_name' || h === 'last_name') set[h] = val.slice(0, 100);
        else if (h === 'unsubscribed') set.unsubscribed = /^(true|yes|1)$/i.test(val);
        else if (h === 'phone') { if (isE164(val)) set.phone = val; else bad = 'phone must be in E.164 format'; }
        else if (h === 'telegram') set.telegram = val;
        else if (defs.has(h)) {
          if (defs.get(h)!.type === 'number') {
            const n = Number(val);
            if (Number.isNaN(n)) bad = `${h} must be a number`; else set[`properties.${h}`] = n;
          } else set[`properties.${h}`] = val;
        }
      });
      if (bad) { errors.push({ row: i + 1, message: bad }); continue; }
      const r0 = await Contact.updateOne(
        { app_id: appId, email },
        { $set: set, ...(segments.length ? { $addToSet: { segment_ids: { $each: segments } } } : {}), $setOnInsert: { app_id: appId, email } },
        { upsert: true },
      );
      if (r0.upsertedCount) created++; else updated++;
    }
    res.json({ object: 'contact_import', created, updated, skipped: errors.length, errors: errors.slice(0, 100), ignored_columns: unknown });
  }));

  r.get('/:id', wrap(async (req, res) => res.json(serializeContact(await findContact(req)))));

  r.patch('/:id', wrap(async (req, res) => {
    const c = await findContact(req);
    const b = req.body ?? {};
    if (b.first_name !== undefined) c.first_name = str(b.first_name, 'first_name', { max: 100 }) ?? null;
    if (b.last_name !== undefined) c.last_name = str(b.last_name, 'last_name', { max: 100 }) ?? null;
    if (b.unsubscribed !== undefined) c.unsubscribed = bool(b.unsubscribed, 'unsubscribed')!;
    if (b.phone !== undefined) c.phone = phoneOf(b.phone) ?? null;
    if (b.telegram !== undefined) c.telegram = telegramOf(b.telegram) ?? null;
    if (b.properties !== undefined) c.properties = { ...c.properties, ...(await checkProperties(c.app_id, b.properties)) };
    const segs = await checkSegments(c.app_id, b.segment_ids);
    if (segs) c.segment_ids = segs;
    const topics = await checkTopics(c.app_id, b.topics);
    if (topics) {
      const others = c.topics.filter((t) => !topics.some((n) => n.topic_id === t.topic_id));
      c.topics = [...others, ...topics];
    }
    c.markModified('properties');
    await c.save();
    await emitEvent(c.app_id, 'contact.updated', serializeContact(c));
    res.json(serializeContact(c));
  }));

  r.delete('/:id', wrap(async (req, res) => {
    const c = await findContact(req);
    await c.deleteOne();
    await emitEvent(c.app_id, 'contact.deleted', { id: c._id, email: c.email });
    res.json({ object: 'contact', id: c._id, deleted: true });
  }));

  r.post('/:id/segments/:segmentId', wrap(async (req, res) => {
    const c = await findContact(req);
    await checkSegments(c.app_id, [req.params.segmentId]);
    if (!c.segment_ids.includes(req.params.segmentId)) { c.segment_ids.push(req.params.segmentId); await c.save(); }
    res.json(serializeContact(c));
  }));
  r.delete('/:id/segments/:segmentId', wrap(async (req, res) => {
    const c = await findContact(req);
    c.segment_ids = c.segment_ids.filter((s) => s !== req.params.segmentId);
    await c.save();
    res.json(serializeContact(c));
  }));

  return r;
}

const serializeSegment = (s: ISegment, count?: number) => ({ object: 'segment', id: s._id, name: s.name, created_at: iso(s.created_at), ...(count !== undefined ? { contacts: count } : {}) });

export function segmentsRouter(): Router {
  const r = Router();
  r.get('/', wrap(async (req, res) => res.json(await listPage(Segment, req, { app_id: req.emailApp!._id }, (s) => serializeSegment(s)))));
  r.post('/', wrap(async (req, res) => {
    const s = await Segment.create({ app_id: req.emailApp!._id, name: str(req.body?.name, 'name', { required: true, max: 100 }) });
    res.status(201).json(serializeSegment(s, 0));
  }));
  r.get('/:id', wrap(async (req, res) => {
    const s = await Segment.findOne({ _id: req.params.id, app_id: req.emailApp!._id });
    if (!s) throw notFound('Segment');
    res.json(serializeSegment(s, await Contact.countDocuments({ app_id: s.app_id, segment_ids: s._id })));
  }));
  r.delete('/:id', wrap(async (req, res) => {
    const s = await Segment.findOneAndDelete({ _id: req.params.id, app_id: req.emailApp!._id });
    if (!s) throw notFound('Segment');
    await Contact.updateMany({ app_id: s.app_id, segment_ids: s._id }, { $pull: { segment_ids: s._id } });
    res.json({ object: 'segment', id: s._id, deleted: true });
  }));
  return r;
}

const serializeTopic = (t: ITopic) => ({
  object: 'topic', id: t._id, name: t.name, description: t.description,
  default_subscription: t.default_subscription, visibility: t.visibility, created_at: iso(t.created_at),
});

export function topicsRouter(): Router {
  const r = Router();
  const parse = (b: Record<string, unknown>, t: Partial<ITopic>) => {
    if (b.name !== undefined) t.name = str(b.name, 'name', { required: true, max: 100 });
    if (b.description !== undefined) t.description = str(b.description, 'description', { max: 500 }) ?? '';
    if (b.default_subscription !== undefined) {
      if (!['opt_in', 'opt_out'].includes(b.default_subscription as string)) throw validation('default_subscription must be opt_in or opt_out');
      t.default_subscription = b.default_subscription as 'opt_in' | 'opt_out';
    }
    if (b.visibility !== undefined) {
      if (!['public', 'private'].includes(b.visibility as string)) throw validation('visibility must be public or private');
      t.visibility = b.visibility as 'public' | 'private';
    }
    return t;
  };
  const own = async (req: Request) => {
    const t = await Topic.findOne({ _id: req.params.id, app_id: req.emailApp!._id });
    if (!t) throw notFound('Topic');
    return t;
  };
  r.get('/', wrap(async (req, res) => res.json(await listPage(Topic, req, { app_id: req.emailApp!._id }, serializeTopic))));
  r.post('/', wrap(async (req, res) => {
    if (!req.body?.name) throw validation('name is required');
    const t = await Topic.create({ app_id: req.emailApp!._id, ...parse(req.body, {}) });
    res.status(201).json(serializeTopic(t));
  }));
  r.get('/:id', wrap(async (req, res) => res.json(serializeTopic(await own(req)))));
  r.patch('/:id', wrap(async (req, res) => {
    const t = await own(req);
    parse(req.body ?? {}, t);
    await t.save();
    res.json(serializeTopic(t));
  }));
  r.delete('/:id', wrap(async (req, res) => {
    const t = await own(req);
    await t.deleteOne();
    await Contact.updateMany({ app_id: t.app_id }, { $pull: { topics: { topic_id: t._id } } });
    res.json({ object: 'topic', id: t._id, deleted: true });
  }));
  return r;
}

const serializeProperty = (p: IContactProperty) => ({ object: 'contact_property', id: p._id, key: p.key, type: p.type, fallback_value: p.fallback_value, created_at: iso(p.created_at) });

export function contactPropertiesRouter(): Router {
  const r = Router();
  const fallback = (type: string, v: unknown) => {
    if (v === undefined || v === null) return null;
    if (type === 'number' && typeof v !== 'number') throw validation('fallback_value must be a number');
    if (type === 'string' && typeof v !== 'string') throw validation('fallback_value must be a string');
    return v as string | number;
  };
  r.get('/', wrap(async (req, res) => res.json(await listPage(ContactProperty, req, { app_id: req.emailApp!._id }, serializeProperty))));
  r.post('/', wrap(async (req, res) => {
    const key = str(req.body?.key, 'key', { required: true, max: 50 })!;
    if (!KEY_RE.test(key) || ['email', 'first_name', 'last_name', 'unsubscribed', 'phone', 'telegram'].includes(key)) throw validation('key must start with a letter and use lower-case letters, numbers and _ (and not be a built-in field)');
    const type = req.body?.type;
    if (!['string', 'number'].includes(type)) throw validation('type must be string or number');
    if (await ContactProperty.exists({ app_id: req.emailApp!._id, key })) throw new V2Error(409, 'conflict', `Property "${key}" already exists.`);
    const p = await ContactProperty.create({ app_id: req.emailApp!._id, key, type, fallback_value: fallback(type, req.body?.fallback_value) });
    res.status(201).json(serializeProperty(p));
  }));
  r.patch('/:id', wrap(async (req, res) => {
    const p = await ContactProperty.findOne({ _id: req.params.id, app_id: req.emailApp!._id });
    if (!p) throw notFound('Contact property');
    p.fallback_value = fallback(p.type, req.body?.fallback_value);
    await p.save();
    res.json(serializeProperty(p));
  }));
  r.delete('/:id', wrap(async (req, res) => {
    const p = await ContactProperty.findOneAndDelete({ _id: req.params.id, app_id: req.emailApp!._id });
    if (!p) throw notFound('Contact property');
    await Contact.updateMany({ app_id: p.app_id }, { $unset: { [`properties.${p.key}`]: 1 } });
    res.json({ object: 'contact_property', id: p._id, deleted: true });
  }));
  return r;
}
