import { q } from '@/lib/db';
import { authed, json } from '@/lib/http';
export const DELETE = authed(async (_r, u, p) => { await q('DELETE FROM sessions WHERE public_id = $1 AND user_id = $2', [p.id, u.id]); return json({ ok: true }); });
