'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Activity, BookMarked, FlaskConical, FolderGit2, Gauge, GitPullRequestDraft, Settings, ShieldCheck } from 'lucide-react';
const L = [['/dashboard', 'Dashboard', Gauge], ['/repos', 'Repositories', FolderGit2, 'nav-repos'], ['/incidents', 'Incident memory', BookMarked, 'nav-incidents'], ['/fixes', 'Proposed fixes', GitPullRequestDraft, 'nav-fixes'], ['/activity', 'Agent activity', Activity], ['/settings', 'Settings', Settings], ['/status', 'System status', ShieldCheck], ['/try/sample-investigation', 'Sample', FlaskConical, 'nav-sample']] as const;
export function Nav() {
  const p = usePathname();
  return <nav aria-label="Main" className="flex gap-1 overflow-x-auto border-b border-line px-3 pb-2 lg:flex-col lg:border-0">{L.map(([h, t, I, tour]) => { const on = p === h || p.startsWith(h + '/'); return <Link key={h} href={h} data-tour={tour} aria-current={on ? 'page' : undefined} className={`flex min-h-10 shrink-0 items-center gap-2.5 rounded-lg px-3 text-sm transition-colors ${on ? 'bg-raised text-ink' : 'text-dim hover:text-ink'}`}><I className="size-4" aria-hidden />{t}</Link>; })}</nav>;
}
