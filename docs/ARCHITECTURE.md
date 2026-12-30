# FailTrace architecture

Status: infrastructure provisioned; application not built yet.

## Components

| Component | Where | Role |
|---|---|---|
| Web app and API | Fly Machine (planned) | UI, auth, webhooks, approvals, SSE |
| PostgreSQL | Neon (planned) | Users, repos, investigations, append-only audit |
| `failtrace-agent` | Fly Sprite (live) | Investigation engine; the only holder of connector access |
| `failtrace-runner` | Fly Sprite (live) | Runs untrusted repository code |
| Pinecone, GitHub, LLM | Sprites connectors (pending setup) | Incident memory, repo access, analysis |

## Why two Sprites

The connector gateway authenticates the calling *Sprite*, not the process. If a
repository's `postinstall` script ran in the agent's Sprite, it could call the
GitHub and Pinecone connectors. Repository code therefore runs in a separate
Sprite that connector policies must not match (policies use the name prefix
`failtrace-agent`).

`infra/runner-network-policy.json` limits the runner to read-only requests to
package registries. It is enforced by the Sprites host, outside the Sprite.

## Observed on 2026-12-30

| Check | Result |
|---|---|
| Agent file survives stop and cold start | Pass |
| Runner GET registry.npmjs.org | 200 |
| Runner PUT registry.npmjs.org | 403 |
| Runner to github.com, example.org | Does not resolve |
| Runner connector access denied | Not tested: no connectors exist yet |
| Runner to 169.254.169.254 | HTTP 400; needs investigation |

Monthly spend limits: agent $2, runner $1.
