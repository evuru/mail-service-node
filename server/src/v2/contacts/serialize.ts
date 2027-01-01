import type { IContact } from '../../models/Contact';
import { iso } from '../http';

export const serializeContact = (c: IContact) => ({
  object: 'contact', id: c._id, email: c.email, first_name: c.first_name, last_name: c.last_name, phone: c.phone ?? null, telegram: c.telegram ?? null,
  unsubscribed: c.unsubscribed, properties: c.properties ?? {}, segment_ids: c.segment_ids,
  topics: c.topics.map((t) => ({ id: t.topic_id, subscription: t.subscription })),
  created_at: iso(c.created_at), updated_at: iso(c.updated_at),
});
