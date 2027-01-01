export interface Call { url: URL; method: string; headers: Record<string, string>; body: unknown }
type Reply = { status?: number; body?: unknown; headers?: Record<string, string> } | ((call: Call) => { status?: number; body?: unknown; headers?: Record<string, string> });

/** A fake fetch that records calls and answers from a queue (the last answer repeats). */
export function fakeFetch(...replies: Reply[]) {
  const calls: Call[] = [];
  const fn = (async (input: string | URL, init: RequestInit = {}) => {
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries((init.headers ?? {}) as Record<string, string>)) headers[k.toLowerCase()] = v;
    const call: Call = { url: new URL(String(input)), method: init.method ?? 'GET', headers, body: init.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    const r0 = replies.length > 1 ? replies.shift()! : replies[0];
    const r = typeof r0 === 'function' ? r0(call) : r0;
    const text = r.body === undefined ? '' : typeof r.body === 'string' ? r.body : JSON.stringify(r.body);
    return new Response(text, {
      status: r.status ?? 200,
      headers: { 'content-type': typeof r.body === 'string' ? 'text/plain' : 'application/json', ...r.headers },
    });
  }) as typeof fetch;
  return { fetch: fn, calls };
}
