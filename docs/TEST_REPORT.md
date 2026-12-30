# Test report

Run on 2026-12-30 on Linux, Node 22 and PostgreSQL 16. Commands: `npm test`, `npm run e2e`.

| Suite | Result | What is real |
|---|---|---|
| Unit and security | 69 passed | Pure logic |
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
| `npm run verify` against production, commit `08e0a60` | 11 passed, 0 failed, 4 skipped until a real investigation and sample exist |

## Defects these tests found, all fixed

- A model could change a test's expected value and have the fix reported as validated.
- Starting an investigation crashed on the server.
- All write actions shared one rate limit, so ordinary use could block an approval.
- A sleeping runner Sprite refuses to restore, which would have failed the first job after any idle period.
- Repository code on the runner could delete or replace the clean checkpoint.
- Fly refuses two routes the design relied on: a connector to its own Sprites API, and the restore endpoint for a narrow token. The runner now restores itself, and a marker file proves it happened.

## Not yet verified

These need the live deployment. They are not claimed anywhere else as done.

- A complete investigation of a real failure, including a tested fix, started from the live product
- The same failure investigated twice, with the verified incident retrieved
- A draft pull request opened through the live product
- GitHub App sign-in and webhooks against real GitHub
- The four production checks that need a finished investigation
