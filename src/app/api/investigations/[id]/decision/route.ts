import { z } from 'zod';
import { authed, json, readBody } from '@/lib/http';
import { decide } from '@/lib/service';
export const POST = authed(async (r, u, p) => json(await decide(u, p.id!, z.object({ decision: z.enum(['approve', 'reject']) }).parse(JSON.parse(await readBody(r))).decision)), 10);
