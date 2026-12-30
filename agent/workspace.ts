import { execFile } from 'node:child_process';
import { lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { indexable } from '../shared/memory';
import { safeRepoPath } from '../shared/patch';
const run = promisify(execFile);

/** A read-only copy of the repository for inspection. Nothing in it is ever executed on the agent Sprite. */
export class Workspace {
  private constructor(readonly root: string, readonly files: string[]) {}
  static async open(dir: string, tar: Buffer) {
    rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
    writeFileSync(dir + '.tgz', tar);
    await run('tar', ['xzf', dir + '.tgz', '-C', dir, '--strip-components=1', '--no-same-owner', '--no-same-permissions'], { timeout: 60_000 });
    rmSync(dir + '.tgz');
    const files: string[] = [];
    const walk = (d: string) => { for (const e of readdirSync(path.join(dir, d), { withFileTypes: true })) { const p = d ? `${d}/${e.name}` : e.name; if (e.isDirectory()) { if (!['node_modules', '.git'].includes(e.name)) walk(p); } else if (e.isFile() && files.length < 20_000) files.push(p); } };
    walk(''); return new Workspace(realpathSync(dir), files);
  }
  read = (p: string): string | null => {
    if (!safeRepoPath(p)) return null;
    try {
      const full = path.join(this.root, p); const st = lstatSync(full);
      if (!st.isFile() || st.size > 1_000_000 || !realpathSync(full).startsWith(this.root + path.sep)) return null;
      return readFileSync(full, 'utf8');
    } catch { return null; }
  };
  /** What the model may read: source and docs, never environment or key files. */
  readForModel = (p: string) => indexable(p, 1) || /\.(css|html|txt|toml|sh|prisma|sql|vue|svelte)$/.test(p) ? this.read(p) : null;
  grep(needle: string, max = 40): string[] {
    const out: string[] = []; if (needle.length < 2) return out;
    for (const f of this.files) { if (!indexable(f, 1)) continue; const t = this.read(f); if (!t?.includes(needle)) continue;
      t.split('\n').forEach((l, i) => { if (out.length < max && l.includes(needle)) out.push(`${f}:${i + 1}: ${l.trim().slice(0, 200)}`); }); if (out.length >= max) break; }
    return out;
  }
  dispose() { rmSync(this.root, { recursive: true, force: true }); }
}
