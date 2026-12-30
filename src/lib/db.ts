import { Pool, type QueryResultRow } from 'pg';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const g = globalThis as unknown as { __pool?: Pool; __migrated?: Promise<void> };
function pool() {
  if (!g.__pool) { g.__pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 8, idleTimeoutMillis: 20_000, connectionTimeoutMillis: 10_000 }); g.__pool.on('error', (e) => console.error('database connection error:', e.message)); }
  return g.__pool;
}
export function migrate() {
  return (g.__migrated ??= (async () => {
    const c = await pool().connect();
    try { await c.query('SELECT pg_advisory_lock(727401)'); await c.query(readFileSync(path.join(process.cwd(), 'src/lib/schema.sql'), 'utf8')); }
    finally { await c.query('SELECT pg_advisory_unlock(727401)').catch(() => {}); c.release(); }
  })().catch((e) => { g.__migrated = undefined; throw e; }));
}
export async function q<T extends QueryResultRow = any>(sql: string, args: unknown[] = []): Promise<T[]> { await migrate(); return (await pool().query<T>(sql, args)).rows; }
export async function one<T extends QueryResultRow = any>(sql: string, args: unknown[] = []): Promise<T | undefined> { return (await q<T>(sql, args))[0]; }

export type Audit = { userId?: string; repositoryId?: string; runId?: number; investigationId?: string; action: string; result: string; providerRef?: string; evidenceRef?: string };
export const audit = (a: Audit) => q('INSERT INTO audit (user_id, repository_id, run_id, investigation_id, action, result, provider_ref, evidence_ref) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [a.userId ?? null, a.repositoryId ?? null, a.runId ?? null, a.investigationId ?? null, a.action, a.result, a.providerRef ?? null, a.evidenceRef ?? null]);

export async function allowed(key: string, max: number, windowS: number): Promise<boolean> {
  const bucket = Math.floor(Date.now() / 1000 / windowS);
  const r = await one<{ n: number }>('INSERT INTO rate_limits VALUES ($1,$2,1) ON CONFLICT (key,bucket) DO UPDATE SET n = rate_limits.n + 1 RETURNING n', [key, bucket]);
  if (Math.random() < 0.01) void q('DELETE FROM rate_limits WHERE key = $1 AND bucket < $2', [key, bucket]).catch(() => {});
  return r!.n <= max;
}
