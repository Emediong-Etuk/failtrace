import { z } from 'zod';
import { authed, json, readBody } from '@/lib/http';
import { connectRepo } from '@/lib/service';
export const POST = authed(async (r, u) => { const { githubId } = z.object({ githubId: z.number().int().positive() }).parse(JSON.parse(await readBody(r))); return json({ id: (await connectRepo(u, githubId)).id }, 201); }, 20);
