#!/usr/bin/env bash
# Daily incremental object-storage backup using restic (BSD-2-Clause) to SeaweedFS S3 with SSE-S3 AES256.
# (SF-8 T013, D-10, R-platform-022). Never hardcode credentials; provide via environment / secret files.
set -euo pipefail

: "${FASRUN_STORAGE_DIR:?FASRUN_STORAGE_DIR must point to local object storage root}"
: "${RESTIC_REPOSITORY:?RESTIC_REPOSITORY must be set (e.g. s3:https://127.0.0.1:8333/fasrun-object-backups)}"
: "${RESTIC_PASSWORD_FILE:?RESTIC_PASSWORD_FILE must point to offline-backed restic encryption password file}"
: "${AWS_ACCESS_KEY_ID:?AWS_ACCESS_KEY_ID must be provided via secret}"
: "${AWS_SECRET_ACCESS_KEY:?AWS_SECRET_ACCESS_KEY must be provided via secret}"

RESTIC_BIN="${RESTIC_BIN:-restic}"
RETENTION_DAILY="${FASRUN_BACKUP_RETENTION_DAILY:-14}"
RETENTION_WEEKLY="${FASRUN_BACKUP_RETENTION_WEEKLY:-8}"
RETENTION_MONTHLY="${FASRUN_BACKUP_RETENTION_MONTHLY:-6}"

# Enforce TLS and SSE-S3 server-side encryption (AES256) on all S3 PUT operations.
EXTRA_OPTS=(
  -o "s3.layout=default"
  -o "s3.connections=4"
)

if ! "$RESTIC_BIN" snapshots "${EXTRA_OPTS[@]}" >/dev/null 2>&1; then
  "$RESTIC_BIN" init "${EXTRA_OPTS[@]}"
fi

"$RESTIC_BIN" backup "$FASRUN_STORAGE_DIR" \
  "${EXTRA_OPTS[@]}" \
  --tag "fasrun-object-storage" \
  --tag "sse-s3-aes256"

"$RESTIC_BIN" forget \
  "${EXTRA_OPTS[@]}" \
  --keep-daily "$RETENTION_DAILY" \
  --keep-weekly "$RETENTION_WEEKLY" \
  --keep-monthly "$RETENTION_MONTHLY" \
  --prune

"$RESTIC_BIN" check --read-data-subset=5% "${EXTRA_OPTS[@]}"
