import { createHash } from 'node:crypto';
import { redact } from './redact';

export type ExtractedError = { headline: string; excerpt: string; category: string; fingerprint: string; files: string[] };

const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;
const TS = /^\uFEFF?\d{4}-\d\d-\d\dT[\d:.]+Z ?/;
export const MAX_LOG = 8 * 1024 * 1024;

/** Strips timestamps and colour codes. Oversized logs keep their head and, mostly, their tail, where failures are. */
export function cleanLog(raw: string): string[] {
  const t = raw.length > MAX_LOG ? raw.slice(0, MAX_LOG / 8) + '\n[log truncated]\n' + raw.slice(-(MAX_LOG * 7) / 8) : raw;
  return t.split(/\r?\n/).map((l) => l.replace(ANSI, '').replace(TS, '').slice(0, 2000));
}

const SIGNALS: [RegExp, number, string][] = [
  [/\berror TS\d{4,5}:/, 10, 'type-error'],
  [/^\s*Type error:/, 10, 'type-error'],
  [/\bERESOLVE\b|\bETARGET\b|\bE404\b|npm (?:ERR!|error) code|ERR_PNPM_/, 10, 'dependency'],
  [/lockfile.*(?:out of|not up to date)|can only install packages when your package\.json/i, 10, 'dependency'],
  [/\bAssertionError\b/, 9, 'test-failure'],
  [/^\s*(?:●|✕|×)\s+\S|^\s*FAIL\s+\S|^not ok \d+/, 8, 'test-failure'],
  [/\b(?:TypeError|ReferenceError|SyntaxError|RangeError):\s/, 9, 'test-failure'],
  [/Cannot find module|Module not found|ERR_MODULE_NOT_FOUND/, 10, 'build'],
  [/Nest can't resolve dependencies/, 11, 'configuration'],
  [/\d+ problems? \(\d+ errors?/, 7, 'lint'],
  [/\b(?:ENOSPC|ENOMEM|ECONNREFUSED|ECONNRESET|ETIMEDOUT)\b|heap out of memory/, 8, 'environment'],
  [/^\s*(?:[A-Za-z]*Error|Error):\s/, 6, 'unknown'],
  [/^##\[error\](?!Process completed)/, 5, 'unknown'],
  [/^##\[error\]Process completed/, 1, 'unknown'],
];

export const FILE_REF = /(?:^|[\s('"`[])((?:\.{0,2}\/)?(?:[\w@.-]+\/)*[\w@.-]+\.(?:tsx?|jsx?|mjs|cjs|mts|cts|json|ya?ml))(?:[:(](\d+))?/g;

export function normalizePath(p: string): string {
  return p.replace(/^.*?\/home\/runner\/work\/[^/]+\/[^/]+\//, '').replace(/^\/home\/job\/repo\//, '').replace(/^\/home\/runner\/work\/[^/]+\/[^/]+\//, '').replace(/^\.\//, '');
}

export function fileRefs(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(FILE_REF)) {
    const p = normalizePath(m[1]!);
    if (!/(^|\/)node_modules\//.test(p) && !p.startsWith('/') && !p.startsWith('..')) out.add(p);
  }
  return [...out].slice(0, 20);
}

/** Removes the parts of an error that change between runs, so the same failure hashes the same way. */
export function normalizeError(s: string): string {
  return s.replace(/\/home\/runner\/work\/[^/\s]+\/[^/\s]+\//g, '').replace(/\/home\/job\/repo\//g, '')
    .replace(/\b[0-9a-f]{7,64}\b/gi, '<hash>').replace(/\d+(?:\.\d+)?\s?m?s\b/g, '<time>').replace(/[:(]\d+(?:[:,]\d+)?\)?/g, ':<n>')
    .replace(/\s+/g, ' ').trim().toLowerCase();
}
export const fingerprint = (headline: string) => createHash('sha256').update(normalizeError(headline)).digest('hex').slice(0, 16);

export function extractError(raw: string): ExtractedError | null {
  const lines = cleanLog(raw);
  let best = -1, score = 0, category = 'unknown';
  lines.forEach((l, i) => {
    if (/^##\[(?:group|endgroup|command)\]/.test(l)) return;
    for (const [re, w, cat] of SIGNALS) if (w > score && re.test(l)) { best = i; score = w; category = cat; }
  });
  if (best < 0) return null;
  const excerpt = lines.slice(Math.max(0, best - 6), best + 40).join('\n').slice(0, 6000);
  const headline = redact(lines[best]!.replace(/^##\[error\]/, '').trim()).slice(0, 400);
  return { headline, excerpt: redact(excerpt), category, fingerprint: fingerprint(headline), files: fileRefs(excerpt) };
}

/** Did the sandbox hit the same failure as CI? */
export function sameFailure(ci: ExtractedError, output: string): boolean {
  const norm = normalizeError(cleanLog(output).join('\n'));
  if (norm.includes(normalizeError(ci.headline))) return true;
  return extractError(output)?.fingerprint === ci.fingerprint;
}
