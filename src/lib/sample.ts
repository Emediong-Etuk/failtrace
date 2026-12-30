import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { Report } from '@shared/types';
/** A recorded production investigation, exported by scripts/import-sample.ts. Absent until one exists; never hand-written. */
const Sample = z.object({ recordedAt: z.string(), investigationId: z.string(), repo: z.string(), prUrl: z.string().nullable(), fixStatus: z.string(), report: Report, events: z.array(z.object({ seq: z.number(), at: z.string(), stage: z.string(), level: z.string(), action: z.string(), message: z.string() })) });
export function sample() { const f = path.join(process.cwd(), 'data/sample.json'); return existsSync(f) ? Sample.parse(JSON.parse(readFileSync(f, 'utf8'))) : null; }
