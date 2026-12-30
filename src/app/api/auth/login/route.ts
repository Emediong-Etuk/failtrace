import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { createHash } from 'node:crypto';
import { appConfig } from '@/lib/githubApp';
import { random } from '@/lib/crypto';
import { allowed } from '@/lib/db';
import { clientIp, guard } from '@/lib/http';
import { env } from '@/lib/env';

export const GET = guard(async (r: NextRequest) => {
  const c = await appConfig(); if (!c) return NextResponse.redirect(`${env.appUrl}/login?error=setup`);
  if (!(await allowed(`login:${clientIp(r)}`, 20, 300))) return NextResponse.redirect(`${env.appUrl}/login?error=rate`);
  const state = random(), verifier = random(48);
  (await cookies()).set('ft_oauth', `${state}.${verifier}`, { httpOnly: true, secure: env.appUrl.startsWith('https'), sameSite: 'lax', path: '/api/auth', maxAge: 600 });
  const q = new URLSearchParams({ client_id: c.clientId, redirect_uri: `${env.appUrl}/api/auth/callback`, state, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' });
  return NextResponse.redirect(`https://github.com/login/oauth/authorize?${q}`);
});
