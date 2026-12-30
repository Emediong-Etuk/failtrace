import type { MemoryHit, Report } from './types';
import { redact } from './redact';

export type MemoryRecord = {
  _id: string; chunk_text: string; kind: 'incident' | 'code'; repo_id: string; status?: string; fingerprint?: string; error?: string;
  root_cause?: string; resolution?: string; source_ref?: string; category?: string; incident_id?: string; path?: string; commit?: string; language?: string; created_at: string;
};

/** One incident, one record. The status travels with it: a proposal is never presented as a verified fix. */
export function incidentRecord(id: string, repoId: number, r: Report, status: MemoryHit['status'], at: string): MemoryRecord {
  const cut = (s: string, n: number) => redact(s).slice(0, n);
  return {
    _id: `incident:${id}`, kind: 'incident', repo_id: String(repoId), incident_id: id, status, fingerprint: r.error.fingerprint, category: r.diagnosis.category,
    chunk_text: cut([r.error.headline, r.error.files.join(' '), r.error.excerpt.slice(0, 1200), r.diagnosis.root_cause].join('\n'), 3500),
    error: cut(r.error.headline, 400), root_cause: cut(r.diagnosis.root_cause, 1500),
    resolution: cut(r.patch.diff || r.diagnosis.fix?.explanation || 'No fix was proposed.', 3000), source_ref: r.run.url, commit: r.run.sha, created_at: at,
  };
}

export type RawHit = { id: string; score: number; fields: Record<string, unknown> };
/** Reciprocal rank fusion of dense and sparse results, with exact fingerprint matches and verified outcomes ranked higher. */
export function fuse(dense: RawHit[], sparse: RawHit[], fp: string, excludeId?: string, limit = 5): MemoryHit[] {
  const m = new Map<string, { s: number; sim: number | null; f: Record<string, unknown> }>();
  for (const [list, isDense] of [[dense, true], [sparse, false]] as const) list.forEach((h, i) => {
    const c = m.get(h.id) ?? { s: 0, sim: null, f: h.fields };
    c.s += 1 / (60 + i + 1); if (isDense) c.sim = h.score; m.set(h.id, c);
  });
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  return [...m.values()].flatMap(({ s, sim, f }) => {
    const id = str(f.incident_id); if (!id || id === excludeId || f.kind !== 'incident') return [];
    const exact = str(f.fingerprint) === fp;
    if (!exact && (sim ?? 0) < 0.3) return [];
    const status = f.status === 'verified' || f.status === 'rejected' ? f.status : 'unverified';
    const score = s * (exact ? 2 : 1) * (status === 'verified' ? 1.5 : status === 'rejected' ? 0.5 : 1);
    return [{ incidentId: id, score, similarity: sim, status, exact, error: str(f.error), rootCause: str(f.root_cause), resolution: str(f.resolution), sourceRef: str(f.source_ref), createdAt: str(f.created_at) } satisfies MemoryHit];
  }).sort((a, b) => b.score - a.score).slice(0, limit);
}

const SKIP = /(^|\/)(node_modules|dist|build|out|coverage|vendor|\.next|\.git|\.turbo)\/|(^|\/)(\.env[^/]*|\.npmrc|id_rsa[^/]*|credentials[^/]*|secrets?\.[^/]+|package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$|\.(pem|key|p12|pfx|min\.js|map|snap)$/i;
const TAKE = /\.(ts|tsx|js|jsx|mjs|cjs|md|ya?ml)$|(^|\/)(package|tsconfig[^/]*)\.json$/;
export const indexable = (path: string, size: number) => size > 0 && size <= 100_000 && TAKE.test(path) && !SKIP.test(path);

export function chunk(text: string, max = 1800): string[] {
  const out: string[] = []; let cur = '';
  for (const l of text.split('\n')) { if (cur.length + l.length > max && cur) { out.push(cur); cur = ''; } cur += l.slice(0, max) + '\n'; }
  if (cur.trim()) out.push(cur);
  return out;
}
