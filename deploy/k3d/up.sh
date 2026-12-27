#!/usr/bin/env bash
# One-click idempotent deployment to k3d cluster `fasrun-dev` (SF-1 T019, D-18, R-platform-014).
# All ports are bound strictly to 127.0.0.1.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"

CLUSTER_NAME="${FASRUN_K3D_CLUSTER:-fasrun-dev}"
KUBE_CONTEXT="k3d-${CLUSTER_NAME}"
API_PORT="${FASRUN_K3D_API_PORT:-6550}"
CNPG_NAMESPACE="cnpg-system"
CNPG_CHART_VERSION="${FASRUN_CNPG_CHART_VERSION:-0.29.2}"
NAMESPACE="${FASRUN_K8S_NAMESPACE:-fasrun}"
IMAGE_PREFIX="${FASRUN_IMAGE_PREFIX:-fasrun}"

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Missing required command: $1" >&2
    exit 1
  fi
}

require_cmd docker
require_cmd k3d
require_cmd helm
require_cmd kubectl
require_cmd openssl
require_cmd curl

# 1. Create k3d cluster `fasrun-dev` if absent (API bound strictly to 127.0.0.1, no extra ports).
if ! k3d cluster list --no-headers | awk '{print $1}' | grep -Fxq "$CLUSTER_NAME"; then
  echo "Creating k3d cluster ${CLUSTER_NAME} (API 127.0.0.1:${API_PORT}) ..." >&2
  k3d cluster create "$CLUSTER_NAME" \
    --api-port "127.0.0.1:${API_PORT}" \
    --no-lb \
    --wait
else
  echo "Reusing existing k3d cluster ${CLUSTER_NAME}." >&2
  k3d kubeconfig merge "$CLUSTER_NAME" --kubeconfig-switch-context=false >/dev/null
fi

# 2. Build deterministic content-hashed images and import them into k3d.
echo "Building Fasrun container images ..." >&2
CORE_TAG="$("${REPO_ROOT}/deploy/docker/content-tag.sh" fasrun-core-svc)"
CONNECT_TAG="$("${REPO_ROOT}/deploy/docker/content-tag.sh" fasrun-connect-svc)"
PORTAL_TAG="$("${REPO_ROOT}/deploy/docker/content-tag.sh" fasrun-portal-web)"
CLI_TAG="$("${REPO_ROOT}/deploy/docker/content-tag.sh" fasrun-dev-cli)"

CORE_IMAGE="${IMAGE_PREFIX}/fasrun-core-svc:${CORE_TAG}"
CONNECT_IMAGE="${IMAGE_PREFIX}/fasrun-connect-svc:${CONNECT_TAG}"
PORTAL_IMAGE="${IMAGE_PREFIX}/fasrun-portal-web:${PORTAL_TAG}"
CLI_IMAGE="${IMAGE_PREFIX}/fasrun-dev-cli:${CLI_TAG}"

FASRUN_IMAGE_PREFIX="$IMAGE_PREFIX" "${REPO_ROOT}/deploy/docker/build.sh" fasrun-core-svc fasrun-connect-svc fasrun-portal-web fasrun-dev-cli >/dev/null

echo "Importing images into k3d cluster ${CLUSTER_NAME} ..." >&2
k3d image import -c "$CLUSTER_NAME" "$CORE_IMAGE" "$CONNECT_IMAGE" "$PORTAL_IMAGE" "$CLI_IMAGE"

# 3. Ensure namespaces and deploy-time database secrets (generated locally, never committed).
kubectl --context "$KUBE_CONTEXT" create namespace "$CNPG_NAMESPACE" --dry-run=client -o yaml | \
  kubectl --context "$KUBE_CONTEXT" apply -f -
kubectl --context "$KUBE_CONTEXT" create namespace "$NAMESPACE" --dry-run=client -o yaml | \
  kubectl --context "$KUBE_CONTEXT" apply -f -

