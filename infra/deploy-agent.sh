#!/bin/bash
# Puts the agent bundle on the failtrace-agent Sprite and restarts its service. Reads AGENT_SECRET and RUNNER_TOKEN from the environment.
set -euo pipefail
: "${AGENT_SECRET:?set AGENT_SECRET}" "${RUNNER_TOKEN:?set RUNNER_TOKEN}"; CP_AT=${RUNNER_CHECKPOINT_AT:?set RUNNER_CHECKPOINT_AT to the create_time of base-v1}; APP_URL=${APP_URL:-https://failtrace.fly.dev}; SPRITE=${SPRITE:-failtrace-agent}; ORG=${FLY_ORG:-personal}
npm run -s build:agent
API=/v1/sprites/$SPRITE; V='Sprites-Api-Version: 2026-12-01'
put() { fly sprites api -o "$ORG" "$API/fs/write?path=$1&mode=$2" -sS -f -X PUT -H "$V" -H 'content-type: application/octet-stream' --data-binary @-; echo; }
fly sprites exec -s "$SPRITE" -- mkdir -p /home/sprite/failtrace
put /home/sprite/failtrace/agent.mjs 0644 < dist/agent.mjs
# The file is sent over stdin, so the secret never appears in a process list. Only the agent's own user can read it.
printf 'FAILTRACE_AGENT_SECRET=%s\nFAILTRACE_APP_URL=%s\nFAILTRACE_RUNNER_CHECKPOINT_AT=%s\nFAILTRACE_RUNNER_TOKEN=%s\nPORT=8080\n' "$AGENT_SECRET" "$APP_URL" "$CP_AT" "$RUNNER_TOKEN" | put /home/sprite/failtrace/env 0600
fly sprites exec -s "$SPRITE" -- bash -lc 'cd ~/failtrace && sprite-env service delete http 2>/dev/null; sprite-env service register http --port 8080 --protocol http -- bash -lc "set -a; . /home/sprite/failtrace/env; set +a; exec node /home/sprite/failtrace/agent.mjs"'
# Registering again does not replace a running process, so restart it to load the new code.
fly sprites exec -s "$SPRITE" -- /.sprite/bin/sprite-env services restart http
