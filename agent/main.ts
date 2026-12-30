import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { Job, Namespace, RepoName, Report, Sha, type AgentEvent } from '../shared/types';
import { signRequest, verifyRequest } from '../shared/signing';
import { createDraftPr } from '../shared/github';
import { redact } from '../shared/redact';
import { safeRepoPath } from '../shared/patch';
import { GitHub, Memory } from './clients';
import { connections, connector, request } from './gateway';
import { Runner } from './runner';
import { indexRepo, investigate, remember, type Emit } from './engine';

const SECRET = process.env.FAILTRACE_AGENT_SECRET ?? ''; const APP = process.env.FAILTRACE_APP_URL ?? '';
if (SECRET.length < 32 || !/^https?:\/\//.test(APP)) { console.error('FAILTRACE_AGENT_SECRET (32+ characters) and FAILTRACE_APP_URL are required'); process.exit(1); }
const DATA = process.env.FAILTRACE_DATA ?? '/home/sprite/failtrace-data'; const JOBS = `${DATA}/jobs`;
mkdirSync(JOBS, { recursive: true });

/** Each job lives on the Sprite's persistent disk until the web app has acknowledged its last event, so a restart loses nothing. */
type State = { job: Job; seq: number; attempts: number; done: boolean; outbox: AgentEvent[] };
const states = new Map<string, State>();
const save = (s: State) => { const f = `${JOBS}/${s.job.id}.json`; writeFileSync(f + '.tmp', JSON.stringify(s)); renameSync(f + '.tmp', f); };
for (const f of readdirSync(JOBS)) if (f.endsWith('.json')) try { const s = JSON.parse(readFileSync(`${JOBS}/${f}`, 'utf8')) as State; Job.parse(s.job); states.set(s.job.id, s); } catch { rmSync(`${JOBS}/${f}`, { force: true }); }

const awake = (on: boolean) => execFile('/.sprite/bin/sprite-env', on ? ['keep-awake', '--for', '15m'] : ['keep-awake', '--release'], () => {});
const callApp = async (path: string, body: unknown) => {
  const b = JSON.stringify(body);
  return request('FailTrace app', APP + path, { method: 'POST', body: b, headers: { 'content-type': 'application/json', ...signRequest(SECRET, 'POST', path, b) }, timeoutMs: 30_000 });
};

let flushing = false;
async function flush() {
  if (flushing) return; flushing = true;
  try {
    for (const s of states.values()) {
      while (s.outbox.length) { await callApp('/api/agent/events', s.outbox[0]); s.outbox.shift(); save(s); }
      if (s.done) { states.delete(s.job.id); rmSync(`${JOBS}/${s.job.id}.json`, { force: true }); }
    }
  } catch (e) { console.error('event delivery will be retried:', redact((e as Error).message)); } finally { flushing = false; }
}
setInterval(flush, 3000);

let working = false;
async function work() {
  if (working) return; working = true; awake(true);
  try {
    for (let s; (s = [...states.values()].find((x) => !x.done));) {
      const st = s; const emit: Emit = (e) => { st.outbox.push({ jobId: st.job.id, seq: st.seq++, at: new Date().toISOString(), level: 'info', ...e, message: redact(e.message).slice(0, 500) }); save(st); void flush(); };
      st.attempts++; save(st);
      if (st.attempts > 1) emit({ stage: 'queued', action: 'job.resumed', level: 'warn', message: 'The agent restarted during this job, so it is running again' });
      const { job } = st;
      try {
        if (st.attempts > 3) throw new Error('the job was interrupted three times');
        const token = job.access === 'installation' ? z.object({ token: z.string().min(10) }).parse(await (await callApp('/api/agent/token', { jobId: job.id })).json()).token : null;
        const deps = { gh: new GitHub(token), memory: new Memory(job.namespace), runner: new Runner(), dir: `${DATA}/work` };
        if (job.kind === 'index') { const profile = await indexRepo(job, deps, emit); st.done = true; emit({ stage: 'complete', action: 'index.completed', level: 'success', message: `Indexed ${profile.files} files`, outcome: { kind: 'indexed', profile } }); }
        else {
          const report = Report.parse(await investigate(job, deps, emit));
          await remember(deps.memory, job, report, 'unverified').then(() => emit({ stage: 'complete', action: 'memory.saved', message: 'Incident saved to memory as unverified' }), (e) => emit({ stage: 'complete', action: 'memory.save_failed', level: 'warn', message: `Could not save the incident to memory: ${e.message}` }));
          st.done = true; emit({ stage: 'complete', action: 'investigation.completed', level: 'success', message: report.patch.status === 'validated' ? 'Diagnosis ready, with a tested fix awaiting your approval' : 'Diagnosis ready', outcome: { kind: 'report', report } });
        }
      } catch (e) { const error = redact(e instanceof Error ? e.message : 'unknown error').slice(0, 480); console.error('job failed:', error); st.done = true; emit({ stage: 'complete', action: 'job.failed', level: 'error', message: error, outcome: { kind: 'failed', error } }); }
    }
  } finally {
    working = false;
    for (let i = 0; i < 20 && states.size; i++) { await flush(); if (states.size) await new Promise((r) => setTimeout(r, 1500)); }
    if (!working) awake(false);
  }
}

const Pr = z.object({ repo: RepoName, base: z.string().min(1).max(200), baseSha: Sha, investigationId: z.uuid(), title: z.string().max(200), body: z.string().max(60_000), files: z.array(z.object({ path: z.string().refine(safeRepoPath), after: z.string().max(1_000_000) })).min(1).max(6) });
const Mem = z.object({ id: z.uuid(), repoId: z.number().int(), namespace: Namespace, status: z.enum(['unverified', 'verified', 'rejected']), report: Report });
const Read = z.object({ path: z.string().regex(/^\/repos\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+(\/(pulls\/\d+|commits\/[0-9a-f]{40}\/check-runs|actions\/runs(\/\d+)?))?(\?[a-z_=&0-9]*)?$/) });

async function health() {
  const via = (name: Parameters<typeof connector>[0], path: string, headers = {}) => async () => request(name, (await connector(name)) + path, { headers, retry: false, timeoutMs: 8000 });
  const probe = async (call: () => Promise<Response>) => { const t = Date.now(); try { const r = await call(); await r.body?.cancel(); return { ok: true, ms: Date.now() - t }; } catch (e) { return { ok: false, ms: Date.now() - t, error: redact((e as Error).message).slice(0, 120) }; } };
  await connections(true).catch(() => []);
  const [github, pinecone, llm, runner] = await Promise.all([probe(via('github', '/repos/Emediong-Etuk/failtrace')), probe(via('pinecone', '/indexes', { 'x-pinecone-api-version': '2025-10' })), probe(via('openrouter', '/key')), probe(() => Runner.check())]);
  return { ok: github.ok && pinecone.ok && llm.ok && runner.ok, sprite: 'failtrace-agent', uptimeS: Math.round(process.uptime()), busy: working, queued: [...states.values()].filter((s) => !s.done).length, connectors: { github, pinecone, llm, runner } };
}

createServer(async (req, res) => {
  const send = (c: number, b: unknown) => { res.writeHead(c, { 'content-type': 'application/json' }); res.end(JSON.stringify(b)); };
  try {
    const path = (req.url ?? '/').split('?')[0]!; let body = '';
    for await (const c of req) { body += c; if (body.length > 12_000_000) return send(413, { error: 'too large' }); }
    const h = (k: string) => (typeof req.headers[k] === 'string' ? (req.headers[k] as string) : null);
    if (!verifyRequest(SECRET, req.method ?? '', path, body, h('x-failtrace-timestamp'), h('x-failtrace-signature'))) return send(401, { error: 'bad signature' });
    if (req.method === 'GET' && path === '/health') return send(200, await health());
    if (req.method !== 'POST') return send(404, { error: 'not found' });
    const j = JSON.parse(body);
    if (path === '/jobs') { const job = Job.parse(j); if (!states.has(job.id)) { const s: State = { job, seq: 1, attempts: 0, done: false, outbox: [] }; states.set(job.id, s); save(s); } send(202, { queued: true }); void work(); return; }
    if (path === '/pr') return send(200, await createDraftPr(new GitHub(null).json, Pr.parse(j)));
    if (path === '/memory') { const m = Mem.parse(j); await remember(new Memory(m.namespace), m, m.report, m.status); return send(200, { ok: true }); }
    if (path === '/github') return send(200, await new GitHub(null).json('GET', Read.parse(j).path));
    send(404, { error: 'not found' });
  } catch (e) { const bad = e instanceof z.ZodError || e instanceof SyntaxError; console.error('request failed:', redact((e as Error).message).slice(0, 300)); if (!res.headersSent) send(bad ? 400 : 502, { error: bad ? 'invalid request' : redact((e as Error).message).slice(0, 200) }); }
}).listen(Number(process.env.PORT ?? 8080), '0.0.0.0', () => { console.log(`agent ready, ${states.size} job(s) to resume`); if ([...states.values()].some((s) => !s.done)) void work(); });
