import { request, UpstreamError } from './gateway';
import type { CommandRun } from '../shared/types';
import { redact } from '../shared/redact';

const BASE = process.env.FAILTRACE_RUNNER_CHECKPOINT ?? 'base-v1';
/** When the trusted checkpoint was taken. The server sets this, so a replacement cannot copy it. */
const BASE_AT = process.env.FAILTRACE_RUNNER_CHECKPOINT_AT ?? '';
const CONTROL = '/.sprite/api.sock';
/** The Sprites API refuses to be reached through a connector, so this link uses a token that works on the runner Sprite only. */
const API = 'https://api.sprites.dev/v1/sprites/failtrace-runner';
const HEAD = { authorization: `Bearer ${process.env.FAILTRACE_RUNNER_TOKEN ?? ''}`, 'sprites-api-version': '2026-12-01', 'content-type': 'application/json' };
export const REPO_DIR = '/home/job/repo';
type Exec = { exit_status: number | null; stdout: string; stderr: string; timedOut: boolean };

/** Runs untrusted repository code in the separate runner Sprite, as an unprivileged user, from a checkpoint restored for every job. */
export class Runner {
  /** Closes the Sprite's own control socket to repository code, which could otherwise replace the clean checkpoint. Refuses to continue unless the lock is proven. */
  private async lock() {
    await this.exec(['sh', '-c', `chown root:root ${CONTROL} && chmod 600 ${CONTROL}`], { user: 'root' });
    const r = await this.exec(['sh', '-c', `test -S ${CONTROL} && ! test -r ${CONTROL} && ! test -w ${CONTROL}`]);
    if (r.exit_status !== 0) throw new UpstreamError('Runner', 500, 'the control socket could not be locked, so no repository code will run');
  }
  static check() { return request('Runner', API, { headers: HEAD, retry: false, timeoutMs: 8000 }); }
  /** Locking first also wakes the Sprite: a paused one cannot be restored. */
  async reset() {
    await this.lock();
    const list = await request('Runner', (API + '/checkpoints'), { headers: HEAD }).then((r) => r.json()) as { id: string; create_time: string }[];
    const base = list.find((c) => c.id === BASE);
    if (!base || (BASE_AT && base.create_time !== BASE_AT)) throw new UpstreamError('Runner', 500, 'the clean checkpoint is missing or was replaced, so no repository code will run');
    await request('Runner', (API + '/restore'), { method: 'POST', headers: HEAD, body: JSON.stringify({ id: BASE }), timeoutMs: 60_000 }).then((r) => r.text());
    await this.lock();
  }

  async exec(argv: string[], o: { user?: string; dir?: string; env?: Record<string, string>; timeoutMs?: number } = {}): Promise<Exec> {
    const timeout = Math.min(o.timeoutMs ?? 30_000, 600_000);
    const r = await request('Runner', (API + '/exec'), { method: 'POST', headers: HEAD, retry: false, timeoutMs: timeout + 20_000, body: JSON.stringify({ argv, user: o.user ?? 'job', dir: o.dir, env: o.env, timeout_ms: timeout, max_output_bytes: 2_000_000, stream: false }) });
    let out: Exec | null = null, timedOut = false;
    for (const l of (await r.text()).split('\n')) { if (!l.trim()) continue; const e = JSON.parse(l); if (e.type === 'exec') out = { exit_status: e.exit_status, stdout: e.stdout ?? '', stderr: e.stderr ?? '', timedOut: false }; if (JSON.stringify(e).includes('exec_timeout')) timedOut = true; }
    if (timedOut) return { exit_status: null, stdout: out?.stdout ?? '', stderr: out?.stderr ?? '', timedOut: true };
    if (!out) throw new UpstreamError('Runner', 502, 'command ended without a result');
    return out;
  }
  async write(path: string, data: Buffer | string) {
    const buf = Buffer.from(data as string);
    const PART = 8 << 20; const parts = Math.max(1, Math.ceil(buf.length / PART));
    for (let i = 0; i < parts; i++) await request('Runner', (API + `/fs/write?path=${encodeURIComponent(parts === 1 ? path : `${path}.part${String(i).padStart(3, '0')}`)}&mode=0644`), { method: 'PUT', headers: { ...HEAD, 'content-type': 'application/octet-stream' }, body: new Uint8Array(buf.subarray(i * PART, (i + 1) * PART)), timeoutMs: 60_000 }).then((r) => r.text());
    if (parts > 1) await this.exec(['sh', '-c', 'cat "$1".part* > "$1" && rm "$1".part*', 'sh', path], { user: 'root' });
  }
  async loadRepo(tar: Buffer) {
    await this.write('/tmp/repo.tgz', tar);
    const r = await this.exec(['sh', '-c', `mkdir -p ${REPO_DIR} && tar xzf /tmp/repo.tgz -C ${REPO_DIR} --strip-components=1 --no-same-owner && cd ${REPO_DIR} && git init -q . && git add -A && git -c user.name=ci -c user.email=ci@localhost commit -qm base`], { timeoutMs: 60_000 });
    if (r.exit_status !== 0) throw new UpstreamError('Runner', 500, 'could not unpack repository: ' + r.stderr);
  }
  /** Repository commands get a clean environment with nothing secret in it, plus time, memory and process limits. */
  async run(label: string, command: string, o: { cwd?: string; env?: Record<string, string>; node: string; timeoutMs: number }): Promise<CommandRun> {
    const t = Date.now();
    const env = { ...o.env, HOME: '/home/job', CI: 'true', PATH: `/opt/node/${o.node}/bin:/usr/local/bin:/usr/bin:/bin` };
    const r = await this.exec(['bash', '-c', 'ulimit -u 1024 -f 4194304; cd "$1" && exec bash -eo pipefail -c "$2"', 'bash', `${REPO_DIR}/${o.cwd ?? '.'}`, command], { env, timeoutMs: o.timeoutMs });
    const full = `${r.stdout}${r.stderr && r.stdout ? '\n' : ''}${r.stderr}`;
    return { label, command: redact(command).slice(0, 2000), exitCode: r.exit_status, durationMs: Date.now() - t, output: redact(full.length > 24_000 ? full.slice(0, 4000) + '\n[output trimmed]\n' + full.slice(-20_000) : full), timedOut: r.timedOut };
  }
}
