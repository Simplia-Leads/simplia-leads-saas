#!/usr/bin/env node
/**
 * Uploads the optimized integration-guide media (scripts/guides/out/guias/<v>/)
 * to Cloudflare R2, under the same bucket and public host the Help Center
 * videos already use (videos.simpliaconsulting.com). Keys are versioned
 * (`guias/v1/...`), so every object can be cached forever (`immutable`):
 * changing a guide means producing `v2`, never overwriting `v1`.
 *
 * Only files listed in the manifest (scripts/guides/out/media-manifest.json,
 * the JSON twin of src/shared/integration-guides/mediaManifest.ts) are
 * uploaded — never the whole out/ folder — so a stray or superseded file
 * cannot become public by accident.
 *
 * Dry run by default; `--apply` uploads. Idempotent: objects that already
 * exist with the same size are skipped (HEAD before PUT).
 *
 * Credentials come from the environment (same names as
 * scripts/video/publish-video.mjs), typically from a gitignored file:
 *   node --env-file=.env.guides scripts/guides/upload-guide-media.mjs --apply
 *   CLOUDFLARE_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY,
 *   R2_BUCKET (default simplialeads-help-videos)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { S3Client, HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const manifest = JSON.parse(fs.readFileSync(path.join(repo, "scripts/guides/out/media-manifest.json"), "utf8"));
const outDir = path.join(repo, "scripts/guides/out", manifest.prefix);
const apply = process.argv.includes("--apply");

const { CLOUDFLARE_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET = "simplialeads-help-videos" } = process.env;

const CONTENT_TYPES = { ".webm": "video/webm", ".mp4": "video/mp4", ".webp": "image/webp" };

const files = Object.values(manifest.items).flatMap((item) => [item.webm, item.mp4, item.poster, item.webp].filter(Boolean));

const main = async () => {
  const missing = files.filter((f) => !fs.existsSync(path.join(outDir, f)));
  if (missing.length) throw new Error(`Missing outputs (run optimize-guide-media.mjs first): ${missing.slice(0, 5).join(", ")}…`);
  const totalBytes = files.reduce((sum, f) => sum + fs.statSync(path.join(outDir, f)).size, 0);
  console.log(`${files.length} objects, ${(totalBytes / 1048576).toFixed(1)} MB -> r2://${R2_BUCKET}/${manifest.prefix}/`);
  if (!apply) {
    console.log("Dry run. Re-run with --apply to upload.");
    return;
  }
  if (!CLOUDFLARE_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
    throw new Error("Missing CLOUDFLARE_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY.");
  }
  const s3 = new S3Client({
    region: "auto",
    endpoint: `https://${CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
  });

  let uploaded = 0;
  let skipped = 0;
  const queue = [...files];
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const file = queue.shift();
      const local = path.join(outDir, file);
      const size = fs.statSync(local).size;
      const Key = `${manifest.prefix}/${file}`;
      const existing = await s3.send(new HeadObjectCommand({ Bucket: R2_BUCKET, Key })).catch(() => null);
      if (existing && existing.ContentLength === size) {
        skipped += 1;
        continue;
      }
      const ContentType = CONTENT_TYPES[path.extname(file)];
      if (!ContentType) throw new Error(`No content type for ${file}`);
      await s3.send(new PutObjectCommand({
        Bucket: R2_BUCKET,
        Key,
        Body: fs.readFileSync(local),
        ContentType,
        CacheControl: "public, max-age=31536000, immutable",
      }));
      uploaded += 1;
      process.stdout.write(".");
    }
  }));
  console.log(`\nUploaded ${uploaded}, skipped ${skipped} (already present).`);
};

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
