import { z } from 'zod';
import { audit, q } from '@/lib/db';
import { authed, json, readBody } from '@/lib/http';
import { ownRepo } from '@/lib/service';
export const GET = authed(async (_r, u, p) => { const x = await ownRepo(u.id, p.id!); return json({ status: x.index_status, progress: x.index_progress }); });
export const PATCH = authed(async (r, u, p) => { const x = await ownRepo(u.id, p.id!); const { auto } = z.object({ auto: z.boolean() }).parse(JSON.parse(await readBody(r))); await q('UPDATE repositories SET auto_investigate = $2 WHERE id = $1', [x.id, auto]); await audit({ userId: u.id, repositoryId: x.id, action: 'repository.settings_changed', result: `auto=${auto}` }); return json({ ok: true }); });
export const DELETE = authed(async (_r, u, p) => { const x = await ownRepo(u.id, p.id!); await q('UPDATE repositories SET removed_at = now(), index_job = NULL WHERE id = $1', [x.id]); await audit({ userId: u.id, repositoryId: x.id, action: 'repository.disconnected', result: 'success' }); return json({ ok: true }); });
