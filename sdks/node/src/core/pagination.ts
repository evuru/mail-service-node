import type { HttpClient, Query, Result } from './http.ts';
import type { KorSendError } from './errors.ts';

/** A page of a v2 list: newest first. */
export interface List<T> {
  object: 'list';
  data: T[];
  has_more: boolean;
}

/** `limit` 1-100 (default 20); `after` an id for the next page, `before` for the previous one. */
export interface ListParams {
  limit?: number;
  after?: string;
  before?: string;
}

/**
 * Walks every page of a list, yielding one item at a time:
 *   for await (const contact of korSend.contacts.listAll()) { ... }
 * An API error stops the walk by throwing the KorSendError.
 */
export async function* paginate<T>(
  http: HttpClient, path: string, query: Query = {}, pageSize = 100,
): AsyncGenerator<T, void, undefined> {
  let after: string | undefined = typeof query.after === 'string' ? query.after : undefined;
  for (;;) {
    const res: Result<List<T>> = await http.get<List<T>>(path, { query: { ...query, limit: query.limit ?? pageSize, after } });
    if (res.error) throw res.error as KorSendError;
    for (const item of res.data.data) yield item;
    const last = res.data.data[res.data.data.length - 1] as { id?: unknown; email_id?: unknown } | undefined;
    const cursor = last?.id ?? last?.email_id;
    if (!res.data.has_more || typeof cursor !== 'string') return;
    after = cursor;
  }
}
