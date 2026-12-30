import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { appConfig } from '@/lib/githubApp';
export const metadata = { title: 'Sign in' };
export const dynamic = 'force-dynamic';
const E: Record<string, string> = { denied: 'GitHub sign-in was cancelled.', state: 'That sign-in link expired. Please try again.', rate: 'Too many attempts. Please wait a few minutes.', setup: 'Sign-in is not set up on this server yet.' };
export default async function Page({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await currentUser()) redirect('/dashboard'); const e = E[(await searchParams).error ?? '']; const ready = !!(await appConfig());
  return <main className="mx-auto max-w-sm px-5 py-24"><h1 className="text-2xl font-semibold">Sign in to FailTrace</h1><p className="mb-6 mt-2 text-sm text-dim">New here? The same button creates your account. There is no password to set.</p>{e && <p role="alert" className="mb-4 rounded-lg border border-bad/30 bg-bad/10 px-3 py-2 text-sm text-bad">{e}</p>}{ready ? <a className="btn btn-main w-full" href="/api/auth/login">Continue with GitHub</a> : <p className="panel p-4 text-sm text-dim">Sign-in is being set up. You can explore the sample now.</p>}<Link className="btn mt-3 w-full" href="/try/sample-investigation">Explore the sample without signing in</Link><p className="mt-6 text-xs leading-relaxed text-faint">You choose which repositories FailTrace can see. It reads until you approve a fix, and it never merges.</p></main>;
}
