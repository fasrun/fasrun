#!/usr/bin/env bash
# End-to-end k3d verification suite (SF-1 T019, D-18, R-platform-014):
# - TC-PLATFORM-042 (R-platform-014.S1): first deploy succeeds, roles match BYPASSRLS/NOBYPASSRLS, all /readyz 200.
# - TC-PLATFORM-043 (R-platform-014.S2): second deploy reports no pending migrations; Pod UIDs and images unchanged.
# - TC-PLATFORM-044 (R-platform-014.S3): failed migration aborts upgrade; all services keep running original version.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"

CLUSTER_NAME="${FASRUN_K3D_CLUSTER:-fasrun-dev}"
KUBE_CONTEXT="k3d-${CLUSTER_NAME}"
NAMESPACE="${FASRUN_K8S_NAMESPACE:-fasrun}"
IMAGE_PREFIX="${FASRUN_IMAGE_PREFIX:-fasrun}"

get_pod_snapshot() {
  kubectl --context "$KUBE_CONTEXT" -n "$NAMESPACE" get pods \
    -l app.kubernetes.io/part-of=fasrun,app.kubernetes.io/name!=fasrun-migrate \
    -o jsonpath='{range .items[*]}{.metadata.labels.app\.kubernetes\.io/name}={.metadata.uid}:{.spec.containers[0].image}{"\n"}{end}' \
    | LC_ALL=C sort
}

get_deploy_images() {
  kubectl --context "$KUBE_CONTEXT" -n "$NAMESPACE" get deployments \
    -l app.kubernetes.io/part-of=fasrun \
    -o jsonpath='{range .items[*]}{.metadata.name}={.spec.template.spec.containers[0].image}{"\n"}{end}' \
    | LC_ALL=C sort
}

# --- TC-PLATFORM-042 (R-platform-014.S1): first one-click deploy ---
echo "=== TC-PLATFORM-042 (R-platform-014.S1): initial deploy ==="
"${SCRIPT_DIR}/up.sh"

# Verify managed PostgreSQL role attributes (fasrun_owner BYPASSRLS, fasrun_app NOBYPASSRLS, non-superuser).
role_check="$(kubectl --context "$KUBE_CONTEXT" -n "$NAMESPACE" exec fasrun-db-1 -c postgres -- \
  psql -U postgres -d fasrun -At -c \
  "SELECT rolname || ':' || rolsuper || ':' || rolcreatedb || ':' || rolcreaterole || ':' || rolbypassrls FROM pg_roles WHERE rolname IN ('fasrun_owner', 'fasrun_app') ORDER BY rolname;")"

echo "$role_check"
echo "$role_check" | grep -Fxq "fasrun_app:false:false:false:false" || { echo "FAIL [TC-PLATFORM-042]: fasrun_app role attributes invalid" >&2; exit 1; }
echo "$role_check" | grep -Fxq "fasrun_owner:false:false:false:true" || { echo "FAIL [TC-PLATFORM-042]: fasrun_owner role attributes invalid" >&2; exit 1; }

pods_before="$(get_pod_snapshot)"
deploys_before="$(get_deploy_images)"
echo "PASS [TC-PLATFORM-042]: initial deploy ready, all /readyz 200, roles verified."

# --- TC-PLATFORM-043 (R-platform-014.S2): idempotent second deploy ---
echo "=== TC-PLATFORM-043 (R-platform-014.S2): second idempotent deploy ==="
"${SCRIPT_DIR}/up.sh"

migrate_logs="$(kubectl --context "$KUBE_CONTEXT" -n "$NAMESPACE" logs job/fasrun-migrate 2>&1 || true)"
echo "$migrate_logs"
if ! echo "$migrate_logs" | grep -q "没有待执行的迁移"; then
  echo "FAIL [TC-PLATFORM-043]: expected second migration job to report '没有待执行的迁移'" >&2
  exit 1
fi

pods_after="$(get_pod_snapshot)"
deploys_after="$(get_deploy_images)"
if [ "$pods_before" != "$pods_after" ]; then
  echo "FAIL [TC-PLATFORM-043]: pods changed after second idempotent deploy" >&2
  echo "Before:" >&2
  echo "$pods_before" >&2
  echo "After:" >&2
  echo "$pods_after" >&2
  exit 1
fi
if [ "$deploys_before" != "$deploys_after" ]; then
  echo "FAIL [TC-PLATFORM-043]: deployment images changed after second idempotent deploy" >&2
  exit 1
fi
echo "PASS [TC-PLATFORM-043]: second deploy idempotent, no pending migrations, Pods unchanged."

# --- TC-PLATFORM-044 (R-platform-014.S3): failed migration blocks service update ---
echo "=== TC-PLATFORM-044 (R-platform-014.S3): failed migration leaves services unchanged ==="
CLI_TAG="$("${REPO_ROOT}/deploy/docker/content-tag.sh" fasrun-dev-cli)"
CONNECT_TAG="$("${REPO_ROOT}/deploy/docker/content-tag.sh" fasrun-connect-svc)"
PORTAL_TAG="$("${REPO_ROOT}/deploy/docker/content-tag.sh" fasrun-portal-web)"

set +e
helm upgrade fasrun "${REPO_ROOT}/deploy/helm/fasrun" \
  --kube-context "$KUBE_CONTEXT" \
  --namespace "$NAMESPACE" \
  --set "images.core.repository=${IMAGE_PREFIX}/fasrun-core-svc" \
  --set "images.core.tag=failed-release-must-not-rollout" \
  --set "images.connect.repository=${IMAGE_PREFIX}/fasrun-connect-svc" \
  --set "images.connect.tag=${CONNECT_TAG}" \
  --set "images.portal.repository=${IMAGE_PREFIX}/fasrun-portal-web" \
  --set "images.portal.tag=${PORTAL_TAG}" \
  --set "images.cli.repository=${IMAGE_PREFIX}/fasrun-dev-cli" \
  --set "images.cli.tag=${CLI_TAG}" \
  --set 'migrate.args[0]=-e' \
  --set 'migrate.args[1]=console.error("simulated failing migration"); process.exit(1);' \
  --wait \
  --timeout 2m
upgrade_rc=$?
set -e

if [ "$upgrade_rc" -eq 0 ]; then
  echo "FAIL [TC-PLATFORM-044]: expected helm upgrade to fail when pre-upgrade migration fails" >&2
  exit 1
fi

pods_after_fail="$(get_pod_snapshot)"
deploys_after_fail="$(get_deploy_images)"
if [ "$deploys_before" != "$deploys_after_fail" ]; then
  echo "FAIL [TC-PLATFORM-044]: deployment specs changed despite failed migration hook" >&2
  echo "Expected:" >&2
  echo "$deploys_before" >&2
  echo "Actual:" >&2
  echo "$deploys_after_fail" >&2
  exit 1
fi
if [ "$pods_before" != "$pods_after_fail" ]; then
  echo "FAIL [TC-PLATFORM-044]: running Pods changed despite failed migration hook" >&2
  exit 1
fi

echo "PASS [TC-PLATFORM-044]: failed migration aborted upgrade; all services remain on original version."
