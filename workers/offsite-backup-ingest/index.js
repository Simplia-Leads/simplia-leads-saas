const MAX_UPLOAD_BYTES = 95 * 1024 * 1024;
const RETENTION = Object.freeze({ daily: 30, weekly: 12, monthly: 12 });
const KEY_PATTERN = /^(daily|weekly|monthly)\/([0-9]{4}(?:-[0-9]{2}(?:-[0-9]{2})?|-[Ww][0-9]{2}))\/([0-9]{8}T[0-9]{6}Z\.tar\.gz\.aes256gcm(?:\.sha256)?)$/;

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  },
});

export const isAllowedBackupKey = (key) => KEY_PATTERN.test(key);

const isAuthorized = (request, expectedToken) => {
  const authorization = request.headers.get("Authorization") ?? "";
  const provided = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const encoder = new TextEncoder();
  const providedBytes = encoder.encode(provided);
  const expectedBytes = encoder.encode(expectedToken ?? "");
  return providedBytes.byteLength === expectedBytes.byteLength
    && expectedBytes.byteLength >= 32
    && crypto.subtle.timingSafeEqual(providedBytes, expectedBytes);
};

const listAll = async (bucket, prefix) => {
  const objects = [];
  let cursor;
  do {
    const page = await bucket.list({ prefix, cursor, limit: 1000 });
    objects.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return objects;
};

export const retentionDeletionKeys = (objects, keep) => {
  const archives = objects
    .filter((object) => object.key.endsWith(".aes256gcm"))
    .sort((left, right) => right.uploaded.getTime() - left.uploaded.getTime());
  return archives.slice(keep).flatMap((object) => [object.key, `${object.key}.sha256`]);
};

const applyRetention = async (bucket) => {
  const deleted = {};
  for (const [tier, keep] of Object.entries(RETENTION)) {
    const keys = retentionDeletionKeys(await listAll(bucket, `${tier}/`), keep);
    for (let index = 0; index < keys.length; index += 1000) {
      await bucket.delete(keys.slice(index, index + 1000));
    }
    deleted[tier] = keys.length;
  }
  return deleted;
};

const putBackup = async (request, env, key) => {
  const contentLength = Number(request.headers.get("Content-Length"));
  if (!Number.isSafeInteger(contentLength) || contentLength <= 0 || contentLength > MAX_UPLOAD_BYTES) {
    return json({ error: "invalid_content_length", maxBytes: MAX_UPLOAD_BYTES }, 413);
  }
  if (!request.body) return json({ error: "missing_body" }, 400);

  const object = await env.BACKUP_BUCKET.put(key, request.body, {
    httpMetadata: { contentType: "application/octet-stream" },
    customMetadata: { uploadedAt: new Date().toISOString() },
  });
  console.log(JSON.stringify({ event: "backup_uploaded", key, size: object.size, etag: object.httpEtag }));
  return json({ stored: true, key, size: object.size, etag: object.httpEtag }, 201);
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") {
      return json({ service: "simplia-leads-backup-ingest", status: "ok" });
    }
    if (!isAuthorized(request, env.INGEST_TOKEN)) return json({ error: "unauthorized" }, 401);

    try {
      if (request.method === "PUT" && url.pathname.startsWith("/v1/backups/")) {
        const key = decodeURIComponent(url.pathname.slice("/v1/backups/".length));
        if (!isAllowedBackupKey(key)) return json({ error: "invalid_backup_key" }, 400);
        return await putBackup(request, env, key);
      }
      if (request.method === "POST" && url.pathname === "/v1/retention") {
        const deleted = await applyRetention(env.BACKUP_BUCKET);
        console.log(JSON.stringify({ event: "backup_retention_applied", deleted }));
        return json({ retained: RETENTION, deleted });
      }
      return json({ error: "not_found" }, 404);
    } catch (error) {
      console.error(JSON.stringify({ event: "backup_ingest_error", message: error instanceof Error ? error.message : String(error) }));
      return json({ error: "internal_error" }, 500);
    }
  },
};
