import { audit, one, q, allowed } from './db';
import { agent, dispatch, namespace } from './agent';
import { repoApi, GitHubError } from './githubApp';
import { env } from './env';
import { HttpError } from './http';
import type { AgentEvent, Report } from '@shared/types';
import { createDraftPr, type Gh } from '@shared/github';

export type Repo = { id: string; user_id: string; github_id: string; full_name: string; private: boolean; default_branch: string; installation_id: string | null; access: 'connector' | 'installation'; auto_investigate: boolean; index_job: string | null; index_status: string; index_progress: number; profile: any; removed_at: string | null };
export type Investigation = { id: string; user_id: string; repository_id: string; run_id: string; trigger: string; status: string; stage: string; error: string | null; report: Report | null; fix_status: string; pr_url: string | null; pr_number: number | null; pr_branch: string | null; created_at: Date; started_at: Date | null; completed_at: Date | null; full_name: string; private: boolean };

/** Every read is scoped to the owner in SQL, so another tenant's ID behaves exactly like one that does not exist. */
export const ownRepo = async (u: string, id: string) => { const r = await one<Repo>('SELECT * FROM repositories WHERE id = $1 AND user_id = $2 AND removed_at IS NULL', [id, u]); if (!r) throw new HttpError(404, 'Repository not found.'); return r; };
export const ownInvestigation = async (u: string, id: string) => { const r = await one<Investigation>('SELECT i.*, r.full_name, r.private FROM investigations i JOIN repositories r ON r.id = i.repository_id WHERE i.id = $1 AND i.user_id = $2', [id, u]); if (!r) throw new HttpError(404, 'Investigation not found.'); return r; };

const num = (r: Repo) => ({ installation_id: Number(r.installation_id), github_id: Number(r.github_id) });
/** Read-only GitHub access for a connected repository, by whichever route it uses. */
export async function repoReader(r: Repo): Promise<Gh> { return r.access === 'connector' ? (_m, path) => agent('POST', '/github', { path }) : repoApi(num(r), 'read'); }

export async function connectRepo(user: { id: string; login: string }, githubId: number): Promise<Repo> {
  const a = await one('SELECT * FROM available_repos WHERE user_id = $1 AND github_id = $2', [user.id, githubId]);
  if (!a) throw new HttpError(404, 'You do not have access to that repository through FailTrace.');
  // Stored lists go stale, so ask GitHub again before trusting one.
  const gh = await repoApi({ installation_id: Number(a.installation_id), github_id: githubId }, 'read');
  const live = await gh('GET', `/repositories/${githubId}`);
  const perm = await gh('GET', `/repos/${live.full_name}/collaborators/${encodeURIComponent(user.login)}/permission`).catch(() => ({ permission: 'none' }));
  if (!['admin', 'write', 'maintain'].includes(perm.permission)) throw new HttpError(403, 'You need write access to a repository to connect it.');
  const r = (await one<Repo>(`INSERT INTO repositories (user_id, github_id, full_name, private, default_branch, installation_id, access) VALUES ($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT (user_id, github_id) DO UPDATE SET full_name = $3, private = $4, default_branch = $5, installation_id = $6, access = $7, removed_at = NULL RETURNING *`,
    [user.id, githubId, live.full_name, live.private, live.default_branch, a.installation_id, env.usesConnector(live.full_name) ? 'connector' : 'installation']))!;
  await audit({ userId: user.id, repositoryId: r.id, action: 'repository.connected', result: 'success', providerRef: `github:${githubId}` });
  await startIndex(r); return r;
}
export async function startIndex(r: Repo) {
  const id = crypto.randomUUID(); await q("UPDATE repositories SET index_job = $2, index_status = 'running', index_progress = 5 WHERE id = $1", [r.id, id]);
  try { await dispatch({ id, kind: 'index', repo: r.full_name, repoId: Number(r.github_id), namespace: namespace(r.user_id, r.github_id), access: r.access }); }
  catch (e) { console.error('index dispatch failed:', (e as Error).message); await q("UPDATE repositories SET index_status = 'failed' WHERE id = $1", [r.id]); }
}

