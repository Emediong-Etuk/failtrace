import { publicStatus } from '@/lib/status';
import { allowed } from '@/lib/db';
import { clientIp, guard, HttpError, json } from '@/lib/http';
export const GET = guard(async (r) => { if (!(await allowed(`status:${clientIp(r)}`, 60, 60))) throw new HttpError(429, 'Too many requests.'); return json(await publicStatus()); });
