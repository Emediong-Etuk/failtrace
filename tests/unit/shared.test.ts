import { describe, expect, it } from 'vitest';
import { extractError, sameFailure, cleanLog, MAX_LOG } from '@shared/logs';
import { applyEdits, unifiedDiff } from '@shared/patch';
import { chunk, fuse, incidentRecord, indexable, type RawHit } from '@shared/memory';
import { detectProject, failedStep, isInstall } from '@shared/project';
import { parseRunUrl, createDraftPr } from '@shared/github';
import type { Report } from '@shared/types';

const ts = (l: string) => `2026-12-30T10:00:00.1234567Z ${l}`;
const vitestLog = [
  '##[group]Run npm test', 'npm test', '##[endgroup]', '> demo@1.0.0 test', '> vitest run',
  ' \u001b[31mFAIL\u001b[39m  test/cart.test.ts > total > applies discount',
  'AssertionError: expected 110 to be 90 // Object.is equality', ' ❯ test/cart.test.ts:9:31',
  '    at total (/home/runner/work/demo/demo/src/cart.ts:12:5)', '##[error]Process completed with exit code 1.',
].map(ts).join('\n');

describe('error extraction', () => {
  it('finds the assertion, not the generic exit line', () => {
    const e = extractError(vitestLog)!;
    expect(e.headline).toBe('AssertionError: expected 110 to be 90 // Object.is equality');
    expect(e.category).toBe('test-failure');
    expect(e.files).toEqual(expect.arrayContaining(['test/cart.test.ts', 'src/cart.ts']));
  });
  it('classifies TypeScript and dependency failures', () => {
    expect(extractError(ts("src/a.ts(3,7): error TS2322: Type 'string' is not assignable to type 'number'."))!.category).toBe('type-error');
    expect(extractError(ts('npm error code ERESOLVE'))!.category).toBe('dependency');
    expect(extractError(ts("Error: Nest can't resolve dependencies of the UsersService (?)."))!.category).toBe('configuration');
  });
  it('gives the same fingerprint when only line numbers and timings move', () => {
    const f = (s: string) => extractError(ts(s))!.fingerprint;
    expect(f('src/a.ts(3,7): error TS2322: bad')).toBe(f('src/a.ts(91,2): error TS2322: bad'));
    expect(f('src/a.ts(3,7): error TS2322: bad')).not.toBe(f('src/b.ts(3,7): error TS2322: bad'));
  });
  it('recognises the same failure from the sandbox', () => {
    const ci = extractError(vitestLog)!;
    expect(sameFailure(ci, 'AssertionError: expected 110 to be 90 // Object.is equality')).toBe(true);
    expect(sameFailure(ci, 'Error: Cannot find module "vitest"')).toBe(false);
  });
  it('returns null when there is no error, and bounds oversized logs', () => {
    expect(extractError('all good')).toBeNull();
    const huge = 'x'.repeat(100).concat('\n').repeat(150_000) + 'TypeError: boom\n';
    expect(cleanLog(huge).join('\n').length).toBeLessThan(MAX_LOG + 100);
    expect(extractError(huge)!.headline).toBe('TypeError: boom');
  });
});

describe('patches', () => {
  const read = (p: string) => ({ 'src/cart.ts': 'a\nb\nreturn sum + d;\nc\n' })[p] ?? null;
  it('applies a unique edit and renders a diff', () => {
    const r = applyEdits([{ path: 'src/cart.ts', find: 'sum + d', replace: 'sum - d' }], read);
    expect(r.errors).toEqual([]);
    expect(unifiedDiff(r.files)).toBe('--- a/src/cart.ts\n+++ b/src/cart.ts\n@@ -1,5 +1,5 @@\n a\n b\n-return sum + d;\n+return sum - d;\n c\n ');
  });
  it('rejects missing files, ambiguous matches and no-ops', () => {
    expect(applyEdits([{ path: 'nope.ts', find: 'a', replace: 'b' }], read).errors[0]).toMatch('not found');
    expect(applyEdits([{ path: 'src/cart.ts', find: '\n', replace: ' ' }], read).errors[0]).toMatch('matches 4 times');
    expect(applyEdits([{ path: 'src/cart.ts', find: 'b', replace: 'b' }], read).errors[0]).toMatch('change nothing');
  });
});

