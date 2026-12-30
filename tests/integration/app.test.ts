import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HOOK, report, stack, type Stack } from '../support/stack';

let s: Stack, a: Awaited<ReturnType<Stack['user']>>, b: typeof a, ra: string; let run = 1000;
beforeAll(async () => { s = await stack(4310); a = await s.user('alice'); b = await s.user('bob'); ra = await s.repo(a.id, 77); await s.repo(b.id, 88, 'acme/shop-b'); }, 60_000);
afterAll(() => { if (process.env.SHOW_LOGS) console.log(s?.logs()); return s?.stop(); });
const hook = (body: object, o: { id?: string; secret?: string; event?: string } = {}) => { const t = JSON.stringify(body); return fetch(s.url + '/api/webhooks/github', { method: 'POST', body: t, headers: { 'x-github-event': o.event ?? 'workflow_run', 'x-github-delivery': o.id ?? crypto.randomUUID(), 'x-hub-signature-256': 'sha256=' + createHmac('sha256', o.secret ?? HOOK).update(t).digest('hex') } }); };
const failure = (id: number, branch = 'main', conclusion = 'failure') => ({ action: 'completed', repository: { id: 77, full_name: 'acme/shop' }, workflow_run: { id, conclusion, head_branch: branch } });
const start = async () => (await (await s.call(a, 'POST', '/api/investigations', { repositoryId: ra, runId: ++run })).json()).id as string;
const finish = (id: string, over = {}) => s.signed('/api/agent/events', s.event(id, 9, { stage: 'complete', action: 'investigation.completed', outcome: { kind: 'report', report: report(over) } }));
const row = async (id: string) => (await s.db.query('SELECT * FROM investigations WHERE id = $1', [id])).rows[0];

describe('webhooks', () => {
  it('rejects a missing, wrong or tampered signature', async () => { expect((await hook(failure(1), { secret: 'wrong' })).status).toBe(401); expect((await fetch(s.url + '/api/webhooks/github', { method: 'POST', body: '{}' })).status).toBe(401); });
  it('starts one investigation however many times a failure is delivered', async () => {
    const id = crypto.randomUUID(); await Promise.all([hook(failure(2), { id }), hook(failure(2), { id }), hook(failure(2)), hook(failure(2)), hook(failure(2))]);
    expect((await s.db.query('SELECT count(*)::int n FROM investigations WHERE run_id = 2')).rows[0].n).toBe(1); expect(s.seen.filter((x) => x.path === '/jobs' && x.body.runId === 2)).toHaveLength(1);
  });
  it('ignores passing runs, unknown repositories and FailTrace’s own branches', async () => { await hook(failure(3, 'main', 'success')); await hook(failure(4, 'failtrace/fix-1')); await hook({ ...failure(5), repository: { id: 999, full_name: 'x/y' } }); expect((await s.db.query('SELECT count(*)::int n FROM investigations WHERE run_id IN (3,4,5)')).rows[0].n).toBe(0); });
  it('refuses malformed payloads', async () => { expect((await hook({ action: 'completed', repository: { id: 'x' } })).status).toBe(400); });
});

describe('access control', () => {
  it('needs a session for every private page and API', async () => { for (const p of ['/dashboard', '/repos', '/incidents', '/fixes', '/activity', '/settings']) expect((await s.call(null, 'GET', p)).headers.get('location'), p).toContain('/login'); expect((await s.call(null, 'POST', '/api/investigations', { url: 'x' })).status).toBe(401); });
  it('hides one tenant’s data from another', async () => {
    const id = await start(); await finish(id);
    expect((await s.call(b, 'GET', `/api/investigations/${id}/events`)).status).toBe(404); expect((await s.call(b, 'POST', `/api/investigations/${id}/decision`, { decision: 'approve' })).status).toBe(404); expect((await s.call(b, 'GET', `/api/repos/${ra}/runs`)).status).toBe(404); expect((await s.call(b, 'DELETE', `/api/repos/${ra}`)).status).toBe(404); expect((await s.call(b, 'POST', '/api/investigations', { repositoryId: ra, runId: 1 })).status).toBe(404);
    expect((await s.call(b, 'GET', `/investigations/${id}`)).status).toBe(404); expect(await (await s.call(b, 'GET', '/incidents')).text()).not.toContain(id);
  });
  it('refuses cross-site writes', async () => { expect((await s.call(a, 'POST', '/api/investigations', { repositoryId: ra, runId: 1 }, 'https://evil.example')).status).toBe(403); });
  it('refuses internal and foreign addresses as run links', async () => { for (const url of ['http://169.254.169.254/latest', 'http://localhost:4311/health', 'https://github.com.evil.example/a/b/actions/runs/1']) expect((await s.call(a, 'POST', '/api/investigations', { url })).status).toBe(400); });
  it('gives each repository its own memory namespace', () => { const n = s.seen.filter((x) => x.path === '/jobs').map((x) => x.body.namespace); expect(new Set(n)).toEqual(new Set([`t_${a.id}_r_77`])); });
  it('locks the setup page', async () => { expect((await fetch(s.url + '/api/setup/start?key=guess')).status).toBe(404); expect((await fetch(s.url + '/api/setup/start?key=setup-token-for-tests-only')).status).toBe(409); });
  it('starts sign-in with state and PKCE, and rejects a forged callback', async () => { const l = (await s.call(null, 'GET', '/api/auth/login')).headers.get('location')!; expect(l).toContain('code_challenge_method=S256'); expect((await s.call(null, 'GET', '/api/auth/callback?code=x&state=forged')).headers.get('location')).toContain('error=state'); });
  it('ends another session on request', async () => { const c = await s.user('carol'); const sid = (await s.db.query('SELECT public_id FROM sessions WHERE user_id = $1', [c.id])).rows[0].public_id; await s.call(b, 'DELETE', `/api/sessions/${sid}`); expect((await s.call(c, 'GET', '/dashboard')).status).toBe(200); await s.call(c, 'DELETE', `/api/sessions/${sid}`); expect((await s.call(c, 'GET', '/dashboard')).status).toBe(307); });
});

