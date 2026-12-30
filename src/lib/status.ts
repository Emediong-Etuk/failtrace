import { agentHealth } from './agent';
import { one, q } from './db';
/** Public by design, so repository names and PR links appear only for public repositories. */
export async function publicStatus() {
  const [health, last, pr, counts] = await Promise.all([agentHealth(),
    one("SELECT i.id, i.run_id, i.completed_at, r.private FROM investigations i JOIN repositories r ON r.id = i.repository_id WHERE i.status = 'completed' ORDER BY i.completed_at DESC LIMIT 1"),
    one('SELECT i.pr_url FROM investigations i JOIN repositories r ON r.id = i.repository_id WHERE i.pr_url IS NOT NULL AND NOT r.private ORDER BY i.created_at DESC LIMIT 1'),
    one("SELECT (SELECT count(*) FROM investigations WHERE status = 'completed')::int AS completed, (SELECT count(*) FROM investigations i WHERE status = 'completed' AND EXISTS (SELECT 1 FROM audit a WHERE a.investigation_id = i.id))::int AS audited, (SELECT count(*) FROM audit)::int AS audit")]);
  const audit = await q('SELECT event_id, at, action, result, run_id FROM audit WHERE user_id IS NOT NULL ORDER BY at DESC LIMIT 12');
  return { health, counts, latestPr: (pr?.pr_url as string) ?? null, last: last ? { id: last.id as string, runId: last.private ? null : String(last.run_id), at: (last.completed_at as Date).toISOString() } : null, audit: audit.map((a) => ({ ...a, at: a.at.toISOString(), run_id: null })), app: { commit: process.env.GIT_COMMIT ?? 'unknown', deployedAt: process.env.DEPLOYED_AT ?? null, region: process.env.FLY_REGION ?? 'local', machine: process.env.FLY_MACHINE_ID ?? 'local' } };
}
