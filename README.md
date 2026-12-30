# FailTrace

**Your repository should not have to solve the same problem twice.**

FailTrace is an agent that investigates failed GitHub Actions runs. It reads the log, reproduces the failure in an isolated [Fly.io Sprite](https://fly.io/sprites), finds the cause, tests a small fix, and remembers what worked. Nothing reaches your repository until you approve it, and then only as a draft pull request.

Built for Fly.io Hack-mas 2026.

**[Live app](https://failtrace.fly.dev)** · **[A real investigation, no account needed](https://failtrace.fly.dev/try/sample-investigation)** · **[Pitch video](https://youtu.be/xrdNi4uhSEk)** · **[Technical walkthrough](https://youtu.be/rfFYF9HQy5E)** · **[Live status](https://failtrace.fly.dev/status)**

## Seen working, 30 December 2026

| | First failure | Same bug, different code |
|---|---|---|
| GitHub Actions run | [52825801801](https://github.com/Emediong-Etuk/failtrace-demo/actions/runs/52825801801) | [52830169694](https://github.com/Emediong-Etuk/failtrace-demo/actions/runs/52830169694) |
| Started by | GitHub webhook | GitHub webhook |
| Memory | No match | The first incident: same error, verified |
| Reproduced on the runner | Yes | Yes |
| Time to diagnosis | 15.9 s | 24.0 s |
| Fix | One line, tests passed | A different line, tests passed |
| Outcome | Approved, [draft PR](https://github.com/Emediong-Etuk/failtrace-demo/pull/1), CI passed, merged by a person | Waiting for a decision when recorded |

Both bugs were put into a [small demo repository](https://github.com/Emediong-Etuk/failtrace-demo) on purpose. The failures, logs, fixes and pull request are real. The second run was not faster: remembering an incident adds evidence, and FailTrace still reproduces and tests every time. [The test report](docs/TEST_REPORT.md) lists what was checked and what was not.

## What it does

1. **Reads the failure.** A failed run arrives by webhook, or you paste a link.
2. **Checks its memory.** Pinecone searches this repository's past incidents by meaning and by exact error text.
3. **Reproduces it** in a clean Sprite with no credentials and almost no network.
4. **Explains the cause**, keeping facts with evidence apart from guesses.
5. **Tests a fix** by running the failing step again, and shows the result either way.
6. **Waits for you.** Approving opens a draft pull request. If CI passes there, the fix becomes trusted memory.

## Run it locally in five minutes

You need Node 22 and PostgreSQL.

```bash
git clone https://github.com/Emediong-Etuk/failtrace && cd failtrace && npm ci
```

```bash
cp .env.example .env.local   # then fill in APP_KEY, SETUP_TOKEN and AGENT_SECRET
```

```bash
npm run dev
```

The pages and API work without the agent. Real investigations need the Sprites and connectors described in [the deployment guide](docs/FLY_DEPLOYMENT.md).

## Tests

```bash
npm run build && npm test
```

```bash
npm run e2e
```

Tests expect a database at `postgres://ft:ft@127.0.0.1:5432/ft_test`, and **erase it**. Set `TEST_DATABASE_URL` to use another.

## How Fly.io is used

- **Agent Sprite** (`failtrace-agent`): keeps jobs on its own disk, so a restart resumes them, and sleeps when idle.
- **Runner Sprite** (`failtrace-runner`): runs untrusted code, and is restored from a checkpoint before every job.
- **Connectors**: the agent reaches Pinecone and the language model through Fly's gateway and never holds their keys. FailTrace's own repository is read through a GitHub connector. Repositories you connect use the GitHub App, with one-hour tokens for a single repository, read-only until you approve a fix.
- **Machine**: hosts the web app and stops when nobody is using it.

## How Pinecone is used

Two indexes with hosted embeddings, one dense and one sparse. Their rankings are merged, then raised for an identical error fingerprint or a verified fix. Each user and repository pair has its own namespace. Verified, unverified and rejected incidents are always labelled.

## Security

Repository code, logs and READMEs are treated as hostile. The [security report](docs/SECURITY.md) lists each threat, its protection, how it was checked, and the remaining risks.

## Limitations

- Reproduction supports Node.js projects using npm, pnpm or yarn. Other projects get a diagnosis and an untested fix.
- Steps that need secrets, services such as databases, or third-party actions cannot be reproduced.
- Dependencies that download from outside the npm registry will fail to install in the runner.
- One investigation runs at a time.
- A fix may not change tests, workflows or lockfiles. If one of those is the cause, FailTrace explains it and leaves the change to you.
- Sign-in needs a GitHub account.
- Tested live on two failures in one small repository. Larger projects will take longer and are less proven.

## Documentation

[Architecture](docs/ARCHITECTURE.md) · [Submission text](docs/SUBMISSION.md) · [Deployment](docs/FLY_DEPLOYMENT.md) · [Security](docs/SECURITY.md) · [Tests](docs/TEST_REPORT.md)

## Licence

[MIT](LICENSE)
