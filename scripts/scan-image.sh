#!/usr/bin/env bash
set -euo pipefail

image="${1:?Pass a local Docker image reference}"
scanner='aquasec/trivy:0.76.2@sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb'
workspace="$(mktemp -d)"
trap 'rm -f "$workspace/image.tar"; rm -rf "$workspace/cache"; rmdir "$workspace"' EXIT
mkdir "$workspace/cache"

mount_path="$workspace"
run_as=(--user "$(id -u):$(id -g)")
if command -v cygpath >/dev/null; then
  mount_path="$(cygpath -m "$workspace")"
  export MSYS_NO_PATHCONV=1
  run_as=()
fi

docker run --rm "${run_as[@]}" --mount "type=bind,src=$mount_path/cache,dst=/cache" \
  "$scanner" image --cache-dir /cache --download-db-only --no-progress
docker save -o "$mount_path/image.tar" "$image"
docker run --rm --network none "${run_as[@]}" \
  --mount "type=bind,src=$mount_path,dst=/work" \
  "$scanner" image --input /work/image.tar --cache-dir /work/cache --offline-scan \
  --skip-db-update --scanners vuln --pkg-types os,library --severity HIGH,CRITICAL --exit-code 1