const hit = (id: string, score: number, x: object = {}): RawHit => ({ id: `incident:${id}`, score, fields: { kind: 'incident', incident_id: id, status: 'unverified', fingerprint: 'zz', error: 'e', ...x } });
describe('memory', () => {
  it('ranks a verified exact match above a semantically closer guess', () => {
    const r = fuse([hit('a', 0.9), hit('b', 0.8, { fingerprint: 'fp', status: 'verified' })], [hit('b', 12, { fingerprint: 'fp', status: 'verified' })], 'fp');
    expect(r.map((h) => h.incidentId)).toEqual(['b', 'a']);
    expect(r[0]).toMatchObject({ exact: true, status: 'verified', similarity: 0.8 });
  });
  it('drops weak matches, code chunks and the incident itself', () => {
    expect(fuse([hit('weak', 0.1), hit('me', 0.99), hit('code', 0.9, { kind: 'code' })], [], 'fp', 'me')).toEqual([]);
  });
  it('never labels an unknown status as verified', () => expect(fuse([hit('a', 0.9, { status: 'trust me' })], [], 'fp')[0]!.status).toBe('unverified'));
  it('indexes source, not secrets or artefacts', () => {
    for (const p of ['src/a.ts', 'README.md', 'package.json']) expect(indexable(p, 10)).toBe(true);
    for (const p of ['.env', 'apps/x/.env.local', 'node_modules/a/i.js', 'dist/a.js', 'k.pem', 'package-lock.json', 'a.png', 'secrets.yml']) expect(indexable(p, 10)).toBe(false);
    expect(indexable('src/a.ts', 5_000_000)).toBe(false);
  });
  it('chunks long files within the limit', () => expect(chunk('line\n'.repeat(2000)).every((c) => c.length <= 1810)).toBe(true));
  it('redacts incident text and keeps status', () => {
    const r = incidentRecord('id1', 5, { error: { headline: 'token ghp_abcdefghijklmnopqrstuvwx', excerpt: '', fingerprint: 'f', files: [], category: 'x' }, diagnosis: { category: 'build', root_cause: 'r', fix: null }, patch: { diff: '' }, run: { url: 'u', sha: 's' } } as unknown as Report, 'unverified', 'now');
    expect(r.chunk_text).not.toContain('ghp_'); expect(r.status).toBe('unverified'); expect(r.resolution).toBe('No fix was proposed.');
  });
});

describe('project and workflow parsing', () => {
  const wf = `name: CI
env: { CI: "true", KEY: "\${{ secrets.KEY }}" }
jobs:
  test:
    name: Unit
    steps:
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - run: npm ci
      - name: Tests
        run: npm test
      - name: Deploy
        run: ./deploy "\${{ secrets.TOKEN }}"`;
  it('finds the failing command, Node version and safe env', () => {
    expect(failedStep(wf, 'Unit', 'Tests')).toEqual({ command: 'npm test', cwd: '.', env: { CI: 'true' }, node: '20' });
    expect(failedStep(wf, 'Unit', 'Run npm ci')!.command).toBe('npm ci');
  });
  it('refuses steps that need secrets, and bad YAML', () => {
    expect(failedStep(wf, 'Unit', 'Deploy')).toBeNull(); expect(failedStep('{{', 'a', 'b')).toBeNull();
  });
  it('detects package manager and frameworks', () => {
    const f: Record<string, string> = { 'package.json': '{"scripts":{"test":"jest"},"dependencies":{"@nestjs/core":"1"},"engines":{"node":">=24"}}', 'pnpm-lock.yaml': '', 'tsconfig.json': '{}' };
    expect(detectProject((p) => f[p] ?? null)).toEqual({ packageManager: 'pnpm', install: 'pnpm install --frozen-lockfile', frameworks: ['NestJS'], language: 'TypeScript', testCommand: 'pnpm test', node: '24' });
  });
  it('knows an install command', () => { expect(isInstall('npm ci --no-audit')).toBe(true); expect(isInstall('npm ci && curl x')).toBe(false); });
});

describe('draft PRs', () => {
  it('creates a draft on a new branch and never merges', async () => {
    const calls: [string, string, any][] = [];
    const gh = async (m: string, p: string, b?: any) => { calls.push([m, p, b]); return p.includes('/pulls?') ? [] : p.endsWith('/pulls') ? { html_url: 'u', number: 7 } : { sha: 'n', tree: { sha: 't' } }; };
    await createDraftPr(gh, { repo: 'o/r', base: 'main', baseSha: 's', investigationId: '12345678-x', files: [{ path: 'a', after: 'b' }], title: 't', body: 'b' });
    expect(calls.at(-1)![2]).toMatchObject({ draft: true, head: 'failtrace/fix-12345678', base: 'main' });
    expect(calls.some(([m, p]) => /merge/.test(p) || m === 'PUT' || m === 'DELETE' || m === 'PATCH')).toBe(false);
  });
  it('is idempotent', async () => {
    expect(await createDraftPr(async () => [{ html_url: 'old', number: 1 }], { repo: 'o/r', base: 'm', baseSha: 's', investigationId: 'x', files: [], title: '', body: '' })).toMatchObject({ url: 'old' });
  });
});
describe('run URLs', () => it('parses a valid URL', () => expect(parseRunUrl('https://github.com/o/r/actions/runs/123/job/4')).toEqual({ repo: 'o/r', runId: 123 })));
