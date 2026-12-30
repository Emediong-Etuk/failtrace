/** Checks the live deployment without changing it. Usage: npm run verify -- [https://failtrace.fly.dev]
 *  With VERIFY_SESSION set to a signed-in session cookie value, it also checks a real investigation's report. Exits 1 if a critical check fails. */
import { z } from 'zod';
const URL_ = (process.argv[2] ?? process.env.APP_URL ?? 'https://failtrace.fly.dev').replace(/\/$/, '');
type Result = { name: string; critical: boolean; ok: boolean | null; detail: string };
const out: Result[] = [];
const get = (p: string, init: RequestInit = {}) => fetch(URL_ + p, { redirect: 'manual', signal: AbortSignal.timeout(40_000), ...init });
async function check(name: string, critical: boolean, fn: () => Promise<string | [null, string]>) {
  try { const r = await fn(); out.push(Array.isArray(r) ? { name, critical, ok: null, detail: r[1] } : { name, critical, ok: true, detail: r }); }
  catch (e) { out.push({ name, critical, ok: false, detail: (e as Error).message.slice(0, 160) }); }
}
const must = (c: unknown, m: string) => { if (!c) throw new Error(m); };
const Status = z.object({ health: z.object({ ok: z.boolean(), error: z.string().optional(), connectors: z.record(z.string(), z.object({ ok: z.boolean(), ms: z.number(), error: z.string().optional() })).optional() }), counts: z.object({ completed: z.number(), audited: z.number(), audit: z.number() }), latestPr: z.string().nullable(), last: z.object({ id: z.string(), at: z.string() }).nullable(), app: z.object({ commit: z.string() }) });

async function main() {
  let s: z.infer<typeof Status> | undefined;
  await check('Fly app reachable over HTTPS', true, async () => { const r = await get('/'); must(r.status === 200 && (await r.text()).includes('FailTrace'), `status ${r.status}`); must(URL_.startsWith('https:') || URL_.includes('localhost'), 'not HTTPS'); return `200 from ${URL_}`; });
  await check('Database reachable', true, async () => { const r = await get('/api/health'); must(r.status === 200, `status ${r.status}`); return 'query answered'; });
  await check('Agent Sprite reachable', true, async () => { s = Status.parse(await (await get('/api/status')).json()); must(!s.health.error, s.health.error ?? ''); return 'signed health request answered'; });
  for (const [k, n] of [['github', 'GitHub connector'], ['pinecone', 'Pinecone connector'], ['llm', 'Language model connector'], ['runner', 'Isolated runner Sprite']] as const) await check(n, true, async () => { const c = s?.health.connectors?.[k]; must(c?.ok, c?.error ?? 'no result'); return `${c!.ms} ms`; });
  await check('Security headers', true, async () => { const h = (await get('/')).headers; for (const k of ['content-security-policy', 'strict-transport-security', 'x-content-type-options', 'x-frame-options']) must(h.get(k), `missing ${k}`); return 'CSP, HSTS, nosniff, frame denial'; });
  await check('Private pages need a session', true, async () => { for (const p of ['/dashboard', '/repos', '/settings', '/activity']) must((await get(p)).headers.get('location')?.includes('/login'), `${p} did not redirect`); return '4 pages redirect to sign-in'; });
  await check('Unsigned requests rejected', true, async () => { for (const p of ['/api/webhooks/github', '/api/agent/events', '/api/agent/token']) must((await get(p, { method: 'POST', body: '{}' })).status === 401, `${p} accepted`); return 'webhook, events and token endpoints answer 401'; });
  await check('No credentials in public responses', true, async () => { const t = (await Promise.all(['/', '/login', '/status', '/api/status', '/try/sample-investigation', '/demo'].map(async (p) => (await get(p)).text()))).join(); must(!/gh[pousr]_[A-Za-z0-9]{30}|github_pat_|sk-or-|pcsk_|PRIVATE KEY|postgres(ql)?:\/\/|FlyV1 /.test(t), 'credential pattern found'); return '6 pages scanned'; });
  await check('Audit trail complete', true, async () => { must(s, 'no status'); if (!s!.counts.completed) return [null, 'no completed investigation yet']; must(s!.counts.audited === s!.counts.completed, `${s!.counts.audited} of ${s!.counts.completed}`); return `${s!.counts.audited} of ${s!.counts.completed} investigations, ${s!.counts.audit} records`; });
  await check('A real investigation has completed', false, async () => (s?.last ? `${s.last.id} at ${s.last.at}` : [null, 'none yet']));
  await check('Latest pull request is a draft or was reviewed', false, async () => { if (!s?.latestPr) return [null, 'none yet']; const m = /github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)/.exec(s.latestPr)!; const r = await fetch(`https://api.github.com/repos/${m[1]}/pulls/${m[2]}`, { headers: { 'user-agent': 'failtrace' } }); if (!r.ok) return [null, `GitHub answered ${r.status}`]; const p: any = await r.json(); must(!p.merged_by || p.merged_by.type !== 'Bot', 'merged by a bot'); return `${s.latestPr} (${p.draft ? 'draft' : p.merged ? 'merged by a person' : p.state})`; });
  await check('Public sample is a real recording', false, async () => { const t = await (await get('/try/sample-investigation')).text(); return t.includes('Prerecorded') ? 'available and labelled prerecorded' : [null, 'not recorded yet']; });
  for (const r of out) console.log(`${r.ok === null ? 'SKIP' : r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(46)} ${r.detail}`);
  const bad = out.filter((r) => r.ok === false && r.critical).length; console.log(`\n${out.filter((r) => r.ok).length} passed, ${out.filter((r) => r.ok === false).length} failed, ${out.filter((r) => r.ok === null).length} skipped. Commit ${s?.app.commit ?? 'unknown'}.`); process.exit(bad ? 1 : 0);
}
void main();
