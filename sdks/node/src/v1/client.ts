import { HttpClient, type ClientOptions } from '../core/http.ts';
import { enc } from '../v2/resources/base.ts';

/** v1 objects are returned as the API sends them (Mongo-style `_id` fields). */
export type V1Object = Record<string, unknown> & { _id?: string };

export interface V1SendParams {
  template_slug: string;
  recipient: string;
  data?: Record<string, unknown>;
  version?: number;
  alias?: string;
  from_email?: string;
  from_name?: string;
}
export interface V1SendRawParams { subject: string; html: string; recipient: string; alias?: string; from_email?: string; from_name?: string }
export interface V1TemplateParams {
  slug?: string; name?: string; subject?: string; body_html?: string; sender_name?: string;
  use_layout?: boolean; is_layout?: boolean; layout_slug?: string | null; payload_schema_id?: string | null;
}
export interface V1SchemaParams { name?: string; description?: string; fields?: unknown[] }

/** Versioned things in v1 (templates by slug, payload schemas by id) share these routes. */
class V1Versioned<P> {
  protected readonly http: HttpClient;
  protected readonly base: string;
  constructor(http: HttpClient, base: string) { this.http = http; this.base = base; }
  list() { return this.http.get<V1Object[]>(this.base); }
  get(key: string) { return this.http.get<V1Object>(`${this.base}/${enc(key)}`); }
  create(params: P) { return this.http.post<V1Object>(this.base, params); }
  update(key: string, params: P) { return this.http.put<V1Object>(`${this.base}/${enc(key)}`, params); }
  remove(key: string) { return this.http.delete<V1Object>(`${this.base}/${enc(key)}`); }
  /** `{ active_version, versions }`. */
  versions(key: string) { return this.http.get<V1Object>(`${this.base}/${enc(key)}/versions`); }
  getVersion(key: string, v: number) { return this.http.get<V1Object>(`${this.base}/${enc(key)}/versions/${v}`); }
  /** Saves the current draft as a new version. */
  createVersion(key: string, params: { note?: string } = {}) { return this.http.post<V1Object>(`${this.base}/${enc(key)}/versions`, params); }
  updateVersion(key: string, v: number, params: Record<string, unknown>) { return this.http.put<V1Object>(`${this.base}/${enc(key)}/versions/${v}`, params); }
  removeVersion(key: string, v: number) { return this.http.delete<V1Object>(`${this.base}/${enc(key)}/versions/${v}`); }
  /** Makes a version the live one. */
  activate(key: string, v: number) { return this.http.put<V1Object>(`${this.base}/${enc(key)}/activate/${v}`); }
  /** Copies an old version back into the draft as a new version. */
  restore(key: string, v: number, params: { note?: string } = {}) { return this.http.post<V1Object>(`${this.base}/${enc(key)}/restore/${v}`, params); }
}

/**
 * The v1 API, frozen: it never changes, so code written against it keeps working.
 * Uses the app's v1 key (X-API-KEY). New work should use `KorSend` (v2).
 */
export class KorSendV1 {
  static readonly apiVersion = 'v1' as const;
  readonly apiVersion = 'v1' as const;
  readonly http: HttpClient;
  readonly templates: V1Versioned<V1TemplateParams>;
  readonly payloadSchemas: V1Versioned<V1SchemaParams>;
  readonly logs: {
    list(params?: { page?: number; limit?: number; status?: string; template_slug?: string }): ReturnType<HttpClient['get']>;
    stats(): ReturnType<HttpClient['get']>;
    remove(id: string): ReturnType<HttpClient['delete']>;
  };

  constructor(appKey: string, options: ClientOptions = {}) {
    if (!appKey) throw new Error('Missing v1 app key.');
    this.http = new HttpClient('/v1', { type: 'x-api-key', token: appKey }, options);
    this.templates = new V1Versioned(this.http, '/templates');
    this.payloadSchemas = new V1Versioned(this.http, '/payload-schemas');
    const h = this.http;
    this.logs = {
      list: (params = {}) => h.get('/logs', { query: { ...params } }),
      stats: () => h.get('/logs/stats'),
      remove: (id: string) => h.delete(`/logs/${enc(id)}`),
    };
  }

  /** POST /v1/send: a stored template to one recipient. */
  send(params: V1SendParams) { return this.http.post<V1Object>('/send', params); }
  /** POST /v1/send/raw: your own subject and HTML. */
  sendRaw(params: V1SendRawParams) { return this.http.post<V1Object>('/send/raw', params); }
  preview(params: { template_slug: string; data?: Record<string, unknown>; version?: number }) { return this.http.post<V1Object>('/preview', params); }
  previewRaw(params: { html: string; data?: Record<string, unknown> }) { return this.http.post<V1Object>('/preview/raw', params); }
}
