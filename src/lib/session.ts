import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { one, q } from './db';
import { random, sha256 } from './crypto';
import { env } from './env';

export type User = { id: string; login: string; avatar_url: string | null; session: string };
const secure = () => env.appUrl.startsWith('https:');
export const COOKIE = () => (secure() ? '__Host-ft' : 'ft');
const DAYS = 14;
export async function startSession(userId: string, ua: string | null) {
  const t = random();
  await q(`INSERT INTO sessions (id_hash, user_id, user_agent, expires_at) VALUES ($1,$2,$3, now() + interval '${DAYS} days')`, [sha256(t), userId, ua?.slice(0, 200) ?? null]);
  (await cookies()).set(COOKIE(), t, { httpOnly: true, secure: secure(), sameSite: 'lax', path: '/', maxAge: DAYS * 86400 });
}
export const currentUser = cache(async (): Promise<User | null> => {
  const t = (await cookies()).get(COOKIE())?.value; if (!t) return null;
  const h = sha256(t);
  const u = await one<User & { stale: boolean }>(`SELECT u.id, u.login, u.avatar_url, s.public_id AS session, s.last_seen < now() - interval '5 minutes' AS stale FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = $1 AND s.expires_at > now()`, [h]);
  if (!u) return null;
  if (u.stale) await q('UPDATE sessions SET last_seen = now() WHERE id_hash = $1', [h]);
  return { id: u.id, login: u.login, avatar_url: u.avatar_url, session: u.session };
});
export async function requireUser(): Promise<User> { return (await currentUser()) ?? redirect('/login'); }
export async function endSession() { const c = await cookies(); const t = c.get(COOKIE())?.value; if (t) await q('DELETE FROM sessions WHERE id_hash = $1', [sha256(t)]); c.delete(COOKIE()); }
