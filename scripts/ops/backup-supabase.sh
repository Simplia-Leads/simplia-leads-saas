#!/usr/bin/env bash
set -euo pipefail

# Required environment:
#   SUPABASE_DB_URL               direct Postgres connection string
#   SUPABASE_STORAGE_S3_REMOTE    rclone remote/path for Supabase Storage
#   BACKUP_RCLONE_REMOTE          encrypted offsite destination
#   BACKUP_AGE_RECIPIENT          age public recipient (never a private key)
# Optional:
#   BACKUP_WORK_DIR               local staging directory

for name in SUPABASE_DB_URL SUPABASE_STORAGE_S3_REMOTE BACKUP_RCLONE_REMOTE BACKUP_AGE_RECIPIENT; do
  if [[ -z "${!name:-}" ]]; then
    echo "Missing required environment variable: ${name}" >&2
    exit 2
  fi
done

stamp="$(date -u +%Y-%m-%dT%H%M%SZ)"
day="$(date -u +%Y-%m-%d)"
week="$(date -u +%G-W%V)"
month="$(date -u +%Y-%m)"
work_root="${BACKUP_WORK_DIR:-${RUNNER_TEMP:-/tmp}/simplialeads-backup}"
run_dir="${work_root}/${stamp}"
mkdir -p "${run_dir}/storage"

cleanup() { rm -rf -- "${run_dir}"; }
trap cleanup EXIT

pg_dump --dbname="${SUPABASE_DB_URL}" --format=custom --no-owner --no-privileges \
  --schema=public --schema=cw --schema=bre \
  --file="${run_dir}/database.dump"

# The deletion ledger is exported independently so a restore drill can reapply
# source deletions after the main database snapshot has been restored.
psql "${SUPABASE_DB_URL}" --csv --command="select organization_id, chatwoot_account_id, chatwoot_conversation_id, source_deleted_at, detected_at, deletion_reason, detection_run_id from cw.conversation_source_tombstones order by organization_id, chatwoot_conversation_id" \
  > "${run_dir}/deletion-ledger.csv"

rclone sync "${SUPABASE_STORAGE_S3_REMOTE}" "${run_dir}/storage" \
  --checksum --fast-list --metadata --transfers=8 --checkers=16

(
  cd "${run_dir}"
  find . -type f ! -name manifest.sha256 -print0 | sort -z | xargs -0 sha256sum > manifest.sha256
)

archive="${work_root}/simplialeads-${stamp}.tar.gz"
encrypted="${archive}.age"
tar -C "${run_dir}" -czf "${archive}" .
age --recipient "${BACKUP_AGE_RECIPIENT}" --output "${encrypted}" "${archive}"
rm -f -- "${archive}"

rclone copyto "${encrypted}" "${BACKUP_RCLONE_REMOTE}/daily/${day}/${stamp}.tar.gz.age"
if [[ "$(date -u +%u)" == "7" ]]; then
  rclone copyto "${encrypted}" "${BACKUP_RCLONE_REMOTE}/weekly/${week}/${stamp}.tar.gz.age"
fi
if [[ "$(date -u +%d)" == "01" ]]; then
  rclone copyto "${encrypted}" "${BACKUP_RCLONE_REMOTE}/monthly/${month}/${stamp}.tar.gz.age"
fi

rm -f -- "${encrypted}"

# 30 daily, 12 weekly and 12 monthly generations. Bucket object-lock/lifecycle
# should additionally protect these prefixes from premature deletion.
rclone delete "${BACKUP_RCLONE_REMOTE}/daily" --min-age 30d
rclone delete "${BACKUP_RCLONE_REMOTE}/weekly" --min-age 84d
rclone delete "${BACKUP_RCLONE_REMOTE}/monthly" --min-age 366d
rclone rmdirs "${BACKUP_RCLONE_REMOTE}" --leave-root

echo "Encrypted database + Storage backup completed: ${stamp}"
