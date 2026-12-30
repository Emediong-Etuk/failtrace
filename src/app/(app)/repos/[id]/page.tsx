import { notFound } from 'next/navigation';
import { q } from '@/lib/db';
import { requireUser } from '@/lib/session';
import { Head } from '@/components/ui';
import { Action, FailedRuns, IndexProgress } from '@/components/client';
import { InvestigationList } from '@/components/list';
import { ownRepo, type Investigation } from '@/lib/service';
export const metadata = { title: 'Repository' };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser(); const { id } = await params; const r = await ownRepo(u.id, id).catch(() => notFound());
  const inv = await q<Investigation>('SELECT i.*, r.full_name FROM investigations i JOIN repositories r ON r.id = i.repository_id WHERE r.id = $1 ORDER BY i.created_at DESC LIMIT 20', [r.id]); const p = r.profile;
  const rows: [string, string][] = p ? [['Language', p.language], ['Frameworks', p.frameworks?.join(', ') || 'None detected'], ['Package manager', p.packageManager ?? 'None detected'], ['Test command', p.testCommand ?? 'None detected'], ['Node version', p.node], ['Source folders', p.sourceDirs?.join(', ') || 'Root only'], ['Workflows', p.workflows?.join(', ') || 'None'], ['Documentation', p.docs?.join(', ') || 'None'], ['In memory', `${p.sections} sections from ${p.files} files`]] : [];
  return <><Head title={r.full_name} actions={<span className="flex flex-wrap gap-2"><Action url={`/api/repos/${r.id}/reindex`} done="Indexing started">Index again</Action><Action method="DELETE" url={`/api/repos/${r.id}`} to="/repos" confirm="FailTrace will stop watching this repository.">Disconnect</Action></span>}>{r.access === 'connector' ? 'Read through the Fly.io GitHub connector.' : 'Read with one-hour tokens limited to this repository.'}</Head>
    <div className="mb-8 max-w-md"><IndexProgress id={r.id} status={r.index_status} progress={r.index_progress} />{r.index_status === 'failed' && <p className="text-sm text-bad">Indexing failed. Investigations still work, without code context from memory.</p>}</div>
    <div className="mb-10 grid gap-8 lg:grid-cols-2"><section><h2 className="mb-3 text-lg font-semibold">What FailTrace found</h2>{rows.length ? <dl className="panel divide-y divide-line text-sm">{rows.map(([k, v]) => <div key={k} className="grid grid-cols-[9rem_1fr] gap-3 px-4 py-2.5"><dt className="text-faint">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>)}</dl> : <p className="text-sm text-dim">This appears once indexing finishes.</p>}
      <div className="panel mt-4 flex flex-wrap items-center justify-between gap-3 p-4 text-sm"><span>Investigate failures automatically: <strong className="font-medium">{r.auto_investigate ? 'on' : 'off'}</strong></span><Action method="PATCH" url={`/api/repos/${r.id}`} body={{ auto: !r.auto_investigate }}>Turn {r.auto_investigate ? 'off' : 'on'}</Action></div></section>
      <section><h2 className="mb-1 text-lg font-semibold">Failed runs on GitHub</h2><FailedRuns repoId={r.id} /></section></div>
    {inv.length > 0 && <><h2 className="mb-4 text-lg font-semibold">Investigations</h2><InvestigationList items={inv} /></>}</>;
}
