# Test report

Run on 2026-12-30 on Linux, Node 22 and PostgreSQL 16. Commands: `npm test`, `npm run e2e`.

| Suite | Result | What is real |
|---|---|---|
| Unit and security | 70 passed | Pure logic |
| Investigation engine | 24 passed | Real commands on a real fixture. GitHub, Pinecone, the model and the runner Sprite are simulated |
| Web app and API | 23 passed | Real production build and real PostgreSQL. The agent is a signed stand-in |
| Browser journeys | 6 passed | Real Chromium against the same server; WCAG 2 A and AA checks on 11 pages at 1280 and 375 pixels |
| `npm audit` (production) | 0 known vulnerabilities | |

## Checked on real infrastructure

| Check | Result |
|---|---|
| Agent Sprite keeps files through a stop and cold start | Pass |
| Connectors work from the agent and are refused from the runner | Pass |
| Pinecone returns the right record first | Pass: dense 0.40 s, sparse 0.09 s (target under 5 s) |
| Runner restore, install and failing test | Pass: 2.5 s, 9.7 s and 1.5 s, on a small Vitest project |
| Engine on the agent Sprite, real failure ([run 52806062527](https://github.com/Emediong-Etuk/failtrace/actions/runs/52806062527)) | Pass: the same error was reproduced in the runner, and the correct cause (two copies of `playwright-core`) was found in 30.7 s against a target of 2 minutes. Pinecone took 0.29 s. It proposed no fix, since the change belongs in the lockfile. Started by hand, not through the web app |
| `npm run verify` against production, commit `62de14a` | **15 passed, 0 failed, 0 skipped** |

## Defects these tests found, all fixed

- A model could change a test's expected value and have the fix reported as validated.
- Starting an investigation crashed on the server.
- All write actions shared one rate limit, so ordinary use could block an approval.
- A sleeping runner Sprite refuses to restore, which would have failed the first job after any idle period.
- Repository code on the runner could delete or replace the clean checkpoint.
- The first real sample showed a link and a scrolling timeline that failed accessibility checks, and pull request titles that were cut mid-sentence.
- Fly refuses two routes the design relied on: a connector to its own Sprites API, and the restore endpoint for a narrow token. The runner now restores itself, and a marker file proves it happened.

## Live investigations

Both started from GitHub webhooks after a bug was pushed to [failtrace-demo](https://github.com/Emediong-Etuk/failtrace-demo) on purpose.

| | [Run 52825801801](https://github.com/Emediong-Etuk/failtrace-demo/actions/runs/52825801801) | [Run 52830169694](https://github.com/Emediong-Etuk/failtrace-demo/actions/runs/52830169694) | Target |
|---|---|---|---|
| Investigation | `a4684045` | `5156635f` | |
| Time to diagnosis | 15.9 s | 24.0 s | under 120 s |
| Total | 16.7 s | 24.9 s | |
| Pinecone search | 0.40 s | 0.42 s | under 5 s |
| Reproduced | Yes | Yes | |
| Memory | No match, correctly | First incident, verified, same error, 0.93 similarity | |
| Fix | Passed the failing step | Passed the failing step | |
| Approval | By the repository owner | Not decided when recorded | |

[Pull request 1](https://github.com/Emediong-Etuk/failtrace-demo/pull/1) was opened as a draft after approval. CI passed and the owner merged it. FailTrace then marked the incident verified.

Duplicate investigations: 0 of 2. Investigations with an audit trail: 2 of 2. Automatic merges: 0.

The second run took longer because the runner took longer to restore. Two runs are too few to state an average.

## Not verified live

- Private repositories, pnpm and yarn projects, and large repositories
- Behaviour under many simultaneous users; one investigation runs at a time
- Rejecting a fix, revoking access and recovering from an outage have only been tested automatically
