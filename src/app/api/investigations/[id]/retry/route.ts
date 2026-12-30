import { authed, json } from '@/lib/http';
import { retryInvestigation } from '@/lib/service';
export const POST = authed(async (_r, u, p) => { await retryInvestigation(u.id, p.id!); return json({ ok: true }, 202); }, 10);