describe('agent events', () => {
  it('needs the agent’s signature', async () => { const id = await start(); expect((await s.signed('/api/agent/events', s.event(id, 1), 'x'.repeat(40))).status).toBe(401); expect((await s.signed('/api/agent/token', { jobId: id }, 'x'.repeat(40))).status).toBe(401); });
  it('stores a repeated event once and streams it live', async () => {
    const id = await start(); const res = await s.call(a, 'GET', `/api/investigations/${id}/events`); const text = res.text(); const e = s.event(id, 1);
    await s.signed('/api/agent/events', e); await s.signed('/api/agent/events', e); await finish(id); const t = await text;
    expect(t.match(/event: step/g)).toHaveLength(2); expect(t).toContain('event: end'); expect((await row(id)).status).toBe('completed');
  });
  it('keeps an audit trail nobody can edit', async () => {
    const id = await start(); await finish(id); expect((await s.db.query('SELECT action FROM audit WHERE investigation_id = $1', [id])).rows.length).toBeGreaterThan(1);
    for (const sql of ["UPDATE audit SET result = 'x'", 'DELETE FROM audit', 'TRUNCATE audit']) await expect(s.db.query(sql)).rejects.toThrow(/cannot be changed/);
  });
});

describe('approval', () => {
  const approve = (id: string) => s.call(a, 'POST', `/api/investigations/${id}/decision`, { decision: 'approve' });
  it('opens exactly one draft for simultaneous approvals', async () => {
    const id = await start(); await finish(id); const n = s.seen.filter((x) => x.path === '/pr').length; const r = await Promise.all([approve(id), approve(id), approve(id)]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 409, 409]); expect(s.seen.filter((x) => x.path === '/pr')).toHaveLength(n + 1); expect((await row(id)).fix_status).toBe('approved');
  });
  it('sends nothing to GitHub before approval, after rejection, or without a fix', async () => {
    const n = s.seen.filter((x) => x.path === '/pr').length; const id = await start(); expect((await approve(id)).status).toBe(409); await finish(id); await s.call(a, 'POST', `/api/investigations/${id}/decision`, { decision: 'reject' }); expect((await approve(id)).status).toBe(409);
    const none = await start(); await finish(none, { patch: { status: 'none', diff: '', files: [], commands: [] } }); expect((await approve(none)).status).toBe(409); expect(s.seen.filter((x) => x.path === '/pr')).toHaveLength(n);
  });
  it('can be retried after GitHub fails', async () => { const id = await start(); await finish(id); s.state.failPr = true; expect((await approve(id)).status).toBe(502); expect((await row(id)).fix_status).toBe('proposed'); s.state.failPr = false; expect((await approve(id)).status).toBe(200); });
  it('trusts a fix only after CI passes on the pull request', async () => {
    const id = await start(); await finish(id); await approve(id); const check = async () => (await (await s.call(a, 'POST', `/api/investigations/${id}/outcome`)).json()).status;
    s.state.checks = []; expect(await check()).toBe('approved'); s.state.checks = [{ status: 'completed', conclusion: 'failure' }]; expect(await check()).toBe('approved'); s.state.checks = [{ status: 'in_progress', conclusion: null }]; expect(await check()).toBe('approved'); expect(s.seen.filter((x) => x.path === '/memory' && x.body.id === id)).toHaveLength(0);
    s.state.checks = [{ status: 'completed', conclusion: 'success' }]; expect(await check()).toBe('verified'); expect(s.seen.filter((x) => x.path === '/memory' && x.body.id === id).map((x) => x.body.status)).toEqual(['verified']);
  });
});

describe('exposure', () => {
  it('never sends secrets to a browser', async () => { const pages = await Promise.all(['/', '/login', '/status', '/demo', '/try/sample-investigation', '/api/status', '/settings', '/dashboard'].map(async (p) => (await s.call(a, 'GET', p)).text())); for (const x of ['client-secret-value', HOOK, 'PRIVATE KEY', 'kkkkkkkk', 'ssssssss']) expect(pages.join()).not.toContain(x); });
  it('stores GitHub App keys encrypted', async () => { const v = (await s.db.query('SELECT value FROM config')).rows[0].value; expect(v).not.toContain('PRIVATE'); expect(Buffer.from(v, 'base64').toString()).not.toContain('client-secret-value'); });
  it('sends protective headers', async () => { const h = (await fetch(s.url)).headers; expect(h.get('content-security-policy')).toContain("frame-ancestors 'none'"); expect(h.get('x-content-type-options')).toBe('nosniff'); });
  it('limits how fast one account can write', async () => { const c = await s.user('dave'); const r = await Promise.all(Array.from({ length: 30 }, () => s.call(c, 'POST', '/api/investigations', { url: 'x' }))); expect(r.filter((x) => x.status === 429).length).toBeGreaterThanOrEqual(5); });
});
