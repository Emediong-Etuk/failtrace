import { connector, request, UpstreamError } from './gateway';
import { fuse, type MemoryRecord, type RawHit } from '../shared/memory';
import type { Gh } from '../shared/github';

const API = { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'failtrace' };
/** GitHub through the connector, or with a one-hour single-repo installation token that is only ever held in memory. */
export class GitHub {
  constructor(private token: string | null) {}
  private async url(p: string) { return (this.token ? 'https://api.github.com' : await connector('github')) + p; }
  private headers(extra = {}) { return { ...API, ...(this.token ? { authorization: `Bearer ${this.token}` } : {}), ...extra }; }
  json: Gh = async (method, path, body) => {
    const r = await request('GitHub', await this.url(path), { method, headers: this.headers(body ? { 'content-type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined, retry: method === 'GET' });
    return r.status === 204 ? null : r.json();
  };
  /** Follows GitHub's one redirect to its download hosts by hand, without forwarding credentials. */
  private async download(path: string, limit: number): Promise<Buffer> {
    let r = await request('GitHub', await this.url(path), { headers: this.headers(), redirect: 'manual', timeoutMs: 60_000 });
    if (r.status >= 300 && r.status < 400) {
      const to = new URL(r.headers.get('location') ?? '');
      if (to.protocol !== 'https:' || !/(^|\.)(github\.com|githubusercontent\.com|blob\.core\.windows\.net)$/.test(to.hostname)) throw new UpstreamError('GitHub', 502, 'unexpected redirect host');
      r = await request('GitHub download', to.href, { redirect: 'error', timeoutMs: 60_000 });
    }
    const parts: Uint8Array[] = []; let n = 0;
    for await (const c of r.body as unknown as AsyncIterable<Uint8Array>) { n += c.length; if (n > limit) throw new UpstreamError('GitHub', 413, `download is larger than ${limit >> 20} MB`); parts.push(c); }
    return Buffer.concat(parts);
  }
  logs = async (repo: string, jobId: number) => (await this.download(`/repos/${repo}/actions/jobs/${jobId}/logs`, 64 << 20)).toString('utf8');
  tarball = (repo: string, sha: string) => this.download(`/repos/${repo}/tarball/${sha}`, 60 << 20);
}

const DENSE = 'failtrace-dense', SPARSE = 'failtrace-sparse';
const PH = { 'x-pinecone-api-version': '2025-10' };
/** Hybrid memory: a dense and a sparse index with Pinecone-hosted embeddings. Every call names one tenant-and-repo namespace. */
export class Memory {
  constructor(private ns: string) {}
  private async call(index: string, op: string, body: string, type = 'application/json') {
    const r = await request('Pinecone', `${await connector('pinecone')}/indexes/${index}/records/namespaces/${encodeURIComponent(this.ns)}/${op}`, { method: 'POST', headers: { ...PH, 'content-type': type }, body, timeoutMs: 10_000 });
    const t = await r.text(); return t ? JSON.parse(t) : null;
  }
  async upsert(records: MemoryRecord[]) {
    for (let i = 0; i < records.length; i += 90) {
      const body = records.slice(i, i + 90).map((r) => JSON.stringify(r)).join('\n');
      await Promise.all([DENSE, SPARSE].map((x) => this.call(x, 'upsert', body, 'application/x-ndjson')));
    }
  }
  private async query(index: string, text: string, kind: string, k: number): Promise<RawHit[]> {
    try {
      const r = await this.call(index, 'search', JSON.stringify({ query: { inputs: { text }, top_k: k, filter: { kind: { $eq: kind } } } }));
      return r.result.hits.map((h: any) => ({ id: h._id, score: h._score, fields: h.fields }));
    } catch (e) { if (e instanceof UpstreamError && e.status === 404) return []; throw e; }
  }
  async incidents(text: string, fp: string, exclude: string) {
    const [d, s] = await Promise.all([this.query(DENSE, text, 'incident', 10), this.query(SPARSE, text, 'incident', 10)]);
    return fuse(d, s, fp, exclude);
  }
  async code(text: string) { return (await this.query(DENSE, text, 'code', 6)).map((h) => ({ path: String(h.fields.path), text: String(h.fields.chunk_text), score: h.score })); }
}

const MODELS = (process.env.FAILTRACE_MODELS ?? 'anthropic/claude-haiku-5.5,z-ai/glm-5.3:free').split(',');
export async function chatJson(messages: { role: string; content: string }[], schema: object): Promise<{ value: unknown; model: string }> {
  let err: unknown;
  for (const model of MODELS) try {
    const r = await request('OpenRouter', `${await connector('openrouter')}/chat/completions`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, timeoutMs: 90_000,
      body: JSON.stringify({ model, messages, max_tokens: 6000, temperature: 0, response_format: { type: 'json_schema', json_schema: { name: 'step', strict: true, schema } } }),
    });
    const j: any = await r.json(); const c = j.choices?.[0]?.message?.content;
    if (typeof c !== 'string') throw new Error('model returned no content');
    return { value: JSON.parse(c.replace(/^```(?:json)?\s*|\s*```$/g, '')), model: j.model ?? model };
  } catch (e) { err = e; }
  throw err;
}
