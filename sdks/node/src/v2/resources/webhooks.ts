import { Resource, enc } from './base.ts';
import { paginate, type List, type ListParams } from '../../core/pagination.ts';
import type { CreatedWebhook, CreateWebhookParams, Deleted, UpdateWebhookParams, Webhook, WebhookDelivery } from '../types.ts';

/** /v2/webhooks: signed event deliveries with a log and replay. Check signatures with `verifyWebhook`. */
export class Webhooks extends Resource {
  /** The response holds the signing secret. */
  create(params: CreateWebhookParams) { return this.http.post<CreatedWebhook>('/webhooks', params); }
  list(params: ListParams = {}) { return this.http.get<List<Webhook>>('/webhooks', { query: { ...params } }); }
  listAll() { return paginate<Webhook>(this.http, '/webhooks'); }
  get(id: string) { return this.http.get<Webhook>(`/webhooks/${enc(id)}`); }
  update(id: string, params: UpdateWebhookParams) { return this.http.patch<Webhook>(`/webhooks/${enc(id)}`, params); }
  enable(id: string) { return this.update(id, { status: 'enabled' }); }
  disable(id: string) { return this.update(id, { status: 'disabled' }); }
  remove(id: string) { return this.http.delete<Deleted<'webhook'>>(`/webhooks/${enc(id)}`); }
  /** The delivery log of one webhook. */
  events(id: string, params: ListParams = {}) { return this.http.get<List<WebhookDelivery>>(`/webhooks/${enc(id)}/events`, { query: { ...params } }); }
  listAllEvents(id: string) { return paginate<WebhookDelivery>(this.http, `/webhooks/${enc(id)}/events`); }
  /** Delivers an event again. */
  replay(id: string, eventId: string) { return this.http.post<WebhookDelivery>(`/webhooks/${enc(id)}/events/${enc(eventId)}/replay`); }
  rotateSecret(id: string) { return this.http.post<CreatedWebhook>(`/webhooks/${enc(id)}/signing-secret/rotate`); }
  getSecret(id: string) { return this.http.get<{ object: 'webhook_secret'; id: string; signing_secret: string }>(`/webhooks/${enc(id)}/signing-secret`); }
}
