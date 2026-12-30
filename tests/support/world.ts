import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** Simulated GitHub, Pinecone, OpenRouter and runner behind the connector gateway. The fixture's commands really execute, in a temp folder. */
export const REPO = 'acme/shop', SHA = 'a'.repeat(40), REPO_ID = 77;
export const FILES: Record<string, string> = {
  'package.json': '{"name":"shop","scripts":{"test":"node test/cart.test.js"}}', 'package-lock.json': '{"name":"shop","lockfileVersion":3,"packages":{}}',
  'src/cart.js': 'exports.total = (subtotal, discount) => {\n  return subtotal + discount;\n};\n',
  'test/cart.test.js': "const assert = require('node:assert');\nconst { total } = require('../src/cart.js');\nassert.strictEqual(total(100, 10), 90);\nconsole.log('ok');\n",
  '.env': 'SECRET_KEY=do-not-read-me', '.github/workflows/ci.yml': 'on: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm ci\n      - name: Test\n        run: node test/cart.test.js\n',
};
export const LOG = ['##[group]Run node test/cart.test.js', '##[endgroup]', 'node:assert:126', '  throw new AssertionError(obj);', 'AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:', '', '110 !== 90', '', '    at Object.<anonymous> (/home/runner/work/shop/shop/test/cart.test.js:3:8)', '##[error]Process completed with exit code 1.'].map((l) => `2026-12-30T10:00:00.0000000Z ${l}`).join('\n');
export const GOOD = { path: 'src/cart.js', find: 'subtotal + discount', replace: 'subtotal - discount' };
export const answer = (edits: object[] | null, over: object = {}) => ({ action: 'final', paths: [], pattern: '', diagnosis: { summary: 'The discount is added instead of subtracted.', root_cause: 'total() uses + where it needs -.', category: 'test-failure', observations: [{ text: 'The test expected 90 and got 110.', evidence: ['E1'] }, { text: 'Made-up claim', evidence: ['E99'] }], hypotheses: [], uncertainties: [], confidence: 'high', fix: edits && { explanation: 'Subtract the discount.', expected_result: 'The test passes.', side_effects: 'None', edits }, ...over } });