export async function startInvestigation(r: Repo, runId: number, trigger: 'webhook' | 'manual' | 'url'): Promise<{ id: string; created: boolean }> {
  if (!(await allowed(`inv:${r.user_id}`, 30, 86_400))) throw new HttpError(429, 'Daily limit of 30 investigations reached.');
  const row = await one<{ id: string }>('INSERT INTO investigations (user_id, repository_id, run_id, trigger) VALUES ($1,$2,$3,$4) ON CONFLICT (repository_id, run_id) DO NOTHING RETURNING id', [r.user_id, r.id, runId, trigger]);
  if (!row) return { id: (await one<{ id: string }>('SELECT id FROM investigations WHERE repository_id = $1 AND run_id = $2', [r.id, runId]))!.id, created: false };
  await audit({ userId: r.user_id, repositoryId: r.id, runId, investigationId: row.id, action: 'investigation.created', result: trigger, providerRef: `github:run:${runId}` });
  await send(row.id); return { id: row.id, created: true };
}
async function send(id: string) {
  const i = (await one(`UPDATE investigations i SET dispatched_at = now() FROM repositories r WHERE i.id = $1 AND r.id = i.repository_id RETURNING i.run_id, r.*`, [id]))!;
  try { await dispatch({ id, kind: 'investigate', repo: i.full_name, repoId: Number(i.github_id), runId: Number(i.run_id), namespace: namespace(i.user_id, i.github_id), access: i.access }); }
  catch (e) { console.error('dispatch failed, will retry:', (e as Error).message); }
}
/** Redelivers jobs the agent never acknowledged (it ignores IDs it already has) and closes ones that went silent. */
export async function sweep() {
  for (const r of await q("SELECT id FROM investigations WHERE status = 'queued' AND created_at > now() - interval '1 hour' AND (dispatched_at IS NULL OR dispatched_at < now() - interval '90 seconds') LIMIT 5")) await send(r.id);
  await q("UPDATE investigations SET status = 'failed', completed_at = now(), error = 'The agent stopped responding. You can retry this investigation.' WHERE (status = 'running' AND last_event_at < now() - interval '25 minutes') OR (status = 'queued' AND created_at < now() - interval '1 hour')");
}
export async function retryInvestigation(u: string, id: string) {
  const i = await ownInvestigation(u, id); if (i.status !== 'failed') throw new HttpError(409, 'Only a failed investigation can be retried.');
  await ownRepo(u, i.repository_id);
  await q('DELETE FROM events WHERE job_id = $1', [id]); await q("UPDATE investigations SET status = 'queued', stage = 'queued', error = NULL, completed_at = NULL, started_at = NULL, created_at = now() WHERE id = $1", [id]);
  await audit({ userId: u, repositoryId: i.repository_id, runId: Number(i.run_id), investigationId: id, action: 'investigation.retried', result: 'success' }); await send(id);
}

export async function recordEvent(e: AgentEvent) {
  const inv = await one<{ user_id: string; repository_id: string; run_id: string }>('SELECT user_id, repository_id, run_id FROM investigations WHERE id = $1', [e.jobId]);
  const repo = inv ? null : await one<{ id: string; user_id: string }>('SELECT id, user_id FROM repositories WHERE index_job = $1', [e.jobId]);
  if (!inv && !repo) return; // superseded or deleted: acknowledge so the agent can drop it
  const fresh = await q('INSERT INTO events VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING seq', [e.jobId, e.seq, e.at, e.stage, e.level, e.action, e.message, e.detail ? JSON.stringify(e.detail) : null]);
  if (fresh.length) await audit({ userId: inv?.user_id ?? repo!.user_id, repositoryId: inv?.repository_id ?? repo!.id, runId: inv ? Number(inv.run_id) : undefined, investigationId: inv ? e.jobId : undefined, action: `agent.${e.action}`, result: e.level === 'error' ? 'failure' : e.level === 'warn' ? 'warning' : 'success', evidenceRef: `event:${e.jobId}:${e.seq}` });
  const o = e.outcome;
  if (inv) {
    if (o?.kind === 'report') await q(`UPDATE investigations SET status = 'completed', stage = 'complete', report = $2, completed_at = $3, last_event_at = now(), fix_status = CASE WHEN fix_status = 'none' AND $4 THEN 'proposed' ELSE fix_status END WHERE id = $1`, [e.jobId, JSON.stringify(o.report), e.at, o.report.patch.files.length > 0]);
    else if (o?.kind === 'failed') await q("UPDATE investigations SET status = 'failed', error = $2, completed_at = $3, last_event_at = now() WHERE id = $1 AND status <> 'completed'", [e.jobId, o.error, e.at]);
    else await q("UPDATE investigations SET status = 'running', stage = $2, started_at = COALESCE(started_at, $3), last_event_at = now() WHERE id = $1 AND status IN ('queued','running')", [e.jobId, e.stage, e.at]);
  } else {
    const p = Number(e.detail?.progress);
    if (o?.kind === 'indexed') await q("UPDATE repositories SET index_status = 'ready', index_progress = 100, profile = $2 WHERE index_job = $1", [e.jobId, JSON.stringify(o.profile)]);
    else if (o?.kind === 'failed') await q("UPDATE repositories SET index_status = 'failed' WHERE index_job = $1", [e.jobId]);
    else if (Number.isFinite(p)) await q('UPDATE repositories SET index_progress = GREATEST(index_progress, $2) WHERE index_job = $1', [e.jobId, Math.min(99, Math.round(p))]);
  }
}

