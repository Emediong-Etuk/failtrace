import Link from 'next/link';
import { q } from '@/lib/db';
import { requireUser } from '@/lib/session';
import { Empty, Head, Status, when } from '@/components/ui';
import type { Investigation } from '@/lib/service';
export const metadata = { title: 'Incident memory' };
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const u = await requireUser(); const s = String((await searchParams).q ?? '').slice(0, 100);
  const rows = await q<Investigation>(`SELECT i.*, r.full_name FROM investigations i JOIN repositories r ON r.id = i.repository_id WHERE i.user_id = $1 AND i.status = 'completed' AND ($2 = '' OR strpos(lower((i.report->'error'->>'headline') || ' ' || (i.report->'diagnosis'->>'root_cause') || ' ' || r.full_name), lower($2)) > 0) ORDER BY (i.fix_status = 'verified') DESC, i.created_at DESC LIMIT 100`, [u.id, s]);
  return <><Head title="Incident memory">Each finished investigation is stored in Pinecone, in a space only its own repository can search.</Head>
    <form className="mb-6 flex max-w-xl gap-2"><label htmlFor="q" className="sr-only">Search incidents</label><input id="q" name="q" defaultValue={s} className="field" placeholder="Search errors and causes" /><button className="btn">Search</button></form>
    {rows.length ? <ul className="space-y-3">{rows.map((i) => <li key={i.id}><Link href={`/investigations/${i.id}`} className="panel block p-4 transition-colors hover:border-faint"><span className="flex flex-wrap items-start justify-between gap-3"><code className="min-w-0 flex-1 basis-60 break-words font-mono text-[13px] text-bad">{i.report!.error.headline}</code><Status s={i.fix_status === 'verified' || i.fix_status === 'rejected' ? i.fix_status : 'unverified'} /></span><span className="mt-2 line-clamp-2 text-sm text-dim">{i.report!.diagnosis.root_cause}</span><span className="mt-2 block font-mono text-xs text-faint">{i.id.slice(0, 8)} · {i.full_name} · {when(i.created_at)}</span></Link></li>)}</ul> : <Empty title={s ? 'No incident matches that' : 'Memory is empty'}>{s ? 'Try part of the error message.' : 'Finished investigations are saved here so the same failure is quicker to solve next time.'}</Empty>}</>;
}
