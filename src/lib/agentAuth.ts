import type { NextRequest } from 'next/server';
import { verifyRequest } from '@shared/signing';
import { HttpError, readBody } from './http';
import { env } from './env';
export async function fromAgent(r: NextRequest, max?: number): Promise<unknown> {
  const body = await readBody(r, max);
  if (!verifyRequest(env.agentSecret, r.method, r.nextUrl.pathname, body, r.headers.get('x-failtrace-timestamp'), r.headers.get('x-failtrace-signature'))) throw new HttpError(401, 'Bad signature.');
  return JSON.parse(body);
}
