import { KorSendError, errorFromResponse } from './errors.ts';
import { DEFAULT_BASE_URL, SDK_VERSION } from './version.ts';

/** Every call resolves to one of these. API errors never throw. */
export type Result<T> =
  | { data: T; error: null; headers: Headers }
  | { data: null; error: KorSendError; headers: Headers | null };

export type Query = Record<string, string | number | boolean | undefined | null>;

export interface ClientOptions {
  /** API host, without the version. Default: KOR_SEND_BASE_URL or https://send.kornekt.com */
  baseUrl?: string;
  /** Give up on a request after this long. Default 30 s. */
  timeoutMs?: number;
  /** Retries for network errors, 429 and 5xx. Only reads, deletes and calls with an idempotency key are retried. Default 2. */
  maxRetries?: number;
  /** A fetch to use instead of the global one (Node 18+ has it). */
  fetch?: typeof fetch;
  /** Extra headers on every request. */
  headers?: Record<string, string>;
}

export interface RequestOptions {
  query?: Query;
  body?: unknown;
  headers?: Record<string, string>;
  /** Sends Idempotency-Key, so a retried send is never sent twice. */
  idempotencyKey?: string;
  /** Overrides the client's timeout for this call. */
  timeoutMs?: number;
  /** Overrides the client's retries for this call. */
  maxRetries?: number;
  signal?: AbortSignal;
}

export type Auth =
  | { type: 'bearer'; token: string }
  | { type: 'x-api-key'; token: string }
  | { type: 'device'; token: string }
  | { type: 'none' };

const RETRY_STATUS = new Set([408, 409, 425, 429, 500, 502, 503, 504]);
const env = (name: string): string | undefined =>
  typeof process !== 'undefined' ? process.env?.[name] : undefined;

/**
 * The HTTP layer every client shares: base URL and version prefix, auth header,
 * JSON, timeouts, retries with backoff, and errors as values. Resource classes
 * (and plug-ins added with `extend`) call `request`.
 */
export class HttpClient {
  readonly baseUrl: string;
  readonly prefix: string;
  readonly options: Required<Pick<ClientOptions, 'timeoutMs' | 'maxRetries'>> & ClientOptions;
  private readonly auth: Auth;
  private readonly fetchImpl: typeof fetch;

  constructor(prefix: string, auth: Auth, options: ClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? env('KOR_SEND_BASE_URL') ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.prefix = prefix;
    this.auth = auth;
    this.options = { timeoutMs: 30_000, maxRetries: 2, ...options };
    const f = options.fetch ?? (typeof fetch === 'function' ? fetch : undefined);
    if (!f) throw new Error('No fetch found. Use Node 18 or newer, or pass options.fetch.');
    this.fetchImpl = f;
  }

  /** A copy of this client for another version prefix or key, with the same options. */
  derive(prefix: string, auth: Auth = this.auth): HttpClient {
    return new HttpClient(prefix, auth, this.options);
  }

  url(path: string, query?: Query): string {
    const u = new URL(`${this.baseUrl}${this.prefix}${path}`);
    for (const [k, v] of Object.entries(query ?? {})) {
      if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
    }
    return u.toString();
  }

  get<T>(path: string, opts: RequestOptions = {}) { return this.request<T>('GET', path, opts); }
  post<T>(path: string, body?: unknown, opts: RequestOptions = {}) { return this.request<T>('POST', path, { ...opts, body }); }
  put<T>(path: string, body?: unknown, opts: RequestOptions = {}) { return this.request<T>('PUT', path, { ...opts, body }); }
  patch<T>(path: string, body?: unknown, opts: RequestOptions = {}) { return this.request<T>('PATCH', path, { ...opts, body }); }
  delete<T>(path: string, opts: RequestOptions = {}) { return this.request<T>('DELETE', path, opts); }

  async request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<Result<T>> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': `kor-send-node/${SDK_VERSION}`,
      ...this.options.headers,
      ...opts.headers,
    };
    if (this.auth.type === 'bearer') headers.Authorization = `Bearer ${this.auth.token}`;
    if (this.auth.type === 'x-api-key') headers['X-API-KEY'] = this.auth.token;
    if (this.auth.type === 'device') headers.Authorization = `Device ${this.auth.token}`;
    if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
    let body: string | undefined;
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.body);
    }

    const canRetry = method === 'GET' || method === 'HEAD' || method === 'DELETE' || method === 'PUT' || !!opts.idempotencyKey;
    const maxRetries = canRetry ? (opts.maxRetries ?? this.options.maxRetries) : 0;
    const url = this.url(path, opts.query);

    for (let attempt = 0; ; attempt++) {
      const timeout = AbortSignal.timeout(opts.timeoutMs ?? this.options.timeoutMs);
      const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
      let res: Response;
      try {
        res = await this.fetchImpl(url, { method, headers, body, signal });
      } catch (err) {
        if (opts.signal?.aborted) return fail(new KorSendError(null, 'aborted', 'The request was aborted.'), null);
        if (attempt < maxRetries) { await sleep(backoff(attempt)); continue; }
        const timedOut = timeout.aborted;
        return fail(new KorSendError(null, timedOut ? 'timeout' : 'network_error',
          timedOut ? `No answer within ${opts.timeoutMs ?? this.options.timeoutMs} ms.` : `Could not reach ${this.baseUrl}: ${(err as Error).message}`), null);
      }

      const parsed = await readBody(res);
      if (res.ok) return { data: parsed as T, error: null, headers: res.headers };
      // 409 is only retried for "still being handled" idempotent requests.
      const retryable = RETRY_STATUS.has(res.status)
        && (res.status !== 409 || (parsed as { name?: string })?.name === 'concurrent_idempotent_requests');
      if (retryable && attempt < maxRetries) {
        await sleep(retryAfter(res.headers) ?? backoff(attempt));
        continue;
      }
      return fail(errorFromResponse(res.status, parsed), res.headers);
    }
  }
}

function fail<T>(error: KorSendError, headers: Headers | null): Result<T> {
  return { data: null, error, headers };
}

async function readBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  const type = res.headers.get('content-type') ?? '';
  if (type.includes('json')) {
    try { return JSON.parse(text); } catch { return text; }
  }
  return text;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const backoff = (attempt: number) => Math.min(8_000, 500 * 2 ** attempt) * (0.75 + Math.random() * 0.5);

function retryAfter(h: Headers): number | null {
  const v = h.get('retry-after');
  if (!v) return null;
  const secs = Number(v);
  if (Number.isFinite(secs)) return Math.min(60_000, Math.max(0, secs * 1000));
  const at = Date.parse(v);
  return Number.isNaN(at) ? null : Math.min(60_000, Math.max(0, at - Date.now()));
}
