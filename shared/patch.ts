import type { Edit } from './types';

const FORBIDDEN = [
  /^\.github\//, /^\.git(\/|$)/, /(^|\/)\.env/, /(^|\/)node_modules\//, /\.(pem|key|p12|pfx)$/, /(^|\/)\.npmrc$/, /(^|\/)\.husky\//,
  /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/,
];
/** Tests and their runners decide whether a fix works, so a fix may never change them. */
const JUDGES = [/(^|\/)(__tests__|__mocks__|__snapshots__|tests?|specs?|e2e|cypress)\//i, /\.(test|spec)\.[cm]?[jt]sx?$/i, /\.snap$/, /(^|\/)(vitest|jest|playwright|cypress|karma|eslint)\.(config|setup|workspace)\./i, /(^|\/)\.(eslintrc|mocharc)/];
const scripts = (s: string) => { try { return JSON.stringify(JSON.parse(s).scripts ?? null); } catch { return 'unparsable'; } };
const LOOSE = /"(strict\w*|no[A-Z]\w*|useUnknownInCatchVariables)"\s*:\s*false|"skipLibCheck"\s*:\s*true/;
export function safeRepoPath(p: string): boolean {
  return p.length > 0 && p.length <= 300 && !p.startsWith('/') && !/[\\\0\r\n]/.test(p) && !p.split('/').some((s) => s === '' || s === '.' || s === '..');
}

export type Applied = { path: string; before: string; after: string };
/** Applies find/replace edits in memory. Rejects anything outside the repo, protected files, ambiguous matches and test weakening. */
export function applyEdits(edits: Edit[], read: (p: string) => string | null): { files: Applied[]; errors: string[] } {
  const files = new Map<string, Applied>(); const errors: string[] = [];
  for (const e of edits) {
    if (!safeRepoPath(e.path)) { errors.push(`unsafe path: ${JSON.stringify(e.path)}`); continue; }
    if (FORBIDDEN.some((re) => re.test(e.path))) { errors.push(`protected file: ${e.path}`); continue; }
    if (JUDGES.some((re) => re.test(e.path))) { errors.push(`${e.path} is a test or test configuration, which a fix may not change; if the test itself is wrong, set "fix" to null and explain`); continue; }
    const before = files.get(e.path)?.before ?? read(e.path);
    if (before === null) { errors.push(`file not found: ${e.path}`); continue; }
    const cur = files.get(e.path)?.after ?? before;
    const n = cur.split(e.find).length - 1;
    if (n !== 1) { errors.push(`"find" text matches ${n} times in ${e.path}; it must match exactly once`); continue; }
    const at = cur.indexOf(e.find);
    const after = cur.slice(0, at) + e.replace + cur.slice(at + e.find.length);
    if (/\b(?:it|test|describe)\.(?:skip|todo)\b|\bx(?:it|describe)\(|@ts-(?:ignore|nocheck)|eslint-disable/.test(e.replace) && !/\b(?:it|test|describe)\.(?:skip|todo)\b|\bx(?:it|describe)\(|@ts-(?:ignore|nocheck)|eslint-disable/.test(e.find)) {
      errors.push(`edit to ${e.path} silences a check instead of fixing the cause`); continue;
    }
    if (/(^|\/)package\.json$/.test(e.path) && scripts(before) !== scripts(after)) { errors.push(`edit to ${e.path} changes the scripts that check the fix`); continue; }
    if (/tsconfig[^/]*\.json$/.test(e.path) && LOOSE.test(e.replace) && !LOOSE.test(e.find)) { errors.push(`edit to ${e.path} loosens type checking`); continue; }
    files.set(e.path, { path: e.path, before, after });
  }
  const out = [...files.values()].filter((f) => f.before !== f.after);
  if (!errors.length && edits.length && !out.length) errors.push('edits change nothing');
  return { files: out, errors };
}

/** Unified diff over one changed window per file, which is all a minimal patch needs. */
export function unifiedDiff(files: Applied[], ctx = 3): string {
  return files.map(({ path, before, after }) => {
    const a = before.split('\n'), b = after.split('\n');
    let s = 0; while (s < a.length && s < b.length && a[s] === b[s]) s++;
    let e = 0; while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
    const from = Math.max(0, s - ctx), aEnd = Math.min(a.length, a.length - e + ctx), bEnd = Math.min(b.length, b.length - e + ctx);
    const body = [...a.slice(from, s).map((l) => ' ' + l), ...a.slice(s, a.length - e).map((l) => '-' + l), ...b.slice(s, b.length - e).map((l) => '+' + l), ...a.slice(a.length - e, aEnd).map((l) => ' ' + l)];
    return `--- a/${path}\n+++ b/${path}\n@@ -${from + 1},${aEnd - from} +${from + 1},${bEnd - from} @@\n${body.join('\n')}`;
  }).join('\n');
}
