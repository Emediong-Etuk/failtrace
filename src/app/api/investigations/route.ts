import { z } from 'zod';
import { parseRunUrl } from '@shared/github';
import { one } from '@/lib/db';
import { authed, HttpError, json, readBody } from '@/lib/http';
import { ownRepo, startInvestigation, type Repo } from '@/lib/service';
const Body = z.union([z.object({ url: z.string().max(500) }), z.object({ repositoryId: z.uuid(), runId: z.number().int().positive() })]);
export const POST = authed(async (r, u) => {
  const b = Body.parse(JSON.parse(await readBody(r)));
  if ('runId' in b) return json(await startInvestigation(await ownRepo(u.id, b.repositoryId), b.runId, 'manual'), 201);
  const t = parseRunUrl(b.url); if (!t) throw new HttpError(400, 'Paste a link like https://github.com/owner/repo/actions/runs/123.');
  const repo = await one<Repo>('SELECT * FROM repositories WHERE user_id = $1 AND lower(full_name) = lower($2) AND removed_at IS NULL', [u.id, t.repo]);
  if (!repo) throw new HttpError(404, `Connect ${t.repo} first, then investigate this run.`);
  return json(await startInvestigation(repo, t.runId, 'url'), 201);
}, 20);
