import { notFound } from 'next/navigation';
import { q } from '@/lib/db';
import { requireUser } from '@/lib/session';
import { Head, Status } from '@/components/ui';
import { Action, Timeline } from '@/components/client';
import { ReportView } from '@/components/report';
import { ownInvestigation } from '@/lib/service';
export const metadata = { title: 'Investigation' };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser(); const { id } = await params; const i = await ownInvestigation(u.id, id).catch(() => notFound());
  const ev = (await q('SELECT seq, at, stage, level, action, message FROM events WHERE job_id = $1 ORDER BY seq', [id])).map((e) => ({ ...e, at: e.at.toISOString() })) as any[]; const live = i.status === 'queued' || i.status === 'running'; const base = `/api/investigations/${id}`;
  const review = i.report?.patch.files.length ? <div data-tour="approval" className="panel mt-6 p-5">
    {i.fix_status === 'proposed' || i.fix_status === 'creating' ? <><h3 className="font-medium">Your decision</h3><p className="mb-4 mt-1 text-sm text-dim">{i.report.patch.status === 'validated' ? 'The failing step passes with this change.' : 'This change has not been shown to work. Read it carefully.'} Approving opens a draft pull request on <code className="font-mono">{i.full_name}</code>. FailTrace never merges it.</p><div className="flex flex-wrap gap-3"><Action className="btn btn-main" url={`${base}/decision`} body={{ decision: 'approve' }}>Approve and open draft PR</Action><Action url={`${base}/decision`} body={{ decision: 'reject' }}>Reject fix</Action></div></>
      : <><div className="flex flex-wrap items-center gap-3"><Status s={i.fix_status} />{i.pr_url && <a className="text-sm text-info hover:underline" href={i.pr_url} target="_blank" rel="noreferrer">Pull request #{i.pr_number}</a>}</div><p className="my-3 text-sm text-dim">{i.fix_status === 'verified' ? 'CI or a merge confirmed this fix. Future investigations can rely on it.' : i.fix_status === 'approved' ? 'This becomes trusted memory once CI passes on the pull request, or it is merged.' : 'This proposal was rejected and will rank low in memory.'}</p>{i.fix_status === 'approved' && <Action url={`${base}/outcome`}>Check the result</Action>}</>}</div> : null;
  return <><Head title={i.report ? `${i.report.run.workflow || 'Workflow'} failed on ${i.report.run.branch}` : `Run ${i.run_id}`} actions={<Status s={i.status} />}><span className="break-words font-mono text-xs">{i.full_name} · run {i.run_id}</span></Head>
    <div className="grid gap-10 xl:grid-cols-[1fr_290px]"><div className="min-w-0 max-xl:order-2">{i.report ? <ReportView r={i.report} review={review} /> : i.status === 'failed' ? <div className="panel p-6"><h2 className="font-medium">This investigation stopped</h2><p className="mb-4 mt-1 break-words text-sm text-dim">{i.error}</p><Action url={`${base}/retry`}>Try again</Action></div> : <div className="panel p-6 text-sm text-dim">The report appears here when the agent finishes. You can leave this page; the work continues.</div>}</div>
      <aside tabIndex={0} aria-label="Timeline" className="max-xl:order-1 xl:sticky xl:top-10 xl:max-h-[calc(100vh-5rem)] xl:self-start xl:overflow-y-auto"><h2 className="mb-4 text-sm font-medium">Timeline (UTC)</h2><Timeline key={i.status === 'queued' ? 'q' : 'r'} id={id} initial={ev} live={live} /></aside></div></>;
}
