import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { verifyWebhook } from '@shared/signing';
import { RepoName } from '@shared/types';
import { appConfig } from '@/lib/githubApp';
import { audit, one, q } from '@/lib/db';
import { guard, HttpError, json, readBody } from '@/lib/http';
import { checkOutcome, startInvestigation, type Investigation, type Repo } from '@/lib/service';

const RepoRef = z.object({ id: z.number().int().positive(), full_name: RepoName });
const Run = z.object({ action: z.string(), repository: RepoRef, workflow_run: z.object({ id: z.number().int().positive(), conclusion: z.string().nullable(), head_branch: z.string().nullable() }) });
const Pull = z.object({ action: z.string(), repository: RepoRef, pull_request: z.object({ number: z.number().int() }) });

export const POST = guard(async (r: NextRequest) => {
  const body = await readBody(r, 5_000_000); const c = await appConfig();
  if (!c || !verifyWebhook(c.webhookSecret, body, r.headers.get('x-hub-signature-256'))) throw new HttpError(401, 'Bad signature.');
  const event = r.headers.get('x-github-event'), delivery = r.headers.get('x-github-delivery') ?? '';
  if (!/^[\w-]{8,64}$/.test(delivery)) throw new HttpError(400, 'Missing delivery ID.');
  if (event !== 'workflow_run' && event !== 'pull_request') return json({ ignored: event });
  if (await one('SELECT 1 FROM webhook_deliveries WHERE id = $1', [delivery])) return json({ duplicate: true });
  const j = JSON.parse(body); let result: object = { ignored: true };
  const repos = (id: number) => q<Repo>('SELECT * FROM repositories WHERE github_id = $1 AND removed_at IS NULL', [id]);
  const settle = async (id: number, where: string, arg: unknown) => {
    for (const repo of await repos(id)) for (const i of await q<Investigation>(`SELECT i.*, r.full_name, r.private FROM investigations i JOIN repositories r ON r.id = i.repository_id WHERE i.repository_id = $1 AND i.fix_status = 'approved' AND ${where}`, [repo.id, arg])) await checkOutcome(i, repo);
  };
  if (event === 'pull_request') { const p = Pull.parse(j); if (p.action === 'closed') { await settle(p.repository.id, 'i.pr_number = $2', p.pull_request.number); result = { checked: true }; } }
  else {
    const p = Run.parse(j), run = p.workflow_run;
    if (p.action === 'completed') {
      if (run.head_branch?.startsWith('failtrace/')) { await settle(p.repository.id, 'i.pr_branch = $2', run.head_branch); result = { checked: true }; } // never investigate our own branches
      else if (run.conclusion === 'failure') {
        const ids: string[] = [];
        for (const repo of await repos(p.repository.id)) if (repo.auto_investigate) try { ids.push((await startInvestigation(repo, run.id, 'webhook')).id); } catch (e) { if (!(e instanceof HttpError)) throw e; await audit({ userId: repo.user_id, repositoryId: repo.id, runId: run.id, action: 'investigation.skipped', result: e.message }); }
        result = { investigations: ids.length };
      }
    }
  }
  // Recorded last: a delivery that crashed half-way is processed again, and unique keys stop duplicates.
  await q('INSERT INTO webhook_deliveries (id) VALUES ($1) ON CONFLICT DO NOTHING', [delivery]);
  return json(result, 202);
});
