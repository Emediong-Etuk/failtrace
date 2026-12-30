import type { AgentEvent, CommandRun, Diagnosis, Evidence, Job, MemoryHit, Report } from '../shared/types';
import { extractError, sameFailure, cleanLog, normalizePath } from '../shared/logs';
import { chunk, incidentRecord, indexable, type MemoryRecord } from '../shared/memory';
import { detectProject, failedStep, isInstall } from '../shared/project';
import { applyEdits, unifiedDiff } from '../shared/patch';
import { redact, redactDeep } from '../shared/redact';
import { GitHub, Memory } from './clients';
import { Runner, REPO_DIR } from './runner';
import { Workspace } from './workspace';
import { diagnose } from './diagnose';

export type Emit = (e: Pick<AgentEvent, 'stage' | 'action' | 'message'> & Partial<Pick<AgentEvent, 'level' | 'detail' | 'outcome'>>) => void;
export type Deps = { gh: GitHub; memory: Memory; runner: Runner; dir: string };

export async function investigate(job: Job, d: Deps, emit: Emit): Promise<Report> {
  const { gh, memory, runner } = d; const repo = job.repo;
  const timings: Record<string, number> = {}; let mark = Date.now();
  const lap = (k: string) => { timings[k] = Date.now() - mark; mark = Date.now(); };
  const evidence: Evidence[] = [];
  const add = (e: Omit<Evidence, 'id'>) => { const id = `E${evidence.length + 1}`; evidence.push({ ...e, title: redact(e.title).slice(0, 200), body: redact(e.body).slice(0, 12_000), id }); return id; };
  const start = Date.now();

  // 1. What failed
  const run = await gh.json('GET', `/repos/${repo}/actions/runs/${job.runId}`);
  if (run.repository?.id !== job.repoId) throw new Error('workflow run does not belong to this repository');
  if (run.conclusion !== 'failure') throw new Error(`workflow run did not fail (conclusion: ${run.conclusion ?? run.status})`);
  const jobs = await gh.json('GET', `/repos/${repo}/actions/runs/${job.runId}/jobs?filter=latest&per_page=100`);
  const fj = jobs.jobs.find((j: any) => j.conclusion === 'failure'); if (!fj) throw new Error('no failed job in this run');
  const step: string = fj.steps?.find((s: any) => s.conclusion === 'failure')?.name ?? '';
  const log = await gh.logs(repo, fj.id);
  emit({ stage: 'analysis', action: 'logs.retrieved', message: `Retrieved ${(log.length / 1024).toFixed(0)} KB of logs from job "${fj.name}"`, level: 'success', detail: { jobId: fj.id, step } });
  const error = extractError(log) ?? { headline: `Step "${step || fj.name}" failed without a recognisable error`, excerpt: redact(cleanLog(log).slice(-60).join('\n')).slice(0, 6000), category: 'unknown', fingerprint: '0'.repeat(16), files: [] };
  add({ kind: 'log', title: `${fj.name} / ${step}`, body: error.excerpt, ref: fj.html_url });
  const commit = await gh.json('GET', `/repos/${repo}/commits/${run.head_sha}`);
  const patches = (commit.files ?? []).filter((f: any) => f.patch && indexable(f.filename, 1)).slice(0, 12);
  add({ kind: 'commit', title: `${run.head_sha.slice(0, 7)} ${commit.commit.message.split('\n')[0]}`, body: patches.map((f: any) => `${f.filename}\n${f.patch}`).join('\n\n').slice(0, 11_000) || 'No readable source changes.', ref: commit.html_url });
  emit({ stage: 'analysis', action: 'error.extracted', message: error.headline.slice(0, 400), detail: { category: error.category, fingerprint: error.fingerprint } });
  lap('analysis');

  // 2. Has this repository seen it before? Memory being down must not stop the investigation.
  let similar: MemoryHit[] = []; let related: { path: string; text: string; score: number }[] = [];
  const query = [error.headline, error.files.join(' '), error.excerpt.slice(0, 1000)].join('\n');
  try {
    const t = Date.now();
    [similar, related] = await Promise.all([memory.incidents(query, error.fingerprint, job.id), memory.code(query)]);
    timings.pinecone = Date.now() - t;
    emit({ stage: 'memory', action: 'memory.searched', level: similar.length ? 'success' : 'info', message: similar.length ? `Found ${similar.length} similar past incident${similar.length > 1 ? 's' : ''}${similar[0]!.status === 'verified' ? ', the best one with a verified fix' : ''}` : 'No similar past incident in this repository', detail: { ms: timings.pinecone, hits: similar.map((s) => ({ id: s.incidentId, status: s.status, exact: s.exact, similarity: s.similarity })) } });
    for (const s of similar.slice(0, 3)) add({ kind: 'incident', title: `${s.status} incident ${s.incidentId.slice(0, 8)}${s.exact ? ' (same error signature)' : ''}`, body: `Status: ${s.status}\nError: ${s.error}\nRoot cause: ${s.rootCause}\nResolution:\n${s.resolution}`, ref: s.sourceRef });
  } catch (e) { emit({ stage: 'memory', action: 'memory.unavailable', level: 'warn', message: `Incident memory unavailable, continuing without it: ${redact((e as Error).message)}`.slice(0, 480) }); }
  lap('memory');

  // 3. Read the code
  const tar = await gh.tarball(repo, run.head_sha);
  const ws = await Workspace.open(`${d.dir}/${job.id}`, tar);
  try {
    const project = detectProject(ws.read);
    const suspects = [...new Set([...error.files.map(normalizePath), ...related.map((r) => r.path)])].filter((f) => ws.readForModel(f) !== null).slice(0, 5);
    for (const f of suspects) add({ kind: 'file', title: f, body: ws.readForModel(f)!.slice(0, 11_000), ref: `https://github.com/${repo}/blob/${run.head_sha}/${f}` });
    emit({ stage: 'inspection', action: 'repo.inspected', level: 'success', message: `Checked out ${ws.files.length} files at ${run.head_sha.slice(0, 7)} (${[project.language, ...project.frameworks].join(', ')})`, detail: { suspects, packageManager: project.packageManager } });
    lap('inspection');

    // 4. Reproduce it in the runner Sprite
    const wfPath = String(run.path ?? '').split('@')[0]!;
    const plan = failedStep(ws.read(wfPath) ?? '', fj.name, step);
    const command = plan?.command ?? project.testCommand; const node = plan?.node ?? project.node;
    const opts = { cwd: plan?.cwd ?? '.', env: plan?.env ?? {}, node };
    const environment = `Fly Sprite failtrace-runner, Node ${node}, unprivileged user, npm registry access only`;
    let reproduction: Report['reproduction'] = { status: 'not-attempted', reason: '', environment, commands: [] };
    let ready = false;
    if (!project.install || !command) reproduction.reason = !project.install ? 'Only Node.js projects using npm, pnpm or yarn are supported for reproduction.' : 'The failing step needs secrets or uses an action, so it cannot be run in isolation.';
    else try {
      await runner.reset(); emit({ stage: 'reproduction', action: 'runner.reset', message: 'Runner Sprite restored to its clean checkpoint' });
      await runner.loadRepo(tar);
      const cmds: CommandRun[] = [];
      const exec = async (label: string, c: string, cwd: string, timeoutMs: number) => { const r = await runner.run(label, c, { ...opts, cwd, timeoutMs }); cmds.push(r); emit({ stage: 'reproduction', action: 'command.finished', level: r.exitCode === 0 ? 'success' : 'warn', message: `${r.command.split('\n')[0]!.slice(0, 200)} exited ${r.timedOut ? 'on timeout' : r.exitCode} after ${(r.durationMs / 1000).toFixed(1)}s`, detail: { exitCode: r.exitCode, ms: r.durationMs } }); return r; };
      const installing = isInstall(command);
      const inst = installing ? null : await exec('Install dependencies', project.install, '.', 240_000);
      if (inst && inst.exitCode !== 0) reproduction = { ...reproduction, status: 'different-failure', reason: 'Dependency installation failed in the sandbox, before the failing step.', commands: cmds };
      else {
        const r = await exec('Failing step', command, opts.cwd, 180_000); ready = true;
        const same = r.exitCode !== 0 && sameFailure(error, r.output);
        reproduction = { ...reproduction, commands: cmds, status: same ? 'reproduced' : r.exitCode === 0 ? 'not-reproduced' : 'different-failure', reason: same ? 'The same error occurred in the sandbox.' : r.exitCode === 0 ? 'The step passed in the sandbox, so the failure may depend on the CI environment or be intermittent.' : 'The step failed in the sandbox with a different error.' };
      }
    } catch (e) { reproduction.reason = `Sandbox unavailable: ${redact((e as Error).message)}`.slice(0, 400); }
    for (const c of reproduction.commands) add({ kind: 'reproduction', title: `${c.label}: exit ${c.exitCode ?? 'timeout'}`, body: `$ ${c.command}\n${c.output.slice(-6000)}` });
    emit({ stage: 'reproduction', action: `reproduction.${reproduction.status}`, level: reproduction.status === 'reproduced' ? 'success' : 'warn', message: reproduction.reason });
    lap('reproduction');

    // 5. Diagnose, then 6. try the fix, with one corrected attempt
    let diagnosis!: Diagnosis, model = ''; let patch: Report['patch'] = { status: 'none', diff: '', files: [], commands: [] }; let retry: string | undefined;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const r = await diagnose({ evidence, files: ws.files, workspace: ws, addEvidence: add, retry, previous: retry ? diagnosis : undefined, onRead: (m) => emit({ stage: 'diagnosis', action: 'agent.inspected', message: redact(m).slice(0, 300) }) });
      diagnosis = redactDeep({ ...r.diagnosis, fix: null }) as Diagnosis; diagnosis.fix = r.diagnosis.fix; model = r.model;
      if (attempt === 1) { timings.diagnosis = Date.now() - mark; timings.toDiagnosis = Date.now() - start; emit({ stage: 'diagnosis', action: 'cause.identified', level: 'success', message: diagnosis.summary.slice(0, 480), detail: { confidence: diagnosis.confidence } }); }
      if (!diagnosis.fix?.edits.length) { patch = { status: 'none', diff: '', files: [], commands: [] }; break; }
      const { files, errors } = applyEdits(diagnosis.fix.edits, ws.read);
      if (errors.length) { patch = { status: 'none', diff: '', files: [], commands: [] }; retry = `The edits were rejected:\n${errors.join('\n')}`; emit({ stage: 'patch', action: 'patch.rejected', level: 'warn', message: errors[0]!.slice(0, 400) }); continue; }
      const diff = unifiedDiff(files); patch = { status: 'untested', diff, files, commands: [] };
      emit({ stage: 'patch', action: 'patch.prepared', message: `Prepared a fix touching ${files.map((f) => f.path).join(', ')}`.slice(0, 480) });
      if (reproduction.status !== 'reproduced' || !ready || !command) { emit({ stage: 'validation', action: 'validation.skipped', level: 'warn', message: 'The failure was not reproduced, so a passing run would prove nothing. The fix is marked untested.' }); break; }
      await runner.exec(['git', 'checkout', '-q', '--', '.'], { dir: REPO_DIR });
      for (const f of files) { await runner.write('/tmp/patched', f.after); const w = await runner.exec(['sh', '-c', 'cat /tmp/patched > "$1"', 'sh', `${REPO_DIR}/${f.path}`]); if (w.exit_status !== 0) throw new Error('could not write the patch in the runner'); }
      const v = await runner.run('Failing step with the fix', command, { ...opts, timeoutMs: 180_000 });
      const cmds = [v];
      if (v.exitCode === 0 && project.testCommand && project.testCommand !== command) cmds.push(await runner.run('Full test command with the fix', project.testCommand, { ...opts, cwd: '.', timeoutMs: 180_000 }));
      const ok = cmds.every((c) => c.exitCode === 0);
      patch = { status: ok ? 'validated' : 'failed-validation', diff, files, commands: cmds };
      for (const c of cmds) add({ kind: 'validation', title: `${c.label}: exit ${c.exitCode ?? 'timeout'}`, body: `$ ${c.command}\n${c.output.slice(-5000)}` });
      emit({ stage: 'validation', action: ok ? 'validation.passed' : 'validation.failed', level: ok ? 'success' : 'warn', message: ok ? 'The failing step passes with the fix applied' : `The fix did not pass (attempt ${attempt} of 2)` });
      if (ok) break;
      retry = cmds.at(-1)!.output.slice(-5000);
    }
    lap('patch'); timings.total = Date.now() - start;
    return {
      run: { id: run.id, url: run.html_url, workflow: run.name ?? '', branch: run.head_branch ?? '', sha: run.head_sha, job: fj.name, step, commitMessage: redact(commit.commit.message.split('\n')[0]).slice(0, 200) },
      error, diagnosis, evidence, similar, reproduction, patch, timings, model,
    };
  } finally { ws.dispose(); }
}

