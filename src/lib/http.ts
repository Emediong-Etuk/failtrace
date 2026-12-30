import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { currentUser, type User } from './session';
import { allowed } from './db';
import { env } from './env';

export class HttpError extends Error { constructor(readonly status: number, m: string) { super(m); } }
export const clientIp = (r: NextRequest) => r.headers.get('fly-client-ip') ?? 'local';
type Ctx = { params: Promise<Record<string, string>> };
export function guard(fn: (r: NextRequest, p: Record<string, string>) => Promise<Response>) {
  return async (r: NextRequest, c: Ctx) => {
    try { return await fn(r, (await c.params) ?? {}); } catch (e) {
      if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
      if (e instanceof z.ZodError || e instanceof SyntaxError) return NextResponse.json({ error: 'That request is not valid.' }, { status: 400 });
      if (e && typeof e === 'object' && 'digest' in e) throw e;
      console.error(r.method, r.nextUrl.pathname, e instanceof Error ? e.message : e);
      return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
    }
  };
}
/** Signed-in route. Writes must come from our own pages: SameSite cookies plus an exact Origin match. */
export function authed(fn: (r: NextRequest, u: User, p: Record<string, string>) => Promise<Response>, limit = 60) {
  return guard(async (r, p) => {
    const write = r.method !== 'GET';
    if (write && r.headers.get('origin') !== new URL(env.appUrl).origin) throw new HttpError(403, 'Cross-site request refused.');
    const u = await currentUser(); if (!u) throw new HttpError(401, 'Please sign in.');
    if (write && !(await allowed(`w:${u.id}:${r.nextUrl.pathname.split("/").at(-1)!.replace(/^[0-9a-f-]{36}$/, "id")}`, limit, 60))) throw new HttpError(429, 'Too many requests. Please wait a minute.');
    for (const v of Object.values(p)) if (!z.uuid().safeParse(v).success) throw new HttpError(404, 'Not found.');
    return fn(r, u, p);
  });
}
export const json = (b: unknown, status = 200) => NextResponse.json(b, { status });
export async function readBody(r: NextRequest, max = 1_000_000): Promise<string> {
  if (Number(r.headers.get('content-length') ?? 0) > max) throw new HttpError(413, 'Too large.');
  const parts: Uint8Array[] = []; let n = 0;
  if (r.body) for await (const c of r.body as unknown as AsyncIterable<Uint8Array>) { n += c.length; if (n > max) throw new HttpError(413, 'Too large.'); parts.push(c); }
  return Buffer.concat(parts).toString('utf8');
}
