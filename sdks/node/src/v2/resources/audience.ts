import { Resource, enc } from './base.ts';
import { paginate, type List, type ListParams } from '../../core/pagination.ts';
import type {
  Broadcast, BroadcastRecipient, Contact, ContactImport, ContactImportParams, ContactProperty, CreateBroadcastParams,
  CreateContactParams, CreateContactPropertyParams, CreateTopicParams, Deleted, Segment, Topic, UpdateBroadcastParams,
  UpdateContactParams,
} from '../types.ts';

type ContactFilter = { segment_id?: string; email?: string };

/** /v2/contacts. Any method that takes an id also takes the contact's email. */
export class Contacts extends Resource {
  create(params: CreateContactParams) { return this.http.post<Contact>('/contacts', params); }
  list(params: ListParams & ContactFilter = {}) { return this.http.get<List<Contact>>('/contacts', { query: { ...params } }); }
  listAll(params: ContactFilter = {}) { return paginate<Contact>(this.http, '/contacts', { ...params }); }
  get(idOrEmail: string) { return this.http.get<Contact>(`/contacts/${enc(idOrEmail)}`); }
  update(idOrEmail: string, params: UpdateContactParams) { return this.http.patch<Contact>(`/contacts/${enc(idOrEmail)}`, params); }
  remove(idOrEmail: string) { return this.http.delete<Deleted<'contact'>>(`/contacts/${enc(idOrEmail)}`); }
  /** Adds or updates up to 10,000 contacts from CSV text. */
  import(params: ContactImportParams) { return this.http.post<ContactImport>('/contacts/imports', params); }
  addToSegment(idOrEmail: string, segmentId: string) { return this.http.post<Contact>(`/contacts/${enc(idOrEmail)}/segments/${enc(segmentId)}`); }
  removeFromSegment(idOrEmail: string, segmentId: string) { return this.http.delete<Contact>(`/contacts/${enc(idOrEmail)}/segments/${enc(segmentId)}`); }
}

export class Segments extends Resource {
  create(params: { name: string }) { return this.http.post<Segment>('/segments', params); }
  list(params: ListParams = {}) { return this.http.get<List<Segment>>('/segments', { query: { ...params } }); }
  listAll() { return paginate<Segment>(this.http, '/segments'); }
  /** Includes the number of contacts. */
  get(id: string) { return this.http.get<Segment>(`/segments/${enc(id)}`); }
  remove(id: string) { return this.http.delete<Deleted<'segment'>>(`/segments/${enc(id)}`); }
}

/** /v2/topics: what contacts can opt in to or out of. */
export class Topics extends Resource {
  create(params: CreateTopicParams) { return this.http.post<Topic>('/topics', params); }
  list(params: ListParams = {}) { return this.http.get<List<Topic>>('/topics', { query: { ...params } }); }
  listAll() { return paginate<Topic>(this.http, '/topics'); }
  get(id: string) { return this.http.get<Topic>(`/topics/${enc(id)}`); }
  update(id: string, params: Partial<CreateTopicParams>) { return this.http.patch<Topic>(`/topics/${enc(id)}`, params); }
  remove(id: string) { return this.http.delete<Deleted<'topic'>>(`/topics/${enc(id)}`); }
}

/** /v2/contact-properties: custom fields on contacts, usable in templates. */
export class ContactProperties extends Resource {
  create(params: CreateContactPropertyParams) { return this.http.post<ContactProperty>('/contact-properties', params); }
  list(params: ListParams = {}) { return this.http.get<List<ContactProperty>>('/contact-properties', { query: { ...params } }); }
  listAll() { return paginate<ContactProperty>(this.http, '/contact-properties'); }
  /** Only the fallback value can change. */
  update(id: string, params: { fallback_value: string | number | null }) { return this.http.patch<ContactProperty>(`/contact-properties/${enc(id)}`, params); }
  remove(id: string) { return this.http.delete<Deleted<'contact_property'>>(`/contact-properties/${enc(id)}`); }
}

/** /v2/broadcasts: one email to every subscribed contact in a segment. */
export class Broadcasts extends Resource {
  create(params: CreateBroadcastParams) { return this.http.post<Broadcast>('/broadcasts', params); }
  list(params: ListParams = {}) { return this.http.get<List<Broadcast>>('/broadcasts', { query: { ...params } }); }
  listAll() { return paginate<Broadcast>(this.http, '/broadcasts'); }
  get(id: string) { return this.http.get<Broadcast>(`/broadcasts/${enc(id)}`); }
  /** Drafts only. */
  update(id: string, params: UpdateBroadcastParams) { return this.http.patch<Broadcast>(`/broadcasts/${enc(id)}`, params); }
  remove(id: string) { return this.http.delete<Deleted<'broadcast'>>(`/broadcasts/${enc(id)}`); }
  send(id: string, params: { scheduled_at?: string } = {}) { return this.http.post<Broadcast>(`/broadcasts/${enc(id)}/send`, params); }
  cancel(id: string) { return this.http.post<Broadcast>(`/broadcasts/${enc(id)}/cancel`); }
  recipients(id: string, params: ListParams = {}) { return this.http.get<List<BroadcastRecipient>>(`/broadcasts/${enc(id)}/recipients`, { query: { ...params } }); }
  listAllRecipients(id: string) { return paginate<BroadcastRecipient>(this.http, `/broadcasts/${enc(id)}/recipients`); }
}
