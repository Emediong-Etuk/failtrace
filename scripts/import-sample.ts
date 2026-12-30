/** Validates, redacts and saves an exported investigation (JSON on stdin) as the public sample. Refuses private repositories. */
import { readFileSync, writeFileSync } from 'node:fs';
import { redactDeep } from '../shared/redact';
import { Report } from '../shared/types';
const { private: hidden, ...s } = JSON.parse(readFileSync(0, 'utf8'));
if (hidden !== false) { console.error('That repository is private, so it cannot be published.'); process.exit(1); }
writeFileSync('data/sample.json', JSON.stringify({ ...(redactDeep(s) as object), report: Report.parse(redactDeep(s.report)) }, null, 1));
console.log(`Saved ${s.events.length} events, fix ${s.fixStatus}`);
