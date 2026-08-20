#!/usr/bin/env bash
set -euo pipefail

# Restores only into an explicitly isolated target. Never pass production.
for name in RESTORE_ARCHIVE RESTORE_DB_URL RESTORE_STORAGE_S3_REMOTE; do
  if [[ -z "${!name:-}" ]]; then
    echo "Missing required environment variable: ${name}" >&2
    exit 2
  fi
done
if [[ "${RESTORE_CONFIRM_ISOLATED_PROJECT:-}" != "YES_ISOLATED" ]]; then
  echo "Set RESTORE_CONFIRM_ISOLATED_PROJECT=YES_ISOLATED after verifying the target project." >&2
  exit 3
fi

work_root="${RESTORE_WORK_DIR:-${RUNNER_TEMP:-/tmp}/simplialeads-restore}"
run_dir="${work_root}/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "${run_dir}"
trap 'rm -rf -- "${run_dir}"' EXIT

if [[ -n "${RESTORE_AES256_KEY_FILE:-}" ]]; then
  node scripts/ops/decrypt-backup-aes256gcm.mjs "${RESTORE_ARCHIVE}" "${run_dir}/backup.tar.gz" "${RESTORE_AES256_KEY_FILE}"
elif [[ -n "${RESTORE_AGE_IDENTITY:-}" ]]; then
  age --decrypt --identity "${RESTORE_AGE_IDENTITY}" --output "${run_dir}/backup.tar.gz" "${RESTORE_ARCHIVE}"
else
  echo "Set RESTORE_AES256_KEY_FILE or RESTORE_AGE_IDENTITY." >&2
  exit 4
fi
tar -C "${run_dir}" -xzf "${run_dir}/backup.tar.gz"
(
  cd "${run_dir}"
  sha256sum --check manifest.sha256
)

if [[ -f "${run_dir}/database.dump" ]]; then
  pg_restore --dbname="${RESTORE_DB_URL}" --clean --if-exists --no-owner --no-privileges \
    "${run_dir}/database.dump"
elif [[ -f "${run_dir}/schema.sql" && -f "${run_dir}/data.sql" ]]; then
  psql "${RESTORE_DB_URL}" --set=ON_ERROR_STOP=1 --file="${run_dir}/schema.sql"
  psql "${RESTORE_DB_URL}" --set=ON_ERROR_STOP=1 --file="${run_dir}/data.sql"
else
  echo "Backup has neither database.dump nor schema.sql + data.sql." >&2
  exit 5
fi

# Idempotent tombstones are reapplied last, after the main snapshot.
psql "${RESTORE_DB_URL}" --set=ON_ERROR_STOP=1 --set=ledger="${run_dir}/deletion-ledger.csv" <<'SQL'
create temporary table restore_tombstones (like cw.conversation_source_tombstones including defaults);
\copy restore_tombstones (organization_id, chatwoot_account_id, chatwoot_conversation_id, source_deleted_at, detected_at, deletion_reason, detection_run_id) from :'ledger' with (format csv, header true)
insert into cw.conversation_source_tombstones
select * from restore_tombstones
on conflict (organization_id, chatwoot_conversation_id) do update
set source_deleted_at = greatest(cw.conversation_source_tombstones.source_deleted_at, excluded.source_deleted_at),
    detected_at = greatest(cw.conversation_source_tombstones.detected_at, excluded.detected_at),
    deletion_reason = excluded.deletion_reason,
    detection_run_id = excluded.detection_run_id;
SQL
rclone sync "${run_dir}/storage" "${RESTORE_STORAGE_S3_REMOTE}" \
  --checksum --fast-list --metadata --transfers=8 --checkers=16

echo "Restore drill completed. Run parity/RLS/E2E checks before destroying the isolated project."