if ! kubectl --context "$KUBE_CONTEXT" -n "$NAMESPACE" get secret fasrun-db-urls >/dev/null 2>&1; then
  OWNER_PASSWORD="$(openssl rand -hex 20)"
  APP_PASSWORD="$(openssl rand -hex 20)"
  MIGRATE_URL="postgres://fasrun_owner:${OWNER_PASSWORD}@fasrun-db-rw.${NAMESPACE}.svc.cluster.local:5432/fasrun"
  APP_URL="postgres://fasrun_app:${APP_PASSWORD}@fasrun-db-rw.${NAMESPACE}.svc.cluster.local:5432/fasrun"

  kubectl --context "$KUBE_CONTEXT" -n "$NAMESPACE" create secret generic fasrun-db-owner \
    --type=kubernetes.io/basic-auth \
    --from-literal=username=fasrun_owner \
    --from-literal=password="$OWNER_PASSWORD" \
    --dry-run=client -o yaml | kubectl --context "$KUBE_CONTEXT" apply -f -

  kubectl --context "$KUBE_CONTEXT" -n "$NAMESPACE" create secret generic fasrun-db-app \
    --type=kubernetes.io/basic-auth \
    --from-literal=username=fasrun_app \
    --from-literal=password="$APP_PASSWORD" \
    --dry-run=client -o yaml | kubectl --context "$KUBE_CONTEXT" apply -f -

  kubectl --context "$KUBE_CONTEXT" -n "$NAMESPACE" create secret generic fasrun-db-urls \
    --from-literal=migrate-url="$MIGRATE_URL" \
    --from-literal=app-url="$APP_URL" \
    --dry-run=client -o yaml | kubectl --context "$KUBE_CONTEXT" apply -f -
fi

# 4. Release 1: CloudNativePG operator (fixed version in cnpg-system).
helm repo add cnpg https://cloudnative-pg.github.io/charts --force-update >/dev/null
helm repo update cnpg >/dev/null
helm upgrade --install cnpg cnpg/cloudnative-pg \
  --kube-context "$KUBE_CONTEXT" \
  --namespace "$CNPG_NAMESPACE" \
  --version "$CNPG_CHART_VERSION" \
  --wait \
  --timeout 5m

# 5. Release 2: Single-instance Fasrun database Cluster + managed roles (fasrun_owner, fasrun_app).
helm upgrade --install fasrun-database "${REPO_ROOT}/deploy/helm/fasrun-database" \
  --kube-context "$KUBE_CONTEXT" \
  --namespace "$NAMESPACE" \
  --wait \
  --timeout 5m

echo "Waiting for CloudNativePG cluster fasrun-db to become Ready ..." >&2
kubectl --context "$KUBE_CONTEXT" -n "$NAMESPACE" wait \
  --for=condition=Ready cluster/fasrun-db \
  --timeout=300s

# 6. Release 3: Fasrun services + pre-install/pre-upgrade migration hook.
helm upgrade --install fasrun "${REPO_ROOT}/deploy/helm/fasrun" \
  --kube-context "$KUBE_CONTEXT" \
  --namespace "$NAMESPACE" \
  --set "images.core.repository=${IMAGE_PREFIX}/fasrun-core-svc" \
  --set "images.core.tag=${CORE_TAG}" \
  --set "images.connect.repository=${IMAGE_PREFIX}/fasrun-connect-svc" \
  --set "images.connect.tag=${CONNECT_TAG}" \
  --set "images.portal.repository=${IMAGE_PREFIX}/fasrun-portal-web" \
  --set "images.portal.tag=${PORTAL_TAG}" \
  --set "images.cli.repository=${IMAGE_PREFIX}/fasrun-dev-cli" \
  --set "images.cli.tag=${CLI_TAG}" \
  --wait \
  --timeout 5m

# 7. Verify /readyz on all three services via 127.0.0.1-bound port-forward.
PF_PIDS=()
cleanup() {
  for pid in "${PF_PIDS[@]:-}"; do
    kill "$pid" >/dev/null 2>&1 || true
  done
}
trap cleanup EXIT

check_readyz() {
  local svc="$1"
  local local_port="$2"
  local remote_port="$3"

  kubectl --context "$KUBE_CONTEXT" -n "$NAMESPACE" port-forward \
    --address 127.0.0.1 "svc/${svc}" "${local_port}:${remote_port}" >/dev/null 2>&1 &
  local pid=$!
  PF_PIDS+=("$pid")

  local status=""
  for _ in $(seq 1 30); do
    status="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${local_port}/readyz" || true)"
    if [ "$status" = "200" ]; then
      echo "READY: ${svc} /readyz -> HTTP 200 (127.0.0.1:${local_port})"
      return 0
    fi
    sleep 1
  done
  echo "FAIL: ${svc} /readyz returned HTTP ${status:-unreachable}" >&2
  return 1
}

check_readyz fasrun-core-svc 17010 7010
check_readyz fasrun-connect-svc 17011 7011
check_readyz fasrun-portal-web 17013 7013

echo "Fasrun deployed and verified on k3d cluster ${CLUSTER_NAME}."
