import { one, q } from '@/lib/db';
import { requireUser } from '@/lib/session';
import { Empty, Head, secs } from '@/components/ui';
import { InvestigateUrl } from '@/components/client';
import { InvestigationList } from '@/components/list';
import type { Investigation } from '@/lib/service';
export const metadata = { title: 'Dashboard' };
export default async function Page() {
  const u = await requireUser();
  const [s, recent] = await Promise.all([one(`SELECT (SELECT count(*)::int FROM repositories WHERE user_id = $1 AND removed_at IS NULL) AS repos, count(*)::int AS total, count(*) FILTER (WHERE status IN ('queued','running'))::int AS active, count(*) FILTER (WHERE report->'reproduction'->>'status' = 'reproduced')::int AS reproduced, count(*) FILTER (WHERE fix_status = 'proposed')::int AS proposed, count(*) FILTER (WHERE pr_url IS NOT NULL)::int AS prs, avg((report->'timings'->>'toDiagnosis')::float) AS avg FROM investigations WHERE user_id = $1`, [u.id]),
    q<Investigation>('SELECT i.*, r.full_name FROM investigations i JOIN repositories r ON r.id = i.repository_id WHERE i.user_id = $1 ORDER BY i.created_at DESC LIMIT 10', [u.id])]);
  const stats = [['Repositories', s.repos], ['Investigations', s.total], ['In progress', s.active], ['Reproduced', s.reproduced], ['Fixes to review', s.proposed], ['Draft PRs', s.prs], ['Average time to diagnosis', s.avg === null ? 'No data yet' : secs(s.avg)]];
  return <><Head title="Dashboard" />
    <dl data-tour="stats" className="panel mb-8 grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-4">{stats.map(([k, v], n) => <div key={k} className={`bg-panel p-4 ${n === 6 ? 'col-span-2' : ''}`}><dt className="text-xs text-faint">{k}</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{v}</dd></div>)}</dl>
    <div className="panel mb-10 p-5"><InvestigateUrl /></div><h2 className="mb-4 text-lg font-semibold">Recent incidents</h2>
    {recent.length ? <InvestigationList items={recent} /> : s.repos ? <Empty title="Nothing has failed yet">FailTrace starts by itself when a workflow fails. You can also pick an older failed run from a repository.</Empty> : <Empty title="Connect your first repository" href="/repos" cta="Choose a repository">FailTrace needs read access to a repository before it can look into its failures.</Empty>}</>;
}
