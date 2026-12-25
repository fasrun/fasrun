#!/usr/bin/env bash
# Compute a deterministic content-hash tag for a Fasrun container image (SF-1 T018, D-17).
# Same build inputs always produce the same 12-character lowercase hex SHA-256 tag.
set -euo pipefail

if [ "$#" -ne 1 ]; then
  echo "Usage: $0 <fasrun-core-svc|fasrun-connect-svc|fasrun-portal-web|fasrun-dev-cli>" >&2
  exit 2
fi

SERVICE="$1"
case "$SERVICE" in
  fasrun-core-svc|fasrun-connect-svc|fasrun-portal-web|fasrun-dev-cli) ;;
  *)
    echo "Unknown service: $SERVICE" >&2
    exit 2
    ;;
esac

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

if command -v sha256sum >/dev/null 2>&1; then
  SHA_CMD=(sha256sum)
else
  SHA_CMD=(shasum -a 256)
fi

collect_inputs() {
  cd "$REPO_ROOT"
  # Root workspace and build configuration.
  for f in package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.json .npmrc \
    "deploy/docker/${SERVICE}.Dockerfile" \
    "deploy/docker/${SERVICE}.Dockerfile.dockerignore"; do
    if [ -f "$f" ]; then
      printf '%s\n' "$f"
    fi
  done

  # Workspace package manifests (required by pnpm install --frozen-lockfile).
  find apps packages plugins tools -maxdepth 3 -name package.json -type f 2>/dev/null

  # Shared tooling, platform packages, and the target app.
  local dirs=(tools packages "apps/${SERVICE}")
  case "$SERVICE" in
    fasrun-core-svc)
      [ -f JOIN.md ] && printf '%s\n' JOIN.md
      dirs+=(plugins)
      ;;
    fasrun-dev-cli)
      dirs+=(plugins deploy/keycloak deploy/keycloak-theme)
      ;;
    fasrun-connect-svc)
      dirs+=(plugins/connect)
      ;;
    fasrun-portal-web)
      ;;
  esac

  find "${dirs[@]}" \
    \( -name node_modules -o -name dist -o -name .turbo \) -prune -o \
    -type f ! -name '*.log' ! -name '.DS_Store' -print
}

# Deduplicate, sort in C locale, hash each file's bytes + relative path, then hash the manifest.
(
  cd "$REPO_ROOT"
  collect_inputs | LC_ALL=C sort -u | tr '\n' '\0' | xargs -0 "${SHA_CMD[@]}" | awk '{print $1 "  " $2}'
) | "${SHA_CMD[@]}" | awk '{print substr($1, 1, 12)}'
