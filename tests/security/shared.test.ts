import { describe, expect, it } from 'vitest';
import { redact, redactDeep } from '@shared/redact';
import { applyEdits } from '@shared/patch';
import { parseRunUrl } from '@shared/github';
import { signRequest, verifyRequest, verifyWebhook } from '@shared/signing';
import { Job } from '@shared/types';
import { createHmac } from 'node:crypto';

describe('SSRF: run URLs', () => {
  it.each(['http://github.com/o/r/actions/runs/1', 'https://github.com.evil.io/o/r/actions/runs/1', 'https://evil.io/github.com/o/r/actions/runs/1', 'https://github.com@evil.io/o/r/actions/runs/1',
    'https://a:b@github.com/o/r/actions/runs/1', 'http://169.254.169.254/latest', 'https://github.com:8443/o/r/actions/runs/1', 'file:///etc/passwd', 'https://github.com/o/../actions/runs/1', 'nonsense'])('rejects %s', (u) => expect(parseRunUrl(u)).toBeNull());
});
describe('command and path injection', () => {
  const job = { id: crypto.randomUUID(), kind: 'investigate', repo: 'o/r', repoId: 1, runId: 1, namespace: 't_1_r_1', access: 'connector' };
  it('accepts a normal job', () => expect(Job.safeParse(job).success).toBe(true));
  it.each(['o/r;rm -rf /', 'o/$(id)', '../../etc', 'o/r/../../user', 'o/..', '-o/r', 'o/r\n'])('rejects repo %j', (repo) => expect(Job.safeParse({ ...job, repo }).success).toBe(false));
  it.each(['other', 't_1_r_1/../t_2_r_2', 't_1_r_*', ''])('rejects namespace %j', (namespace) => expect(Job.safeParse({ ...job, namespace }).success).toBe(false));
  it.each(['../x', '/etc/passwd', 'a/../../b', 'a\\b', '.github/workflows/ci.yml', '.git/config', '.env', 'x/.npmrc', 'package-lock.json', 'a//b', 'a\u0000b'])('refuses to patch %j', (path) => {
    expect(applyEdits([{ path, find: 'a', replace: 'b' }], () => 'a').files).toEqual([]);
  });
  it.each(['it.skip("x")', '// @ts-ignore', 'xdescribe("x")', '/* eslint-disable */'])('refuses a fix that silences checks: %s', (replace) => {
    expect(applyEdits([{ path: 't.ts', find: 'a', replace }], () => 'a').errors[0]).toMatch('silences');
  });
});
describe('signatures', () => {
  const s = 'secret', b = '{"a":1}', good = 'sha256=' + createHmac('sha256', s).update(b).digest('hex');
  it('webhook: accepts valid, rejects everything else', () => {
    expect(verifyWebhook(s, b, good)).toBe(true);
    for (const h of [null, '', 'sha256=', good.slice(0, -1) + (good.endsWith('0') ? '1' : '0'), good.slice(7)]) expect(verifyWebhook(s, b, h)).toBe(false);
    expect(verifyWebhook(s, b + ' ', good)).toBe(false); expect(verifyWebhook('', b, good)).toBe(false);
  });
  it('agent requests: bound to path, method, body and time', () => {
    const h = signRequest(s, 'POST', '/jobs', b), t = h['x-failtrace-timestamp'], g = h['x-failtrace-signature'];
    expect(verifyRequest(s, 'POST', '/jobs', b, t, g)).toBe(true);
    expect(verifyRequest(s, 'POST', '/pr', b, t, g)).toBe(false); expect(verifyRequest(s, 'GET', '/jobs', b, t, g)).toBe(false);
    expect(verifyRequest(s, 'POST', '/jobs', '{}', t, g)).toBe(false); expect(verifyRequest(s, 'POST', '/jobs', b, t, g, Date.now() + 301_000)).toBe(false);
    expect(verifyRequest('', 'POST', '/jobs', b, t, g)).toBe(false);
  });
});
describe('credential redaction', () => {
  it.each([['ghs_' + 'a'.repeat(36)], ['github_pat_' + 'a'.repeat(30)], ['sk-or-v1-' + 'a'.repeat(40)], ['pcsk_' + 'a'.repeat(30)], ['AKIA' + 'A'.repeat(16)], ['npm_' + 'a'.repeat(36)],
    ['eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.abcdefghijklmnop'], ['-----BEGIN RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY-----']])('removes %s', (x) => expect(redact(`log: ${x} end`)).not.toContain(x));
  it('removes assignments, URL passwords, auth headers and emails', () => {
    const t = redact('DB_PASSWORD=hunter2hunter2 postgres://u:p4ssw0rd@h/db Authorization: Bearer abc.def dev@corp.io');
    for (const s of ['hunter2', 'p4ssw0rd', 'abc.def', 'dev@corp.io']) expect(t).not.toContain(s);
  });
  it('works through nested values and leaves ordinary text alone', () => {
    expect(JSON.stringify(redactDeep({ a: [{ b: 'ghp_' + 'x'.repeat(30) }] }))).not.toContain('ghp_');
    expect(redact('TypeError: x at src/a.ts:3:4')).toBe('TypeError: x at src/a.ts:3:4');
  });
});
