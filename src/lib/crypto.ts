import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { env } from './env';
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const random = (n = 32) => randomBytes(n).toString('base64url');
const key = () => { if (env.appKey.length < 32) throw new Error('APP_KEY must be at least 32 characters'); return createHash('sha256').update(env.appKey).digest(); };
export function seal(s: string) { const iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', key(), iv); const d = Buffer.concat([c.update(s, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), d]).toString('base64'); }
export function open(s: string) { const b = Buffer.from(s, 'base64'); const d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); }
