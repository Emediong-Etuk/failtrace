import { RepoName } from './types';

/** Only github.com Actions run URLs are accepted; the result is IDs, never a URL to fetch, which rules out SSRF. */
export function parseRunUrl(input: string): { repo: string; runId: number } | null {
  let u: URL; try { u = new URL(input.trim()); } catch { return null; }
  if (u.protocol !== 'https:' || u.host !== 'github.com' || u.username || u.password) return null;
  const m = u.pathname.match(/^\/([^/]+\/[^/]+)\/actions\/runs\/(\d{1,15})(?:\/|$)/);
  return m && RepoName.safeParse(m[1]).success ? { repo: m[1]!, runId: Number(m[2]) } : null;
}
export type Gh = (method: string, path: string, body?: unknown) => Promise<any>;

/** Opens a draft PR from file contents. Never touches the default branch, and has no code path that merges. */
export async function createDraftPr(gh: Gh, o: { repo: string; base: string; baseSha: string; investigationId: string; files: { path: string; after: string }[]; title: string; body: string }) {
  RepoName.parse(o.repo);
  const branch = `failtrace/fix-${o.investigationId.slice(0, 8)}`;
  const existing = await gh('GET', `/repos/${o.repo}/pulls?state=all&head=${encodeURIComponent(o.repo.split('/')[0] + ':' + branch)}`);
  if (existing[0]) return { url: existing[0].html_url as string, number: existing[0].number as number, branch };
  const commit = await gh('GET', `/repos/${o.repo}/git/commits/${o.baseSha}`);
  const tree = await gh('POST', `/repos/${o.repo}/git/trees`, { base_tree: commit.tree.sha, tree: o.files.map((f) => ({ path: f.path, mode: '100644', type: 'blob', content: f.after })) });
  const c = await gh('POST', `/repos/${o.repo}/git/commits`, { message: o.title, tree: tree.sha, parents: [o.baseSha] });
  await gh('POST', `/repos/${o.repo}/git/refs`, { ref: `refs/heads/${branch}`, sha: c.sha });
  const pr = await gh('POST', `/repos/${o.repo}/pulls`, { title: o.title, head: branch, base: o.base, body: o.body, draft: true });
  return { url: pr.html_url as string, number: pr.number as number, branch };
}
