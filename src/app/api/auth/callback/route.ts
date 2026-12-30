import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { api, appConfig } from '@/lib/githubApp';
import { audit, one, q } from '@/lib/db';
import { startSession } from '@/lib/session';
import { guard } from '@/lib/http';
import { env } from '@/lib/env';

export const GET = guard(async (r: NextRequest) => {
  const fail = (e: string) => NextResponse.redirect(`${env.appUrl}/login?error=${e}`);
  const jar = await cookies(); const [state, verifier] = (jar.get('ft_oauth')?.value ?? '').split('.'); jar.delete({ name: 'ft_oauth', path: '/api/auth' });
  const p = r.nextUrl.searchParams; if (p.get('error')) return fail('denied');
  if (!state || p.get('state') !== state || !p.get('code')) return fail('state');
  const c = (await appConfig())!;
  const t = await fetch('https://github.com/login/oauth/access_token', { method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json' }, signal: AbortSignal.timeout(15_000), body: JSON.stringify({ client_id: c.clientId, client_secret: c.clientSecret, code: p.get('code'), code_verifier: verifier, redirect_uri: `${env.appUrl}/api/auth/callback` }) }).then((x) => x.json());
  if (!t.access_token) return fail('state');
  // The user's own token answers "which repositories may this person see?" once, and is then discarded.
  const gh = api(`Bearer ${t.access_token}`); const me = await gh('GET', '/user');
  const u = (await one<{ id: string }>('INSERT INTO users (github_id, login, avatar_url) VALUES ($1,$2,$3) ON CONFLICT (github_id) DO UPDATE SET login = $2, avatar_url = $3 RETURNING id', [me.id, me.login, me.avatar_url]))!;
  const found: any[] = [];
  for (const i of (await gh('GET', '/user/installations?per_page=30')).installations) for (let page = 1; page <= 3; page++) {
    const { repositories } = await gh('GET', `/user/installations/${i.id}/repositories?per_page=100&page=${page}`);
    found.push(...repositories.map((x: any) => ({ x, i: i.id }))); if (repositories.length < 100) break;
  }
  await q('DELETE FROM available_repos WHERE user_id = $1', [u.id]);
  for (const { x, i } of found) await q('INSERT INTO available_repos VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING', [u.id, x.id, x.full_name, x.private, !!x.permissions?.push, x.default_branch, i]);
  await startSession(u.id, r.headers.get('user-agent')); await audit({ userId: u.id, action: 'auth.signed_in', result: 'success' });
  return NextResponse.redirect(`${env.appUrl}${found.length ? '/dashboard' : '/repos'}`);
});
