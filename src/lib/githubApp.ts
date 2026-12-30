import { createSign } from 'node:crypto';
import { one, q } from './db';
import { open, seal } from './crypto';
import type { Gh } from '@shared/github';

export type AppConfig = { id: number; slug: string; clientId: string; clientSecret: string; webhookSecret: string; pem: string };
let cached: AppConfig | null = null;
export async function appConfig(): Promise<AppConfig | null> {
  if (cached) return cached;
  const r = await one<{ value: string }>("SELECT value FROM config WHERE key = 'github_app'"); return (cached = r ? (JSON.parse(open(r.value)) as AppConfig) : null);
}
/** Set once. Re-running setup cannot replace a working App. */
export async function saveAppConfig(c: AppConfig) { return (await q("INSERT INTO config (key, value) VALUES ('github_app', $1) ON CONFLICT DO NOTHING RETURNING key", [seal(JSON.stringify(c))])).length === 1; }

export class GitHubError extends Error { constructor(readonly status: number, m: string) { super(`GitHub responded ${status}: ${m.slice(0, 200)}`); } }
export const api = (auth: string): Gh => async (method, path, body) => {
  const r = await fetch('https://api.github.com' + path, { method, signal: AbortSignal.timeout(20_000), cache: 'no-store', headers: { authorization: auth, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'failtrace', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new GitHubError(r.status, await r.text());
  return r.status === 204 ? null : r.json();
};
function jwt(c: AppConfig) {
  const b = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url'); const now = Math.floor(Date.now() / 1000);
  const d = `${b({ alg: 'RS256', typ: 'JWT' })}.${b({ iat: now - 60, exp: now + 540, iss: String(c.id) })}`;
  return `${d}.${createSign('RSA-SHA256').update(d).sign(c.pem, 'base64url')}`;
}
const READ = { contents: 'read', actions: 'read', metadata: 'read', checks: 'read', pull_requests: 'read' };
const WRITE = { contents: 'write', pull_requests: 'write', metadata: 'read' };
/** A one-hour token for a single repository. Write access is only requested by the approval path. */
export async function repoToken(installationId: number, githubRepoId: number, mode: 'read' | 'write'): Promise<string> {
  const c = await appConfig(); if (!c) throw new Error('GitHub App is not configured');
  return (await api(`Bearer ${jwt(c)}`)('POST', `/app/installations/${installationId}/access_tokens`, { repository_ids: [githubRepoId], permissions: mode === 'read' ? READ : WRITE })).token;
}
export async function repoApi(r: { installation_id: number; github_id: number }, mode: 'read' | 'write') { return api(`Bearer ${await repoToken(Number(r.installation_id), Number(r.github_id), mode)}`); }
