import { Resource, enc } from './base.ts';
import { paginate, type List, type ListParams } from '../../core/pagination.ts';
import type { RequestOptions } from '../../core/http.ts';
import type { BatchOptions, BatchResult, Email, EmailEvent, SendEmailParams } from '../types.ts';

export interface SendOptions { idempotencyKey?: string; signal?: AbortSignal }

/** /v2/emails. Sending works with a sending_access key; reading and changing needs full_access. */
export class Emails extends Resource {
  /** Sends (or schedules) one email. */
  send(params: SendEmailParams, opts: SendOptions = {}) {
    return this.http.post<{ id: string }>('/emails', params, opts as RequestOptions);
  }
  /** Same as send. Matches Resend's `emails.create`. */
  create(params: SendEmailParams, opts: SendOptions = {}) { return this.send(params, opts); }

  /** Up to 100 emails in one call. No attachments or scheduling in a batch. */
  batch(emails: SendEmailParams[], opts: BatchOptions = {}) {
    return this.http.post<BatchResult>('/emails/batch', emails, {
      idempotencyKey: opts.idempotencyKey,
      headers: opts.validation ? { 'x-batch-validation': opts.validation } : undefined,
    });
  }

  list(params: ListParams = {}) { return this.http.get<List<Email>>('/emails', { query: { ...params } }); }
  listAll(params: Omit<ListParams, 'before'> = {}) { return paginate<Email>(this.http, '/emails', { ...params }); }
  get(id: string) { return this.http.get<Email>(`/emails/${enc(id)}`); }
  /** The email's history: queued, sent, delivered, opened and so on. */
  events(id: string) { return this.http.get<List<EmailEvent>>(`/emails/${enc(id)}/events`); }
  /** Moves a scheduled email to a new time. */
  update(id: string, params: { scheduled_at: string }) { return this.http.patch<{ object: 'email'; id: string }>(`/emails/${enc(id)}`, params); }
  reschedule(id: string, scheduledAt: string) { return this.update(id, { scheduled_at: scheduledAt }); }
  /** Cancels a scheduled email. */
  cancel(id: string) { return this.http.post<{ object: 'email'; id: string }>(`/emails/${enc(id)}/cancel`); }
}
