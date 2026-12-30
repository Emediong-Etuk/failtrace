import { z } from 'zod';
import { fromAgent } from '@/lib/agentAuth';
import { audit, one } from '@/lib/db';
import { guard, HttpError, json } from '@/lib/http';
import { repoToken } from '@/lib/githubApp';
/** Read-only token for the one repository an unfinished job is about. */
export const POST = guard(async (r) => {
  const { jobId } = z.object({ jobId: z.uuid() }).parse(await fromAgent(r));
  const j = await one(`SELECT r.id, r.user_id, r.installation_id, r.github_id FROM repositories r LEFT JOIN investigations i ON i.repository_id = r.id AND i.id = $1 WHERE r.removed_at IS NULL AND r.access = 'installation' AND ((r.index_job = $1 AND r.index_status = 'running') OR i.status IN ('queued','running'))`, [jobId]);
  if (!j) throw new HttpError(404, 'No such active job.');
  const token = await repoToken(Number(j.installation_id), Number(j.github_id), 'read');
  await audit({ userId: j.user_id, repositoryId: j.id, action: 'github.token_issued', result: 'read-only', evidenceRef: `job:${jobId}` });
  return json({ token });
});
