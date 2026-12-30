/** Clients for the services the agent reaches through the Sprites connector gateway. No provider key exists in this process. */
const GATEWAY = 'http://sprite.internal/v1/gateway';
export class UpstreamError extends Error {
  constructor(readonly service: string, readonly status: number, msg: string) { super(`${service} responded ${status}: ${msg.slice(0, 300)}`); }
}
type Conn = { provider: string; display_name: string; provider_account_name?: string; gateway_base_url: string };
let cache: { at: number; list: Conn[] } | null = null;
export async function connections(fresh = false): Promise<Conn[]> {
  if (!fresh && cache && Date.now() - cache.at < 60_000) return cache.list;
  const r = await fetch(`${GATEWAY}/list`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new UpstreamError('connector gateway', r.status, 'list failed');
  cache = { at: Date.now(), list: ((await r.json()) as { connections: Conn[] }).connections };
  return cache.list;
}
export type ConnectorName = 'github' | 'pinecone' | 'openrouter' | 'runner';
export async function connector(name: ConnectorName): Promise<string> {
  const c = (await connections()).find((c) => name === 'runner' ? c.display_name === 'failtrace-runner-control' : c.provider === name || c.display_name.toLowerCase() === name);
  if (!c) throw new UpstreamError(name, 503, 'connector is not available to this Sprite (missing, or access revoked)');
  return c.gateway_base_url;
}

const RETRY = new Set([408, 429, 500, 502, 503, 504]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Bounded retries with backoff. Callers mark non-idempotent requests with `retry: false`. */
export async function request(service: string, url: string, init: RequestInit & { timeoutMs?: number; retry?: boolean } = {}): Promise<Response> {
  const { timeoutMs = 20_000, retry = true, ...rest } = init;
  for (let i = 0; ; i++) {
    const last = !retry || i >= 3;
    try {
      const r = await fetch(url, { ...rest, signal: AbortSignal.timeout(timeoutMs) });
      const limited = r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0';
      if (r.ok || (r.status >= 300 && r.status < 400)) return r;
      if (last || !(RETRY.has(r.status) || limited)) throw new UpstreamError(service, r.status, await r.text());
      const ra = Number(r.headers.get('retry-after')); await r.body?.cancel();
      await sleep(Math.min(Number.isFinite(ra) && ra > 0 ? ra * 1000 : 500 * 2 ** i, 15_000));
    } catch (e) {
      if (e instanceof UpstreamError) throw e;
      if (last) throw new UpstreamError(service, 0, e instanceof Error ? e.message : 'network error');
      await sleep(500 * 2 ** i);
    }
  }
}
