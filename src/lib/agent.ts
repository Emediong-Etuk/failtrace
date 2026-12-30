import { signRequest } from '@shared/signing';
import type { Job } from '@shared/types';
import { env } from './env';

/** The agent Sprite's URL is private: Fly checks the Sprite token, then the agent checks our signature. */
export async function agent(method: 'GET' | 'POST', path: string, body?: unknown, timeoutMs = 30_000): Promise<any> {
  if (!env.agentUrl) throw new Error('agent is not configured');
  const b = body === undefined ? '' : JSON.stringify(body);
  const r = await fetch(env.agentUrl + path, { method, body: b || undefined, redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(timeoutMs), headers: { accept: 'application/json', 'content-type': 'application/json', ...(env.spriteToken ? { authorization: `Bearer ${env.spriteToken}` } : {}), ...signRequest(env.agentSecret, method, path, b) } });
  if (!r.ok) throw new Error(`agent responded ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}
export const dispatch = (job: Job) => agent('POST', '/jobs', job);
export const namespace = (userId: string, githubRepoId: number | string) => `t_${userId}_r_${githubRepoId}`;

export type Health = { ok: boolean; checkedAt: string; error?: string; uptimeS?: number; connectors?: Record<string, { ok: boolean; ms: number; error?: string }> };
let last: { at: number; v: Promise<Health> } | null = null;
/** Cached, so anonymous visitors cannot keep the Sprite awake. */
export function agentHealth(): Promise<Health> {
  if (!last || Date.now() - last.at > 300_000) last = { at: Date.now(), v: agent('GET', '/health', undefined, 25_000).then((h) => ({ ...h, checkedAt: new Date().toISOString() }), (e) => { if (last) last.at = Date.now() - 270_000; return { ok: false, checkedAt: new Date().toISOString(), error: /not configured/.test(e.message) ? 'Not configured' : 'Unreachable' }; }) };
  return last.v;
}
