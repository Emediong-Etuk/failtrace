import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { appConfig } from '@/lib/githubApp';
import { random, sha256 } from '@/lib/crypto';
import { allowed } from '@/lib/db';
import { clientIp, guard, HttpError } from '@/lib/http';
import { env } from '@/lib/env';

/** One-time owner setup. Returns a page that posts a GitHub App manifest, so nobody has to copy keys by hand. */
export const GET = guard(async (r: NextRequest) => {
  if (!(await allowed(`setup:${clientIp(r)}`, 10, 600))) throw new HttpError(429, 'Too many attempts.');
  const k = r.nextUrl.searchParams.get('key') ?? '';
  if (env.setupToken.length < 24 || !timingSafeEqual(Buffer.from(sha256(k)), Buffer.from(sha256(env.setupToken)))) throw new HttpError(404, 'Not found.');
  if (await appConfig()) throw new HttpError(409, 'The GitHub App is already set up.');
  const state = random(); (await cookies()).set('ft_setup', state, { httpOnly: true, secure: env.appUrl.startsWith('https'), sameSite: 'lax', path: '/api/setup', maxAge: 3600 });
  const manifest = { name: `FailTrace ${random(3).replace(/[^a-zA-Z0-9]/g, 'x')}`, url: env.appUrl, redirect_url: `${env.appUrl}/api/setup/callback`, callback_urls: [`${env.appUrl}/api/auth/callback`], setup_url: `${env.appUrl}/api/auth/login`, setup_on_update: true, public: true, request_oauth_on_install: false,
    hook_attributes: { url: `${env.appUrl}/api/webhooks/github`, active: true }, default_permissions: { actions: 'read', checks: 'read', contents: 'write', metadata: 'read', pull_requests: 'write' }, default_events: ['workflow_run', 'pull_request'] };
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  return new NextResponse(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Set up FailTrace</title><style>body{font:16px/1.6 system-ui;background:#0a0b0d;color:#e7e9ee;display:grid;place-items:center;min-height:100vh;margin:0}main{max-width:30rem;padding:2rem}button{font:inherit;font-weight:600;padding:.7rem 1.2rem;border:0;border-radius:8px;background:#e7e9ee;color:#0a0b0d;cursor:pointer}p{color:#9aa1ad}</style><main><h1>Create the FailTrace GitHub App</h1><p>GitHub will ask you to confirm a name. The keys come straight back to this server and are stored encrypted.</p><form method="post" action="https://github.com/settings/apps/new?state=${state}"><input type="hidden" name="manifest" value="${esc(JSON.stringify(manifest))}"><button>Continue on GitHub</button></form></main>`,
    { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action https://github.com; frame-ancestors 'none'" } });
});
