import assert from "node:assert/strict";
import { isAllowedBackupKey, retentionDeletionKeys } from "../../workers/offsite-backup-ingest/index.js";

const run = (name, fn) => {
  fn();
  console.log(`ok - ${name}`);
};

run("backup ingest accepts only canonical encrypted object keys", () => {
  assert.equal(isAllowedBackupKey("daily/2026-08-20/20260820T201500Z.tar.gz.aes256gcm"), true);
  assert.equal(isAllowedBackupKey("weekly/2026-W34/20260823T061700Z.tar.gz.aes256gcm.sha256"), true);
  assert.equal(isAllowedBackupKey("monthly/2026-09/20260901T061700Z.tar.gz.aes256gcm"), true);
  assert.equal(isAllowedBackupKey("daily/../../service-role.txt"), false);
  assert.equal(isAllowedBackupKey("daily/2026-08-20/plaintext.sql"), false);
});

run("retention removes complete archive/checksum pairs after newest generations", () => {
  const objects = [1, 2, 3].flatMap((day) => {
    const key = `daily/2026-08-0${day}/2026080${day}T061700Z.tar.gz.aes256gcm`;
    const uploaded = new Date(`2026-08-0${day}T06:17:00Z`);
    return [{ key, uploaded }, { key: `${key}.sha256`, uploaded }];
  });
  assert.deepEqual(retentionDeletionKeys(objects, 2), [
    "daily/2026-08-01/20260801T061700Z.tar.gz.aes256gcm",
    "daily/2026-08-01/20260801T061700Z.tar.gz.aes256gcm.sha256",
  ]);
});
