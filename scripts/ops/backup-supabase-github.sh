#!/usr/bin/env bash
set -euo pipefail

for name in SUPABASE_ACCESS_TOKEN SUPABASE_PROJECT_REF SUPABASE_URL SUPABASE_SERVICE_ROLE BACKUP_AES256_KEY_B64 BACKUP_INGEST_URL BACKUP_INGEST_TOKEN; do
  if [[ -z "${!name:-}" ]]; then
    echo "Missing required environment variable: ${name}" >&2
    exit 2
  fi
done

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
day="$(date -u +%Y-%m-%d)"
week="$(date -u +%G-W%V)"
month="$(date -u +%Y-%m)"
work_root="${RUNNER_TEMP:-/tmp}/simplialeads-backup"
run_dir="${work_root}/${stamp}"
mkdir -p "${run_dir}/storage"

cleanup() { rm -rf -- "${run_dir}" "${work_root}/backup.key" "${work_root}/${stamp}.tar.gz" "${work_root}/${stamp}.tar.gz.aes256gcm" "${work_root}/${stamp}.tar.gz.aes256gcm.sha256"; }
trap cleanup EXIT

supabase link --project-ref "${SUPABASE_PROJECT_REF}"
supabase db dump --linked --schema public,cw,bre --file "${run_dir}/schema.sql"
supabase db dump --linked --data-only --use-copy --schema public,cw,bre --file "${run_dir}/data.sql"
node scripts/ops/export-supabase-backup-data.mjs "${run_dir}"

(
  cd "${run_dir}"
  find . -type f ! -name manifest.sha256 -print0 | sort -z | xargs -0 sha256sum > manifest.sha256
)

archive="${work_root}/${stamp}.tar.gz"
encrypted="${archive}.aes256gcm"
key_file="${work_root}/backup.key"
tar -C "${run_dir}" -czf "${archive}" .
printf '%s\n' "${BACKUP_AES256_KEY_B64}" > "${key_file}"
chmod 600 "${key_file}"
node scripts/ops/encrypt-backup-aes256gcm.mjs "${archive}" "${encrypted}" "${key_file}"
sha256sum "${encrypted}" | awk '{print $1}' > "${encrypted}.sha256"

upload() {
  local tier="$1"
  local period="$2"
  local source="$3"
  local filename
  filename="$(basename "${source}")"
  curl --fail-with-body --silent --show-error --retry 3 --retry-all-errors \
    --request PUT \
    --header "Authorization: Bearer ${BACKUP_INGEST_TOKEN}" \
    --header "Content-Type: application/octet-stream" \
    --data-binary "@${source}" \
    "${BACKUP_INGEST_URL%/}/v1/backups/${tier}/${period}/${filename}"
}

upload daily "${day}" "${encrypted}"
upload daily "${day}" "${encrypted}.sha256"
if [[ "$(date -u +%u)" == "7" ]]; then
  upload weekly "${week}" "${encrypted}"
  upload weekly "${week}" "${encrypted}.sha256"
fi
if [[ "$(date -u +%d)" == "01" ]]; then
  upload monthly "${month}" "${encrypted}"
  upload monthly "${month}" "${encrypted}.sha256"
fi

curl --fail-with-body --silent --show-error --retry 3 --retry-all-errors \
  --request POST \
  --header "Authorization: Bearer ${BACKUP_INGEST_TOKEN}" \
  "${BACKUP_INGEST_URL%/}/v1/retention"

echo "Encrypted database + Storage backup completed: ${stamp}"