export async function remember(m: Memory, job: { id: string; repoId: number }, r: Report, status: MemoryHit['status']) {
  await m.upsert([incidentRecord(job.id, job.repoId, r, status, new Date().toISOString())]);
}

export async function indexRepo(job: Job, d: Deps, emit: Emit) {
  const info = await d.gh.json('GET', `/repos/${job.repo}`); if (info.id !== job.repoId) throw new Error('repository identity changed');
  const head = await d.gh.json('GET', `/repos/${job.repo}/commits/${encodeURIComponent(info.default_branch)}`);
  const ws = await Workspace.open(`${d.dir}/${job.id}`, await d.gh.tarball(job.repo, head.sha));
  try {
    const project = detectProject(ws.read); const at = new Date().toISOString();
    emit({ stage: 'analysis', action: 'index.scanned', message: `Scanned ${ws.files.length} files`, detail: { progress: 30 } });
    const score = (f: string) => (/readme|contributing|docs\//i.test(f) ? 0 : /(^|\/)package\.json$|^\.github\/workflows\//.test(f) ? 1 : /^(src|lib|app|packages|apps)\//.test(f) ? 2 : 3);
    const files = ws.files.filter((f) => ws.readForModel(f) !== null && indexable(f, 1)).sort((a, b) => score(a) - score(b)).slice(0, 150);
    const recs: MemoryRecord[] = files.flatMap((f) => chunk(ws.read(f)!).slice(0, 6).map((c, i) => ({ _id: `code:${f}#${i}`.slice(0, 500), kind: 'code' as const, repo_id: String(job.repoId), chunk_text: redact(`${f}\n${c}`), path: f, commit: head.sha, language: project.language, created_at: at })));
    for (let i = 0; i < recs.length; i += 90) { await d.memory.upsert(recs.slice(i, i + 90)); emit({ stage: 'memory', action: 'index.progress', message: `Indexed ${Math.min(i + 90, recs.length)} of ${recs.length} sections`, detail: { progress: 30 + Math.round((70 * Math.min(i + 90, recs.length)) / recs.length) } }); }
    const dirs = [...new Set(ws.files.filter((f) => /\.(ts|tsx|js|jsx)$/.test(f) && f.includes('/')).map((f) => f.split('/')[0]!))].slice(0, 8);
    return { ...project, files: files.length, sections: recs.length, commit: head.sha, workflows: ws.files.filter((f) => /^\.github\/workflows\/.+\.ya?ml$/.test(f)), sourceDirs: dirs, docs: ws.files.filter((f) => /\.md$/i.test(f)).slice(0, 10) };
  } finally { ws.dispose(); }
}
