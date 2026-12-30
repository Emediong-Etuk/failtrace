import { authed, json } from '@/lib/http';
import { endSession } from '@/lib/session';
export const POST = authed(async () => { await endSession(); return json({ ok: true }); });