export function prBody(i: { id: string }, r: Report): string {
  const quote = (s: string) => '    ' + s.replace(/\r/g, '').split('\n').join('\n    ');
  const plain = (s: string) => s.replace(/@(?=\w)/g, '@\u200b').replace(/</g, '&lt;');
  const runs = [...r.reproduction.commands.map((c) => ['Before', c] as const), ...r.patch.commands.map((c) => ['With fix', c] as const)];
  return [`FailTrace investigated [this failed run](${r.run.url}) and prepared this fix. **A person approved opening this draft. Review it before merging.**`,
    `## Failure\n${quote(r.error.headline)}`, `## Root cause (${r.diagnosis.confidence} confidence)\n${plain(r.diagnosis.root_cause)}`,
    `## Fix\n${plain(r.diagnosis.fix?.explanation ?? '')}\n\nPossible side effects: ${plain(r.diagnosis.fix?.side_effects || 'none identified')}`,
    `## Test results\nFix status: **${r.patch.status}**\n\n${runs.map(([w, c]) => `- ${w}: \`${c.command.split('\n')[0]!.replaceAll('`', '')}\` exited ${c.timedOut ? 'on timeout' : c.exitCode}`).join('\n') || 'No commands were run.'}`,
    `## Evidence\n${r.evidence.slice(0, 12).map((e) => `- ${e.id}: ${plain(e.title)}`).join('\n')}\n\nFull investigation: ${env.appUrl}/investigations/${i.id}`].join('\n\n');
}

