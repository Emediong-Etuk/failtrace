import { spawn, type ChildProcess } from 'node:child_process';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { Pool } from 'pg';
import { signRequest, verifyRequest } from '../../shared/signing';
import type { Report } from '../../shared/types';

/** The real built web server on a real Postgres, with a stand-in for the agent Sprite that checks signatures like the real one. */
export const SECRET = 's'.repeat(40), HOOK = 'hook-secret';
export type Stack = Awaited<ReturnType<typeof stack>>;
export async function stack(port: number, dbUrl = process.env.TEST_DATABASE_URL ?? 'postgres://ft:ft@127.0.0.1:5432/ft_test') {
  const url = `http://localhost:${port}`; const seen: { path: string; body: any }[] = []; const state = { failPr: false, checks: [] as any[], pull: { merged: false, state: 'open' } };
  const agent = createServer(async (q, r) => {
    let b = ''; for await (const c of q) b += c; const path = q.url!; const send = (c: number, x: unknown) => { r.writeHead(c, { 'content-type': 'application/json' }); r.end(JSON.stringify(x)); };
    if (!verifyRequest(SECRET, q.method!, path, b, q.headers['x-failtrace-timestamp'] as string, q.headers['x-failtrace-signature'] as string)) return send(401, {});
    if (path === '/health') return send(200, { ok: true, uptimeS: 5, connectors: Object.fromEntries(['github', 'pinecone', 'llm', 'runner'].map((k) => [k, { ok: true, ms: 10 }])) });
    const body = JSON.parse(b); seen.push({ path, body });
    if (path === '/pr') return state.failPr ? send(502, { error: 'github' }) : setTimeout(() => send(200, { url: `https://github.com/${body.repo}/pull/4`, number: 4, branch: 'failtrace/fix-1' }), 150);
    if (path === '/github') return send(200, body.path.includes('/pulls/') ? { ...state.pull, head: { sha: 'b'.repeat(40) } } : body.path.includes('check-runs') ? { check_runs: state.checks } : { workflow_runs: [{ id: 91, name: 'CI', display_title: 'Change totals', head_branch: 'main', head_sha: 'c'.repeat(40), created_at: '2026-12-30T10:00:00Z' }] });
    send(path === '/jobs' ? 202 : 200, { ok: true });
  });
  await new Promise<void>((r) => agent.listen(port + 1, r));
  const db = new Pool({ connectionString: dbUrl, max: 4 }); await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  process.env.APP_KEY = 'k'.repeat(40);
  const env = { ...process.env, PORT: String(port), HOSTNAME: '127.0.0.1', NODE_ENV: 'production', DATABASE_URL: dbUrl, APP_URL: url, APP_KEY: 'k'.repeat(40), AGENT_SECRET: SECRET, AGENT_URL: `http://127.0.0.1:${port + 1}`, SETUP_TOKEN: 'setup-token-for-tests-only', CONNECTOR_REPO: 'acme/shop' };
  let log = ''; const app: ChildProcess = spawn('node', ['server.js'], { cwd: '.next/standalone', env: env as NodeJS.ProcessEnv, stdio: 'pipe' }); app.stdout!.on('data', (d) => (log += d)); app.stderr!.on('data', (d) => (log += d));
  for (let i = 0; ; i++) { try { if ((await fetch(`${url}/api/health`)).ok) break; } catch { /* starting */ } if (i > 100) throw new Error('server did not start:\n' + log); await new Promise((r) => setTimeout(r, 200)); }
  const { seal, sha256 } = await import('../../src/lib/crypto'); const pem = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
  await db.query("INSERT INTO config (key, value) VALUES ('github_app', $1)", [seal(JSON.stringify({ id: 1, slug: 'failtrace-test', clientId: 'cid', clientSecret: 'client-secret-value', webhookSecret: HOOK, pem }))]);
  let gid = 100;
  const user = async (login: string) => { const id = (await db.query('INSERT INTO users (github_id, login) VALUES ($1,$2) RETURNING id', [gid++, login])).rows[0].id as string; const t = randomBytes(32).toString('base64url'); await db.query("INSERT INTO sessions (id_hash, user_id, user_agent, expires_at) VALUES ($1,$2,'Test browser', now() + interval '1 day')", [sha256(t), id]); return { id, cookie: `ft=${t}`, token: t }; };
  const repo = async (userId: string, githubId: number, name = 'acme/shop') => (await db.query("INSERT INTO repositories (user_id, github_id, full_name, private, default_branch, access, index_status, index_progress) VALUES ($1,$2,$3,false,'main','connector','ready',100) RETURNING id", [userId, githubId, name])).rows[0].id as string;
  const signed = (path: string, body: unknown, secret = SECRET) => { const b = JSON.stringify(body); return fetch(url + path, { method: 'POST', body: b, headers: signRequest(secret, 'POST', path, b) }); };
  const call = (u: { cookie: string } | null, method: string, path: string, body?: unknown, origin = url) => fetch(url + path, { method, redirect: 'manual', headers: { ...(u ? { cookie: u.cookie } : {}), origin, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const event = (jobId: string, seq: number, over: object = {}) => ({ jobId, seq, at: new Date().toISOString(), stage: 'analysis', level: 'success', action: 'logs.retrieved', message: 'Retrieved logs', ...over });
  return { url, db, seen, state, user, repo, signed, call, event, logs: () => log, stop: async () => { app.kill('SIGTERM'); agent.closeAllConnections(); agent.close(); await db.end(); } };
}
const cmd = (label: string, exitCode: number, output: string) => ({ label, command: 'npm test', exitCode, durationMs: 1200, output, timedOut: false });
export const report = (over: Partial<Report> = {}): Report => ({
  run: { id: 5, url: 'https://github.com/acme/shop/actions/runs/5', workflow: 'CI', branch: 'main', sha: 'a'.repeat(40), job: 'test', step: 'Test', commitMessage: 'Change totals' },
  error: { headline: 'AssertionError: expected 110 to be 90', excerpt: 'AssertionError: expected 110 to be 90\n  at cart.ts:12', category: 'test-failure', fingerprint: 'f'.repeat(16), files: ['src/cart.ts'] },
  diagnosis: { summary: 'The discount is added instead of subtracted.', root_cause: 'total() uses + where it needs -.', category: 'test-failure', observations: [{ text: 'The test got 110.', evidence: ['E1'] }], hypotheses: [], uncertainties: [], confidence: 'high', fix: { explanation: 'Subtract the discount.', expected_result: 'The test passes.', side_effects: 'None', edits: [] } },
  evidence: [{ id: 'E1', kind: 'log', title: 'test / Test', body: 'AssertionError' }], similar: [],
  reproduction: { status: 'reproduced', reason: 'The same error occurred in the sandbox.', environment: 'Fly Sprite failtrace-runner, Node 22', commands: [cmd('Failing step', 1, 'expected 110 to be 90')] },
  patch: { status: 'validated', diff: '--- a/src/cart.ts\n+++ b/src/cart.ts\n@@ -1,1 +1,1 @@\n-  return a + b;\n+  return a - b;', files: [{ path: 'src/cart.ts', before: 'a + b', after: 'a - b' }], commands: [cmd('Failing step with the fix', 0, 'ok')] },
  timings: { toDiagnosis: 41000, total: 52000, pinecone: 400 }, model: 'simulated', ...over,
});
