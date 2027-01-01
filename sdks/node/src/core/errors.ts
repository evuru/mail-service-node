/**
 * Every failed call returns a KorSendError in `error` (the SDK does not throw for
 * API errors). v2 errors keep the API's own `name`, such as `validation_error` or
 * `restricted_api_key`. v1 and account errors, which only carry text, get a name
 * from their status code.
 */
export class KorSendError extends Error {
  readonly statusCode: number | null;
  /** Machine-readable error name, such as `validation_error`. */
  override readonly name: string;
  /** Extra fields the API sent with the error, such as `errors` for a bad BIMI logo. */
  readonly details: Record<string, unknown>;

  constructor(statusCode: number | null, name: string, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.statusCode = statusCode;
    this.name = name;
    this.details = details;
  }

  toJSON() {
    return { statusCode: this.statusCode, name: this.name, message: this.message, ...this.details };
  }
}

const NAMES: Record<number, string> = {
  400: 'bad_request', 401: 'unauthorized', 403: 'forbidden', 404: 'not_found', 409: 'conflict',
  413: 'payload_too_large', 422: 'validation_error', 429: 'rate_limit_exceeded',
  500: 'internal_server_error', 502: 'bad_gateway', 503: 'service_unavailable', 504: 'gateway_timeout',
};

/** Turns any error body (v2 `{ statusCode, name, message }`, v1 `{ error }`, or text) into a KorSendError. */
export function errorFromResponse(status: number, body: unknown): KorSendError {
  const fallbackName = NAMES[status] ?? (status >= 500 ? 'internal_server_error' : 'api_error');
  if (body && typeof body === 'object') {
    const b = body as Record<string, unknown>;
    if (typeof b.name === 'string' && typeof b.message === 'string') {
      const { statusCode: _s, name, message, ...rest } = b;
      return new KorSendError(status, name as string, message as string, rest);
    }
    if (typeof b.error === 'string') {
      const { error, ...rest } = b;
      return new KorSendError(status, fallbackName, error as string, rest);
    }
    if (typeof b.message === 'string') return new KorSendError(status, fallbackName, b.message);
  }
  const text = typeof body === 'string' && body.trim() ? body.trim().slice(0, 500) : `Request failed with status ${status}`;
  return new KorSendError(status, fallbackName, text);
}