export type Opts = { replies?: unknown[]; down?: string[]; missing?: string[]; files?: Record<string, string>; log?: string; github503?: number; unlocked?: boolean; swapped?: boolean; stuck?: boolean };
export function world(o: Opts = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'ft-')); const files = { ...FILES, ...o.files };
  for (const [f, c] of Object.entries(files)) { mkdirSync(path.dirname(path.join(root, 'src/r', f)), { recursive: true }); writeFileSync(path.join(root, 'src/r', f), c); }
  const tar = execFileSync('tar', ['czf', '-', '-C', path.join(root, 'src'), 'r'], { maxBuffer: 1e8 });
  const job = path.join(root, 'job'); const calls: string[] = []; const prompts: string[] = []; const execs: { argv: string[]; env: Record<string, string>; user: string }[] = []; const mem = new Map<string, Map<string, any>>(); const replies = [...(o.replies ?? [answer([GOOD])])]; let g503 = o.github503 ?? 0;
  const local = (s: string) => s.replaceAll('/home/job', job).replaceAll('/tmp/', `${root}/tmp/`);
  const J = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
  const conns = [['github', 'gh', 'GitHub'], ['pinecone', 'pc', 'Pinecone'], ['custom_api', 'or', 'openrouter']].filter((c) => !o.missing?.includes(c[1]!)).map(([provider, id, display_name]) => ({ provider, display_name, gateway_base_url: `http://sprite.internal/v1/gateway/${provider}/${id}` }));
  const runner = async (url: string, init: any) => {
      if (o.down?.includes('run')) return J({ error: 'down' }, 400); const p = new URL(url).pathname;
      if (p.includes('/fs/write')) { writeFileSync(local(new URL(url).searchParams.get('path')!), Buffer.from(init.body)); return J({}); }
      if (p.endsWith('/exec')) { const b = JSON.parse(init.body); execs.push(b); const line = b.argv.join(' ');
        if (line.includes('checkpoint restore')) { if (!o.stuck) { rmSync(job, { recursive: true, force: true }); rmSync(`${root}/tmp`, { recursive: true, force: true }); mkdirSync(job, { recursive: true }); mkdirSync(`${root}/tmp`); } return new Response('{"type":"exec","exit_status":0}\n'); }
        if (line.includes('failtrace-dirty')) return new Response(`{"type":"exec","exit_status":${o.stuck ? 1 : 0}}\n`);
        if (b.argv.includes('checkpoint')) return new Response(JSON.stringify({ type: 'exec', exit_status: 0, stderr: '', stdout: JSON.stringify({ checkpoints: [{ local_id: 'base-v1', created_at: o.swapped ? 2 : 1 }] }) }) + '\n'); if (b.argv.join(' ').includes('api.sock')) return new Response(JSON.stringify({ type: 'exec', exit_status: b.user === 'job' && o.unlocked ? 1 : 0, stdout: '', stderr: '' }) + '\n'); const argv = b.argv.map(local); const r = spawnSync(argv[0], argv.slice(1), { cwd: b.dir ? local(b.dir) : root, env: { ...b.env, PATH: process.env.PATH, HOME: job }, encoding: 'utf8', timeout: 30_000 }); return new Response(JSON.stringify({ type: 'exec', exit_status: r.status, stdout: r.stdout, stderr: r.stderr }) + '\n'); }
      throw new Error('unhandled ' + url);
  };
  const fetch = async (u: string | URL, init: any = {}) => {
    const url = String(u); calls.push(`${init.method ?? 'GET'} ${url}`);
    if (url.endsWith('/gateway/list')) return J({ connections: conns });
    if (url.startsWith('https://api.sprites.dev/v1/sprites/failtrace-runner')) return runner(url, init);
    const m = /gateway\/[a-z_]+\/(gh|pc|or)(\/.*)$/.exec(url); if (!m) throw new Error('unexpected network call: ' + url); const [, svc, p] = m as unknown as [string, string, string];
    if (o.down?.includes(svc)) return J({ error: 'down' }, 400);
    if (svc === 'gh') {
      if (g503-- > 0) return J({}, 503);
      const r = `/repos/${REPO}`;
      if (p === r) return J({ id: REPO_ID, default_branch: 'main' });
      if (p === `${r}/actions/runs/5`) return J({ id: 5, conclusion: 'failure', status: 'completed', repository: { id: REPO_ID }, head_sha: SHA, head_branch: 'main', path: '.github/workflows/ci.yml', name: 'CI', html_url: `https://github.com/${REPO}/actions/runs/5` });
      if (p.startsWith(`${r}/actions/runs/5/jobs`)) return J({ jobs: [{ id: 9, name: 'test', conclusion: 'failure', html_url: 'https://github.com/x', steps: [{ name: 'Test', conclusion: 'failure' }] }] });
      if (p.endsWith('/jobs/9/logs')) return new Response(o.log ?? LOG);
      if (p.startsWith(`${r}/commits/`)) return J({ sha: SHA, html_url: 'https://github.com/c', commit: { message: 'change totals' }, files: [{ filename: 'src/cart.js', patch: '@@ -2 +2 @@\n-  return subtotal - discount;\n+  return subtotal + discount;' }] });
      if (p.includes('/tarball/')) return new Response(new Uint8Array(tar));
    }
    if (svc === 'pc') {
      const [, ix, ns, op] = /indexes\/([^/]+)\/records\/namespaces\/([^/]+)\/(\w+)/.exec(p)!; const k = `${ix}/${ns}`; const s = mem.get(k) ?? new Map(); mem.set(k, s);
      if (op === 'upsert') { for (const l of String(init.body).split('\n')) { const r = JSON.parse(l); s.set(r._id, r); } return new Response(null, { status: 201 }); }
      const kind = JSON.parse(init.body).query.filter.kind.$eq; return J({ result: { hits: [...s.values()].filter((r) => r.kind === kind).map(({ _id, ...fields }) => ({ _id, _score: 0.8, fields })) } });
    }
    if (svc === 'or') { prompts.push(JSON.stringify(JSON.parse(init.body).messages)); const r = replies.length > 1 ? replies.shift() : replies[0]; return J({ model: 'sim', choices: [{ message: { content: typeof r === 'string' ? r : JSON.stringify(r) } }] }); }
    throw new Error('unhandled ' + url);
  };
  return { fetch, calls, prompts, execs, mem, dir: path.join(root, 'work'), dispose: () => { if (existsSync(root)) rmSync(root, { recursive: true, force: true }); } };
}
