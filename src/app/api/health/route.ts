import { one } from '@/lib/db';
import { json } from '@/lib/http';
export const dynamic = 'force-dynamic';
export async function GET() { try { await one('SELECT 1'); return json({ ok: true, commit: process.env.GIT_COMMIT ?? 'unknown', deployedAt: process.env.DEPLOYED_AT ?? null }); } catch { return json({ ok: false }, 503); } }
