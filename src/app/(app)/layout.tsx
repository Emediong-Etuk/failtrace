import { requireUser } from '@/lib/session';
import { Logo } from '@/components/ui';
import { Nav } from '@/components/nav';
import { Tour } from '@/components/tour';
export const dynamic = 'force-dynamic';
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser();
  return <div className="lg:grid lg:grid-cols-[232px_1fr]"><a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-raised focus:px-4 focus:py-2">Skip to content</a>
    <aside className="border-line lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:border-r"><div className="flex h-16 items-center justify-between px-5"><Logo /><span className="lg:hidden"><Tour kind="app" /></span></div><Nav /><div className="mt-auto hidden items-center justify-between gap-2 border-t border-line p-4 lg:flex"><span className="truncate text-sm text-dim">{u.login}</span><Tour kind="app" /></div></aside>
    <main id="main" className="mx-auto w-full min-w-0 max-w-6xl px-5 py-8 lg:px-10 lg:py-10">{children}</main></div>;
}
