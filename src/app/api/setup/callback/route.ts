import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { saveAppConfig } from '@/lib/githubApp';
import { audit } from '@/lib/db';
import { guard, HttpError } from '@/lib/http';
import { env } from '@/lib/env';
export const GET = guard(async (r: NextRequest) => {
  const jar = await cookies(); const s = jar.get('ft_setup')?.value; jar.delete({ name: 'ft_setup', path: '/api/setup' });
  const code = r.nextUrl.searchParams.get('code') ?? '';
  if (!s || r.nextUrl.searchParams.get('state') !== s || !/^[A-Za-z0-9]{10,100}$/.test(code)) throw new HttpError(400, 'This setup link has expired. Start again.');
  const g = await fetch(`https://api.github.com/app-manifests/${code}/conversions`, { method: 'POST', headers: { accept: 'application/vnd.github+json', 'user-agent': 'failtrace' }, signal: AbortSignal.timeout(15_000) });
  if (!g.ok) throw new HttpError(502, 'GitHub did not finish creating the App. Start again.');
  const a = await g.json();
  if (!(await saveAppConfig({ id: a.id, slug: a.slug, clientId: a.client_id, clientSecret: a.client_secret, webhookSecret: a.webhook_secret, pem: a.pem }))) throw new HttpError(409, 'Already set up.');
  await audit({ action: 'github_app.created', result: 'success', providerRef: `github:app:${a.id}` });
  return NextResponse.redirect(`${env.appUrl}/login?ready=1`);
});
