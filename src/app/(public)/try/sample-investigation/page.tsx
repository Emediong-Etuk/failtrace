import Link from 'next/link';
import { sample } from '@/lib/sample';
import { Badge, Empty, Head, Status, when } from '@/components/ui';
import { ReportView } from '@/components/report';
import { Timeline } from '@/components/client';
import { Tour } from '@/components/tour';
export const metadata = { title: 'Sample investigation' };
export const dynamic = 'force-dynamic';
export default function Page() {
  const s = sample(); if (!s) return <main className="mx-auto max-w-3xl px-5 py-16"><Empty title="The sample is not recorded yet" href="/status" cta="See live system status">This page shows only a real investigation, so it stays empty until one has been recorded.</Empty></main>;
  return <main className="mx-auto max-w-6xl px-5 py-10"><div className="mb-8 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-info/30 bg-info/5 px-4 py-3 text-sm"><Badge tone="info">Prerecorded</Badge><span className="text-dim">A real investigation from {when(s.recordedAt)}. Nothing runs when you open this page.</span><Link className="text-info hover:underline" href="/status">Live status</Link></div>
    <Head title={`${s.report.run.workflow} failed on ${s.report.run.branch}`} actions={<Tour kind="sample" />}><span className="break-words font-mono text-xs">{s.repo} · run {s.report.run.id}</span></Head>
    <div className="grid gap-10 xl:grid-cols-[1fr_290px]"><div className="min-w-0 max-xl:order-2"><ReportView r={s.report} review={<div data-tour="approval" className="panel mt-6 p-5"><h3 className="mb-2 font-medium">Human decision</h3><div className="flex flex-wrap items-center gap-3 text-sm"><Status s={s.fixStatus} />{s.prUrl ? <a className="text-info hover:underline" href={s.prUrl} target="_blank" rel="noreferrer">Open the pull request on GitHub</a> : <span className="text-dim">No pull request was opened.</span>}</div><p className="mt-3 text-sm text-dim">In your own account, this is where you approve or reject the fix.</p></div>} /></div><aside tabIndex={0} aria-label="Timeline" className="max-xl:order-1 xl:sticky xl:top-6 xl:max-h-[calc(100vh-3rem)] xl:self-start xl:overflow-y-auto"><h2 className="mb-4 text-sm font-medium">Recorded timeline (UTC)</h2><Timeline initial={s.events} /></aside></div></main>;
}
