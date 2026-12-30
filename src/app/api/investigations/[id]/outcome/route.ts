import { authed, json } from '@/lib/http';
import { checkOutcome, ownInvestigation, ownRepo } from '@/lib/service';
export const POST = authed(async (_r, u, p) => { const i = await ownInvestigation(u.id, p.id!); return json(await checkOutcome(i, await ownRepo(u.id, i.repository_id))); }, 20);