export async function decide(u: { id: string }, id: string, decision: 'approve' | 'reject') {
  const i = await ownInvestigation(u.id, id); const repo = await ownRepo(u.id, i.repository_id);
  const base = { userId: u.id, repositoryId: repo.id, runId: Number(i.run_id), investigationId: id };
  if (!i.report?.patch.files.length) throw new HttpError(409, 'There is no proposed fix to review.');
  if (decision === 'reject') {
    if (!(await one("UPDATE investigations SET fix_status = 'rejected' WHERE id = $1 AND fix_status = 'proposed' RETURNING id", [id]))) throw new HttpError(409, 'This fix has already been reviewed.');
    await q("INSERT INTO approvals (investigation_id, user_id, decision) VALUES ($1,$2,'rejected') ON CONFLICT DO NOTHING", [id, u.id]);
    await audit({ ...base, action: 'fix.rejected', result: 'success' }); await syncMemory(repo, i, 'rejected'); return { status: 'rejected' };
  }
  // Claim it first, so two clicks cannot open two pull requests.
  if (!(await one("UPDATE investigations SET fix_status = 'creating' WHERE id = $1 AND fix_status = 'proposed' RETURNING id", [id]))) throw new HttpError(409, 'This fix has already been reviewed.');
  try {
    const args = { repo: repo.full_name, base: i.report.run.branch, baseSha: i.report.run.sha, investigationId: id, title: `fix: ${(i.report.diagnosis.summary.split(/(?<=\.)\s/)[0] ?? '').replace(/[\r\n@]/g, ' ').replace(/\.$/, '').slice(0, 100)}`, body: prBody(i, i.report), files: i.report.patch.files.map((f) => ({ path: f.path, after: f.after })) };
    const pr = repo.access === 'connector' ? await agent('POST', '/pr', args, 60_000) : await createDraftPr(await repoApi(num(repo), 'write'), args);
    await q("UPDATE investigations SET fix_status = 'approved', pr_url = $2, pr_number = $3, pr_branch = $4 WHERE id = $1", [id, pr.url, pr.number, pr.branch]);
    await q("INSERT INTO approvals (investigation_id, user_id, decision) VALUES ($1,$2,'approved') ON CONFLICT DO NOTHING", [id, u.id]);
    await audit({ ...base, action: 'pull_request.created', result: 'draft', providerRef: pr.url }); return { status: 'approved', url: pr.url as string };
  } catch (e) {
    await q("UPDATE investigations SET fix_status = 'proposed' WHERE id = $1 AND fix_status = 'creating'", [id]);
    await audit({ ...base, action: 'pull_request.created', result: 'failure' }); console.error('PR creation failed:', (e as Error).message);
    throw new HttpError(502, e instanceof GitHubError && [401, 403, 404].includes(e.status) ? 'GitHub refused access. Check that FailTrace is still installed on this repository.' : 'GitHub did not accept the pull request. Nothing was changed on your default branch; you can try again.');
  }
}
async function syncMemory(r: Repo, i: Investigation, status: 'verified' | 'rejected') {
  try { await agent('POST', '/memory', { id: i.id, repoId: Number(r.github_id), namespace: namespace(r.user_id, r.github_id), status, report: i.report }); await audit({ userId: r.user_id, repositoryId: r.id, investigationId: i.id, action: `memory.${status}`, result: 'success', providerRef: 'pinecone' }); return true; }
  catch (e) { console.error('memory update failed:', (e as Error).message); await audit({ userId: r.user_id, repositoryId: r.id, investigationId: i.id, action: `memory.${status}`, result: 'failure', providerRef: 'pinecone' }); return false; }
}
/** A fix becomes trusted knowledge only when GitHub reports it merged, or CI green on its pull request. */
export async function checkOutcome(i: Investigation, repo: Repo): Promise<{ status: string; detail: string }> {
  if (i.fix_status !== 'approved' || !i.pr_number) return { status: i.fix_status, detail: 'There is no open pull request to check.' };
  const gh = await repoReader(repo); const pr = await gh('GET', `/repos/${repo.full_name}/pulls/${i.pr_number}`);
  let verified = !!pr.merged, detail = verified ? 'The pull request was merged.' : '';
  if (!verified && pr.state === 'closed') {
    if (await syncMemory(repo, i, 'rejected')) await q("UPDATE investigations SET fix_status = 'rejected' WHERE id = $1", [i.id]);
    return { status: 'rejected', detail: 'The pull request was closed without merging.' };
  }
  if (!verified) {
    const c = await gh('GET', `/repos/${repo.full_name}/commits/${pr.head.sha}/check-runs?per_page=100`); const runs: any[] = c.check_runs;
    if (!runs.length) return { status: 'approved', detail: 'CI has not started on the pull request yet.' };
    if (runs.some((x) => x.status !== 'completed')) return { status: 'approved', detail: 'CI is still running on the pull request.' };
    if (!runs.every((x) => ['success', 'neutral', 'skipped'].includes(x.conclusion)) || !runs.some((x) => x.conclusion === 'success')) return { status: 'approved', detail: 'CI did not pass on the pull request, so this fix stays unverified.' };
    verified = true; detail = 'CI passed on the pull request.';
  }
  if (!(await syncMemory(repo, i, 'verified'))) return { status: 'approved', detail: detail + ' Saving it to memory failed; please check again.' };
  await q("UPDATE investigations SET fix_status = 'verified' WHERE id = $1", [i.id]);
  await audit({ userId: repo.user_id, repositoryId: repo.id, runId: Number(i.run_id), investigationId: i.id, action: 'fix.verified', result: 'success', providerRef: i.pr_url ?? undefined });
  return { status: 'verified', detail };
}
