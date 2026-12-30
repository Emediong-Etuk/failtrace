import Link from 'next/link';
import { q } from '@/lib/db';
import { requireUser } from '@/lib/session';
import { appConfig } from '@/lib/githubApp';
import { Badge, Empty, Head } from '@/components/ui';
import { Action, IndexProgress } from '@/components/client';
import type { Repo } from '@/lib/service';
export const metadata = { title: 'Repositories' };
export default async function Page() {
  const u = await requireUser();
  const [mine, avail, app] = await Promise.all([q<Repo>('SELECT * FROM repositories WHERE user_id = $1 AND removed_at IS NULL ORDER BY full_name', [u.id]), q('SELECT a.* FROM available_repos a WHERE a.user_id = $1 AND a.can_push AND NOT EXISTS (SELECT 1 FROM repositories r WHERE r.user_id = $1 AND r.github_id = a.github_id AND r.removed_at IS NULL) ORDER BY a.full_name LIMIT 200', [u.id]), appConfig()]);
  const install = app ? `https://github.com/apps/${app.slug}/installations/new` : '#';
  return <><Head title="Repositories" actions={<span className="flex flex-wrap gap-2"><a className="btn" href="/api/auth/login">Refresh list</a><a className="btn btn-main" href={install}>Add on GitHub</a></span>}>GitHub controls which repositories FailTrace can see. Connect the ones you want watched.</Head>
    {mine.length > 0 && <ul className="mb-10 grid gap-4 md:grid-cols-2">{mine.map((r) => <li key={r.id} className="panel p-5"><div className="mb-3 flex items-start justify-between gap-3"><Link className="min-w-0 break-words font-mono text-sm hover:underline" href={`/repos/${r.id}`}>{r.full_name}</Link><Badge tone={r.index_status === 'ready' ? 'ok' : r.index_status === 'failed' ? 'bad' : 'warn'}>{r.index_status === 'ready' ? 'Indexed' : r.index_status === 'failed' ? 'Indexing failed' : 'Indexing'}</Badge></div><IndexProgress id={r.id} status={r.index_status} progress={r.index_progress} />{r.profile && <p className="text-sm text-dim">{[r.profile.language, ...(r.profile.frameworks ?? []), r.profile.packageManager].filter(Boolean).join(', ')}</p>}</li>)}</ul>}
    <h2 className="mb-4 text-lg font-semibold">Available to connect</h2>
    {avail.length ? <ul className="panel divide-y divide-line">{avail.map((a) => <li key={a.github_id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"><span className="min-w-0 break-words font-mono text-sm">{a.full_name} {a.private && <Badge>private</Badge>}</span><Action url="/api/repos" body={{ githubId: Number(a.github_id) }} to="/repos/:id">Connect</Action></li>)}</ul> : <Empty title="No more repositories" href={install} cta="Choose repositories on GitHub">Install the FailTrace GitHub App on the repositories you want, and they will appear here.</Empty>}</>;
}
