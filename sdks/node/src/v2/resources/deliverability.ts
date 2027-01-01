import { Resource, enc } from './base.ts';
import { paginate, type List, type ListParams } from '../../core/pagination.ts';
import type { Channel, CreateSuppressionParams, Deleted, FeedbackParams, Metrics, Suppression } from '../types.ts';

/** /v2/suppressions: addresses v2 will not send to, per channel. */
export class Suppressions extends Resource {
  create(params: CreateSuppressionParams) { return this.http.post<Suppression>('/suppressions', params); }
  list(params: ListParams & { channel?: Channel } = {}) { return this.http.get<List<Suppression>>('/suppressions', { query: { ...params } }); }
  listAll(params: { channel?: Channel } = {}) { return paginate<Suppression>(this.http, '/suppressions', { ...params }); }
  remove(id: string) { return this.http.delete<Deleted<'suppression'>>(`/suppressions/${enc(id)}`); }
}

/** /v2/metrics: counts and rates for emails and messages. Default range: the last 30 days. */
export class MetricsResource extends Resource {
  get(params: { from?: string | Date; to?: string | Date } = {}) {
    const iso = (d?: string | Date) => (d instanceof Date ? d.toISOString() : d);
    return this.http.get<Metrics>('/metrics', { query: { from: iso(params.from), to: iso(params.to) } });
  }
}

/** /v2/feedback: delivery results from your own SMTP provider (delivered, bounced, complained). */
export class Feedback extends Resource {
  create(params: FeedbackParams) {
    return this.http.post<{ object: 'email'; id: string; last_event: string }>('/feedback', params);
  }
}
