import { q } from '@/lib/db';
import { requireUser } from '@/lib/session';
import { appConfig } from '@/lib/githubApp';
import { Badge, Head, when } from '@/components/ui';
import { Action } from '@/components/client';
export const metadata = { title: 'Settings' };
export default async function Page() {
  const u = await requireUser(); const [ss, app] = await Promise.all([q('SELECT public_id, user_agent, last_seen FROM sessions WHERE user_id = $1 AND expires_at > now() ORDER BY last_seen DESC', [u.id]), appConfig()]);
  const perms = [['Workflow runs and logs', 'Read', 'Finding and explaining failures'], ['Code', 'Read, write after approval', 'Inspecting the repository, and creating the branch for an approved fix'], ['Pull requests', 'Read, write after approval', 'Opening an approved draft and checking its result'], ['Checks', 'Read', 'Seeing whether CI passed on a fix']];
  return <><Head title="Settings and permissions" actions={<Action url="/api/auth/logout" to="/">Sign out</Action>}>Signed in with GitHub as {u.login}.</Head>
    <section className="mb-10"><h2 className="mb-1 text-lg font-semibold">What FailTrace can do on GitHub</h2><p className="mb-4 text-sm text-dim">Investigations use read-only tokens. A token that can write is created only when you approve a fix.</p><ul className="panel divide-y divide-line">{perms.map(([a, b, c]) => <li key={a} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"><span><span className="block">{a}</span><span className="text-dim">{c}</span></span><Badge>{b}</Badge></li>)}</ul>{app && <a className="btn mt-4" href={`https://github.com/apps/${app.slug}/installations/new`}>Manage or uninstall on GitHub</a>}</section>
    <section className="mb-10"><h2 className="mb-4 text-lg font-semibold">Sessions</h2><ul className="panel divide-y divide-line">{ss.map((s) => <li key={s.public_id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"><span className="min-w-0 flex-1 basis-60"><span className="block truncate">{s.user_agent ?? 'Unknown browser'}</span><span className="text-xs text-faint">Last used {when(s.last_seen)}</span></span>{s.public_id === u.session ? <Badge tone="ok">This session</Badge> : <Action method="DELETE" url={`/api/sessions/${s.public_id}`}>End session</Action>}</li>)}</ul></section>
    <section><h2 className="mb-2 text-lg font-semibold">Account recovery</h2><p className="max-w-2xl text-sm text-dim">FailTrace has no password of its own. If you lose access, recover your GitHub account and sign in again; your repositories and history will be here.</p></section></>;
}
