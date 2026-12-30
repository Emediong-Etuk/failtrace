import { z } from 'zod';

export const STAGES = ['queued', 'analysis', 'memory', 'inspection', 'reproduction', 'diagnosis', 'patch', 'validation', 'complete'] as const;
export type Stage = (typeof STAGES)[number];

export const RepoName = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/).refine((s) => !/\/\.{1,2}$/.test(s), 'invalid repo');
export const Sha = z.string().regex(/^[0-9a-f]{40}$/);
export const Namespace = z.string().regex(/^t_[a-z0-9-]{1,64}_r_\d{1,20}$/);

export const Job = z.object({
  id: z.uuid(),
  kind: z.enum(['investigate', 'index']),
  repo: RepoName,
  repoId: z.number().int().positive(),
  runId: z.number().int().positive().optional(),
  namespace: Namespace,
  /** `connector` uses the organisation's GitHub connector; `installation` asks the web app for a one-hour, single-repo token. */
  access: z.enum(['connector', 'installation']),
});
export type Job = z.infer<typeof Job>;

export const Evidence = z.object({
  id: z.string().regex(/^E\d{1,3}$/),
  kind: z.enum(['log', 'commit', 'file', 'reproduction', 'incident', 'validation']),
  title: z.string().max(200),
  body: z.string().max(12_000),
  ref: z.string().max(500).optional(),
});
export type Evidence = z.infer<typeof Evidence>;

export const Edit = z.object({ path: z.string().min(1).max(300), find: z.string().min(1).max(8000), replace: z.string().max(8000) });
export type Edit = z.infer<typeof Edit>;

const Claim = z.object({ text: z.string().min(1).max(1200), evidence: z.array(z.string().max(8)).max(12) });
export type Claim = z.infer<typeof Claim>;

/** What the model is allowed to return. Everything else in a report is assembled by code. */
export const Diagnosis = z.object({
  summary: z.string().min(1).max(800),
  root_cause: z.string().min(1).max(2500),
  category: z.enum(['type-error', 'test-failure', 'dependency', 'build', 'lint', 'configuration', 'environment', 'flaky', 'unknown']),
  observations: z.array(Claim).max(10),
  hypotheses: z.array(Claim).max(6),
  uncertainties: z.array(z.string().max(600)).max(8),
  confidence: z.enum(['low', 'medium', 'high']),
  fix: z.object({
    explanation: z.string().max(2000),
    expected_result: z.string().max(800),
    side_effects: z.string().max(800),
    edits: z.array(Edit).max(6),
  }).nullable(),
});
export type Diagnosis = z.infer<typeof Diagnosis>;

export const CommandRun = z.object({
  label: z.string(), command: z.string(), exitCode: z.number().nullable(), durationMs: z.number(), output: z.string(), timedOut: z.boolean(),
});
export type CommandRun = z.infer<typeof CommandRun>;

export const MemoryHit = z.object({
  incidentId: z.string(), score: z.number(), similarity: z.number().nullable(), status: z.enum(['unverified', 'verified', 'rejected']),
  error: z.string(), rootCause: z.string(), resolution: z.string(), sourceRef: z.string(), createdAt: z.string(), exact: z.boolean(),
});
export type MemoryHit = z.infer<typeof MemoryHit>;

export const Report = z.object({
  run: z.object({ id: z.number(), url: z.string(), workflow: z.string(), branch: z.string(), sha: z.string(), job: z.string(), step: z.string(), commitMessage: z.string() }),
  error: z.object({ headline: z.string(), excerpt: z.string(), category: z.string(), fingerprint: z.string(), files: z.array(z.string()) }),
  diagnosis: Diagnosis,
  evidence: z.array(Evidence),
  similar: z.array(MemoryHit),
  reproduction: z.object({ status: z.enum(['reproduced', 'different-failure', 'not-reproduced', 'not-attempted']), reason: z.string(), environment: z.string(), commands: z.array(CommandRun) }),
  patch: z.object({ status: z.enum(['validated', 'failed-validation', 'untested', 'none']), diff: z.string(), files: z.array(z.object({ path: z.string(), before: z.string(), after: z.string() })), commands: z.array(CommandRun) }),
  timings: z.record(z.string(), z.number()),
  model: z.string(),
});
export type Report = z.infer<typeof Report>;

export const AgentEvent = z.object({
  jobId: z.uuid(), seq: z.number().int().nonnegative(), at: z.iso.datetime(), stage: z.enum(STAGES),
  level: z.enum(['info', 'success', 'warn', 'error']), action: z.string().max(80), message: z.string().max(500),
  detail: z.record(z.string(), z.unknown()).optional(),
  outcome: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('report'), report: Report }),
    z.object({ kind: z.literal('indexed'), profile: z.record(z.string(), z.unknown()) }),
    z.object({ kind: z.literal('failed'), error: z.string().max(500) }),
  ]).optional(),
});
export type AgentEvent = z.infer<typeof AgentEvent>;
