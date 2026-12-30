# Architecture

```mermaid
flowchart LR
  GH[GitHub Actions] -- signed webhook --> W
  U[Browser] -- session --> W[Web app<br/>Fly Machine]
  W --- DB[(PostgreSQL<br/>Neon)]
  W -- signed job --> A[failtrace-agent<br/>Fly Sprite]
  A -- signed events --> W
  W -- live events --> U
  A -- connector --> G2[GitHub]
  A -- connector --> P[(Pinecone)]
  A -- connector --> L[Language model]
  A -- token limited to this Sprite --> R[failtrace-runner<br/>Fly Sprite]
  R -- GET only --> N[npm registry]
```

| Component | Role |
|---|---|
| Web app and API (`src/`) | Pages, sign-in, webhooks, approvals, live event streams, audit log |
| `failtrace-agent` (`agent/`) | The investigation engine. The only place connectors work |
| `failtrace-runner` | Runs untrusted repository code. No connectors, no credentials |
| PostgreSQL | Accounts, repositories, investigations, events, append-only audit |
| Pinecone | Incident and code memory, one namespace per user and repository |

## One investigation

1. A verified webhook, a pasted link or a picked run creates one row. A unique key on repository and run stops duplicates.
2. The web app sends a signed job. The agent saves it to its own disk before answering, so a restart resumes it.
3. The agent reads the run, its log and commit, then extracts the error and a fingerprint of it.
4. It searches Pinecone twice, by meaning (dense) and by exact terms (sparse), and merges the two rankings. A matching fingerprint and a verified fix rank higher.
5. It locks the runner's control socket, restores the `base-v1` checkpoint and locks the socket again. If any of that cannot be proven, no repository code runs. Then it installs dependencies and runs the step that failed. "Reproduced" means the same error came back, not just any failure.
6. The model may read files and search text, up to six steps, then must answer in a fixed format. Claims without real evidence are moved to "inferred".
7. The fix is applied in the runner and the failing step runs again. If the failure was never reproduced, the fix is labelled untested, because a pass would prove nothing. A failed fix gets one corrected attempt.
8. The incident is stored as **unverified**. Nothing goes to GitHub until a person approves, and then only as a draft pull request.
9. It becomes **verified** only when CI passes on that pull request or a person merges it.

## Why two Sprites

The connector gateway recognises the calling *Sprite*, not the process. If a repository's `postinstall` script ran in the agent's Sprite, it could use the GitHub and Pinecone connectors. So repository code runs in another Sprite that connector policies refuse. `infra/runner-network-policy.json` limits that Sprite to reading package registries, and Fly enforces it from outside.

## GitHub access

FailTrace's own repositories (`CONNECTOR_REPO` and names starting with it) are read through the Fly GitHub connector, whose policy allows only those paths. A connector belongs to one organisation, so it cannot safely serve other users. Everyone else installs the FailTrace GitHub App: each job gets a one-hour, read-only token for one repository, and a token that can write is created only at approval.

## Choices worth knowing

- **Sign-in is GitHub only.** The brief asked for registration and recovery; GitHub provides both, and there is no password for FailTrace to leak.
- **The web app is one Next.js server.** A job queue would add a service without adding reliability here: the database holds the queue and a sweep resends unacknowledged jobs.
- **The agent holds one token.** Fly does not allow a connector to its own Sprites API, so the agent keeps a 60-day token that works only on `failtrace-runner`. The agent Sprite never runs repository code.
- **Model access goes through a connector**, so no provider key exists in any process we run.
