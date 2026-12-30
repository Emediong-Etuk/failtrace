# FailTrace

**Your repository should not have to solve the same problem twice.**

FailTrace is an agent that investigates failed GitHub Actions runs. It reads the log, reproduces the failure in an isolated [Fly.io Sprite](https://fly.io/sprites), finds the cause, tests a small fix, and remembers what worked. Nothing reaches your repository until you approve it, and then only as a draft pull request.

Built for Fly.io Hack-mas 2026.

> **Status, 30 December 2026.** The web app is deployed at <https://failtrace.fly.dev>, and all 11 production checks that can run so far pass. No investigation has been started from the site yet. The engine has reproduced and correctly diagnosed one real GitHub Actions failure when started by hand. [The test report](docs/TEST_REPORT.md) lists exactly what has and has not been verified.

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
- **Connectors**: GitHub, Pinecone and the language model are reached through Fly's gateway, so the agent never holds their keys.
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

## Documentation

[Architecture](docs/ARCHITECTURE.md) · [Deployment](docs/FLY_DEPLOYMENT.md) · [Security](docs/SECURITY.md) · [Tests](docs/TEST_REPORT.md)

## Licence

[MIT](LICENSE)
