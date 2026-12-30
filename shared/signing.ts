import { createHmac, timingSafeEqual } from 'node:crypto';

const mac = (secret: string, data: string) => createHmac('sha256', secret).update(data).digest('hex');
const eq = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

export function verifyWebhook(secret: string, body: string, header: string | null): boolean {
  return !!secret && !!header && eq(header, 'sha256=' + mac(secret, body));
}
/** App-to-agent requests are bound to method, path, body and time, so a captured one cannot be replayed elsewhere or later. */
export function signRequest(secret: string, method: string, path: string, body: string, now = Date.now()) {
  const ts = String(Math.floor(now / 1000));
  return { 'x-failtrace-timestamp': ts, 'x-failtrace-signature': mac(secret, [ts, method, path, body].join('\n')) };
}
export function verifyRequest(secret: string, method: string, path: string, body: string, ts: string | null | undefined, sig: string | null | undefined, now = Date.now()): boolean {
  if (!secret || !ts || !sig || !/^\d{1,12}$/.test(ts) || Math.abs(now / 1000 - Number(ts)) > 300) return false;
  return eq(sig, mac(secret, [ts, method, path, body].join('\n')));
}
