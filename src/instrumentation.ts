export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || !process.env.DATABASE_URL) return;
  const { q } = await import('./lib/db'); const { sweep } = await import('./lib/service');
  try { await q("UPDATE investigations SET fix_status = 'proposed' WHERE fix_status = 'creating'"); } catch (e) { console.error('startup database check failed:', (e as Error).message); }
  setInterval(() => void sweep().catch((e) => console.error('sweep failed:', e.message)), 60_000).unref();
}
