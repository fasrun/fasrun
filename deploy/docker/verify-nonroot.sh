#!/usr/bin/env bash
# TC-PLATFORM-041 (R-platform-013.S1): verify every built Fasrun image runs as a non-root user.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
IMAGE_PREFIX="${FASRUN_IMAGE_PREFIX:-fasrun}"
SERVICES=()

while [ "$#" -gt 0 ]; do
  case "$1" in
    --prefix)
      IMAGE_PREFIX="$2"
      shift 2
      ;;
    *)
      SERVICES+=("$1")
      shift
      ;;
  esac
done

if [ "${#SERVICES[@]}" -eq 0 ]; then
  SERVICES=(fasrun-core-svc fasrun-connect-svc fasrun-portal-web fasrun-dev-cli)
fi

for svc in "${SERVICES[@]}"; do
  tag="$("${SCRIPT_DIR}/content-tag.sh" "$svc")"
  image="${IMAGE_PREFIX}/${svc}:${tag}"

  configured_user="$(docker image inspect --format '{{.Config.User}}' "$image")"
  if [ -z "$configured_user" ] || [ "$configured_user" = "root" ] || [ "$configured_user" = "0" ] || [[ "$configured_user" == root:* ]] || [[ "$configured_user" == 0:* ]]; then
    echo "FAIL [TC-PLATFORM-041]: ${image} has root/empty Config.User='${configured_user}'" >&2
    exit 1
  fi

  # Distroless nodejs24:nonroot omits /bin/sh and /usr/bin/id; Node's process.getuid() calls getuid(2) directly.
  runtime_uid="$(docker run --rm "$image" -e 'process.stdout.write(String(process.getuid()))')"
  if ! [[ "$runtime_uid" =~ ^[0-9]+$ ]] || [ "$runtime_uid" -eq 0 ]; then
    echo "FAIL [TC-PLATFORM-041]: ${image} runtime uid='${runtime_uid}' (must be non-zero)" >&2
    exit 1
  fi

  echo "PASS [TC-PLATFORM-041]: ${image} Config.User=${configured_user} runtime_uid=${runtime_uid}"

  if [ "$svc" = "fasrun-dev-cli" ]; then
    cli_version="$(docker run --rm "$image" bin/run.js --version)"
    if [ -z "$cli_version" ]; then
      echo "FAIL [TC-PLATFORM-041]: ${image} bin/run.js --version returned empty output" >&2
      exit 1
    fi
    # Confirm bundled plugin migrations are readable by the non-root user (used by `fasrun migrate`).
    docker run --rm "$image" -e '
      const fs = require("node:fs");
      const j = JSON.parse(fs.readFileSync("/app/plugins/identity/identity-backend/migrations/meta/_journal.json", "utf8"));
      if (!Array.isArray(j.entries) || j.entries.length === 0) process.exit(1);
    '
    echo "PASS [TC-PLATFORM-041]: ${image} CLI smoke (${cli_version}) and bundled migrations readable"
  fi
done
