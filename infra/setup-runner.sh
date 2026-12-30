#!/bin/bash
# Builds the runner Sprite's clean base. Run as the sprite user on failtrace-runner, then take the checkpoint "base-v1".
# Everything comes from the npm registry, the only place the runner's network policy allows.
set -euo pipefail
W=$(mktemp -d); cd "$W"
NPM_CLI="$(npm root -g)/npm/bin/npm-cli.js"; NODE="$(node -p process.execPath)"
get() { # node version, npm version
  local major=${1%%.*} d="$W/$1"; mkdir -p "$d/x"; cd "$d"
  npm pack --silent "node-linux-x64@$1" >/dev/null; tar xzf node-linux-x64-*.tgz -C x --strip-components=1
  sudo install -D -m 755 x/bin/node "/opt/node/$major/bin/node"
  sudo "$NODE" "$NPM_CLI" install --silent -g --prefix "/opt/node/$major" "npm@$2" pnpm@9 yarn@1
}
get 20.20.2 10 & A=$!; get 22.24.0 10 & B=$!; get 24.24.0 11 & C=$!; wait $A; wait $B; wait $C; cd /
id job >/dev/null 2>&1 || sudo useradd -m job
sudo rm -rf /home/job/repo /tmp/repo.tgz /tmp/patched; rm -rf "$W"
for v in 20 22 24; do sudo -u job env HOME=/home/job PATH=/opt/node/$v/bin:/usr/bin:/bin sh -c 'node -v; npm -v; pnpm -v; yarn -v' | tr '\n' ' '; echo; done
