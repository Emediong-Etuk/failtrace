import { parse } from 'yaml';

export type Project = { packageManager: 'npm' | 'pnpm' | 'yarn' | 'bun' | null; language: string; frameworks: string[]; testCommand: string | null; install: string | null; node: '20' | '22' | '24' };
type Read = (p: string) => string | null;
const json = (s: string | null): Record<string, any> => { try { return s ? JSON.parse(s) : {}; } catch { return {}; } };

export function detectProject(read: Read): Project {
  const pkgText = read('package.json'); const pkg = json(pkgText);
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  const pm = !pkgText ? null : read('pnpm-lock.yaml') !== null ? 'pnpm' : read('yarn.lock') !== null ? 'yarn' : read('bun.lock') !== null ? 'bun' : 'npm';
  const install = pm === 'npm' ? (read('package-lock.json') !== null ? 'npm ci --no-audit --no-fund' : 'npm install --no-audit --no-fund')
    : pm === 'pnpm' ? 'pnpm install --frozen-lockfile' : pm === 'yarn' ? 'yarn install --frozen-lockfile' : null;
  const frameworks = [['next', 'Next.js'], ['@nestjs/core', 'NestJS'], ['react', 'React'], ['express', 'Express']].filter(([d]) => d! in deps).map(([, n]) => n!);
  return {
    packageManager: pm, install, frameworks, language: read('tsconfig.json') !== null || 'typescript' in deps ? 'TypeScript' : pkgText ? 'JavaScript' : 'Unknown',
    testCommand: pkg.scripts?.test && !/no test specified/.test(pkg.scripts.test) ? `${pm} test` : null,
    node: nodeMajor(read('.nvmrc') ?? read('.node-version') ?? pkg.engines?.node),
  };
}
export function nodeMajor(v: unknown): '20' | '22' | '24' {
  const m = String(v ?? '').match(/\d+/)?.[0]; return m === '20' || m === '24' ? m : '22';
}

export type StepPlan = { command: string; cwd: string; env: Record<string, string>; node: '20' | '22' | '24' | null } | null;
/** Finds the command behind a failed step in the workflow file. Steps needing secrets or expressions are not guessed at. */
export function failedStep(workflowYaml: string, jobName: string, stepName: string): StepPlan {
  let wf: any; try { wf = parse(workflowYaml, { maxAliasCount: 20 }); } catch { return null; }
  const jobs = Object.entries<any>(wf?.jobs ?? {});
  const hit = jobs.find(([id, j]) => j?.name === jobName || id === jobName) ?? jobs.find(([id, j]) => jobName.startsWith(`${j?.name ?? id} (`)) ?? (jobs.length === 1 ? jobs[0] : undefined);
  const job = hit?.[1]; if (!Array.isArray(job?.steps)) return null;
  const step = job.steps.find((s: any) => typeof s?.run === 'string' && (s.name === stepName || `Run ${s.run.trim().split('\n')[0]}` === stepName));
  if (!step || /\$\{\{/.test(step.run)) return null;
  const setup = job.steps.find((s: any) => typeof s?.uses === 'string' && s.uses.startsWith('actions/setup-node@'));
  const nv = setup?.with?.['node-version'];
  const env = Object.fromEntries(Object.entries({ ...wf.env, ...job.env, ...step.env }).filter(([k, v]) => /^[A-Za-z_]\w*$/.test(k) && !/\$\{\{/.test(String(v))).map(([k, v]) => [k, String(v)]));
  return { command: step.run.trim(), cwd: step['working-directory'] ?? job.defaults?.run?.['working-directory'] ?? '.', env, node: nv && !/\$\{\{/.test(String(nv)) ? nodeMajor(nv) : null };
}
export const isInstall = (c: string) => /^(?:npm (?:ci|i|install)|pnpm (?:i|install)|yarn(?: install)?)(?:\s+-{1,2}[\w=-]+)*$/.test(c.trim());
