/** The fetch used by channel providers. Tests swap it for a fake. */
type FetchFn = typeof fetch;
let impl: FetchFn = (...args) => fetch(...args);

export function setChannelFetch(fn: FetchFn | null): void {
  impl = fn ?? ((...args) => fetch(...args));
}

export function channelFetch(url: string, init: RequestInit): Promise<Response> {
  return impl(url, { redirect: 'error', signal: AbortSignal.timeout(20_000), ...init });
}
