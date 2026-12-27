#!/usr/bin/env bash
# Build Fasrun multi-stage container images with deterministic content-hash tags (SF-1 T018, D-17).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
IMAGE_PREFIX="${FASRUN_IMAGE_PREFIX:-fasrun}"
SERVICES=()

while [ "$#" -gt 0 ]; do
  case "$1" in
    --prefix)
      IMAGE_PREFIX="$2"
      shift 2
      ;;
    -h|--help)
      echo "Usage: $0 [--prefix <registry/repo-prefix>] [service ...]"
      echo "Default services: fasrun-core-svc fasrun-connect-svc fasrun-portal-web fasrun-dev-cli fasrun-keycloak"
      exit 0
      ;;
    *)
      SERVICES+=("$1")
      shift
      ;;
  esac
done

if [ "${#SERVICES[@]}" -eq 0 ]; then
  SERVICES=(fasrun-core-svc fasrun-connect-svc fasrun-portal-web fasrun-dev-cli fasrun-keycloak)
fi

cd "$REPO_ROOT"
for svc in "${SERVICES[@]}"; do
  if [ "$svc" = fasrun-keycloak ]; then
    image="${IMAGE_PREFIX}/fasrun-keycloak:26.8.2"
    docker build -f deploy/keycloak/Dockerfile -t "$image" deploy/keycloak >&2
    printf '%s=%s\n' "$svc" "$image"
    continue
  fi
  tag="$("${SCRIPT_DIR}/content-tag.sh" "$svc")"
  image="${IMAGE_PREFIX}/${svc}:${tag}"
  echo "Building ${image} ..." >&2
  docker build \
    -f "deploy/docker/${svc}.Dockerfile" \
    -t "$image" \
    "$REPO_ROOT" >&2
  printf '%s=%s\n' "$svc" "$image"
done
