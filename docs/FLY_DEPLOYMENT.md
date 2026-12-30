# Deploying to Fly.io

| Resource | Name | Notes |
|---|---|---|
| Fly app | `failtrace` | One `shared-cpu-1x`, 512 MB Machine in `iad` that stops when idle |
| Agent Sprite | `failtrace-agent` | Private URL, $2 monthly limit |
| Runner Sprite | `failtrace-runner` | Private URL, $1 monthly limit, `infra/runner-network-policy.json`, checkpoint `base-v1` |

## Steps

1. Create both Sprites. Apply the network policy to the runner, run `infra/setup-runner.sh` on it, and save the checkpoint `base-v1`.
2. In the Fly dashboard, create the GitHub, Pinecone and OpenRouter connectors. Limit each to Sprites named `failtrace-agent`, and GitHub to your own repositories.
3. Create two limited Sprites tokens: one for the agent with `read`, `exec`, `fs`, `restore`, `start` and `stop` on `failtrace-runner`, and one for the web app with `read`, `start` and `proxy` on `failtrace-agent`. They expire, so note the date.
4. Create a PostgreSQL database. The app creates its own tables on first start.
5. Set the web app's secrets with `fly secrets import`: `DATABASE_URL`, `APP_KEY`, `AGENT_SECRET`, `SETUP_TOKEN` and `SPRITE_TOKEN`. `.env.example` explains each one.
6. Deploy the agent: `AGENT_SECRET=… RUNNER_TOKEN=… RUNNER_CHECKPOINT_AT=<create_time of base-v1> infra/deploy-agent.sh`
7. Deploy the web app: `fly deploy --ha=false --build-arg GIT_COMMIT=$(git rev-parse HEAD) --build-arg DEPLOYED_AT=$(date -u +%FT%TZ)`
8. Open `/api/setup/start?key=<SETUP_TOKEN>` and confirm the GitHub App. This works once.
9. Run `npm run verify`.

## Operating it

- `fly logs -a failtrace` shows the web app. The agent's log is on its Sprite, under its `http` service.
- To rotate the signing secret, set `AGENT_SECRET` in both places. Jobs in progress are resent.
- To cut off GitHub, Pinecone or the model at once, revoke the connector in the Fly dashboard.
- To roll back, run `fly releases -a failtrace --image`, then `fly deploy --image <previous image>`.
