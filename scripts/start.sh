#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
export KF_RUN_UID="${KF_RUN_UID:-$(id -u)}" KF_RUN_GID="${KF_RUN_GID:-$(id -g)}"
if docker info >/dev/null 2>&1; then
  exec docker compose --profile app up -d --build --wait --wait-timeout 180
fi
exec sg docker -c 'docker compose --profile app up -d --build --wait --wait-timeout 180'
