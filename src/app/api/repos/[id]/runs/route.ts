import { authed, json } from '@/lib/http';
import { ownRepo, repoReader } from '@/lib/service';
export const GET = authed(async (_r, u, p) => {
  const x = await ownRepo(u.id, p.id!); const d = await (await repoReader(x))('GET', `/repos/${x.full_name}/actions/runs?status=failure&per_page=20`);
  return json({ runs: d.workflow_runs.map((w: any) => ({ id: w.id, name: w.name, title: w.display_title, branch: w.head_branch, sha: w.head_sha.slice(0, 7), at: w.created_at })) });
});
