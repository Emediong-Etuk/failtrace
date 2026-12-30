import { authed, HttpError, json } from '@/lib/http';
import { ownRepo, startIndex } from '@/lib/service';
import { allowed } from '@/lib/db';
export const POST = authed(async (_r, u, p) => { const x = await ownRepo(u.id, p.id!); if (!(await allowed(`idx:${x.id}`, 5, 3600))) throw new HttpError(429, 'This repository was indexed recently. Try again later.'); await startIndex(x); return json({ ok: true }, 202); });
