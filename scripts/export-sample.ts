/** Saves one finished production investigation of a PUBLIC repository as the public sample. Usage: DATABASE_URL=… npx tsx scripts/export-sample.ts <investigation-id> */
import { writeFileSync } from 'node:fs';
import { Pool } from 'pg';
import { redactDeep } from '../shared/redact';
import { Report } from '../shared/types';
async function main() {
  const id = process.argv[2]; if (!id) throw new Error('Give an investigation ID.');
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const i = (await db.query("SELECT i.*, r.full_name, r.private FROM investigations i JOIN repositories r ON r.id = i.repository_id WHERE i.id = $1 AND i.status = 'completed'", [id])).rows[0];
  if (!i) throw new Error('No completed investigation has that ID.'); if (i.private) throw new Error('That repository is private, so it cannot be published.');
  const events = (await db.query('SELECT seq, at, stage, level, action, message FROM events WHERE job_id = $1 ORDER BY seq', [id])).rows; await db.end();
  writeFileSync('data/sample.json', JSON.stringify(redactDeep({ recordedAt: i.completed_at, investigationId: id, repo: i.full_name, prUrl: i.pr_url, fixStatus: i.fix_status, report: Report.parse(i.report), events }), null, 1));
  console.log(`Saved ${events.length} events to data/sample.json`);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
