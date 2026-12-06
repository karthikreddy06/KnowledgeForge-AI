#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
if docker info >/dev/null 2>&1; then
  exec docker compose --profile app stop
fi
exec sg docker -c 'docker compose --profile app stop'
