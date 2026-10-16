#!/usr/bin/env node
/**
 * Publishes the recorded onboarding clips (record-onboarding-clips.mjs) and
 * fills src/features/onboarding-bre/model/onboardingMediaManifest.ts, which
 * StepFrame reads to show the clip in each step's "Ver un ejemplo".
 *
 * - Sources: the `manifest` of scripts/onboarding-demo/out/state-<business>.json
 *   (clinic first, then the accounting firm: a key filmed by both — Gaps —
 *   takes the firm's take, which is the one with the corrected framing).
 * - Every file gets a content hash in its name (`<base>.<hash>.webm`): the
 *   `guias/v1/` prefix is served `immutable`, so a re-recorded clip must get
 *   a new URL or browsers that already saw it would keep the old one forever.
 * - Dry run by default (writes the manifest + out/publish/); `--apply`
 *   uploads to R2 (same credentials as scripts/guides/upload-guide-media.mjs):
 *     node --env-file=.env.guides scripts/onboarding-demo/publish-onboarding-clips.mjs --apply
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { S3Client, HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const OUT = path.join(here, "out");
const ENCODED = path.join(OUT, "onboarding-clips");
const PUBLISH = path.join(OUT, "publish");
const PREFIX = "guias/v1/onboarding";
const MANIFEST_TS = path.join(repo, "src/features/onboarding-bre/model/onboardingMediaManifest.ts");
const BUSINESSES = ["clinica-buena-vida", "estudio-contable-horizonte"];
const CONTENT_TYPES = { ".webm": "video/webm", ".mp4": "video/mp4", ".webp": "image/webp" };
const apply = process.argv.includes("--apply");

const hashOf = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex").slice(0, 10);

const collect = () => {
    const merged = {};
    for (const slug of BUSINESSES) {
        const statePath = path.join(OUT, `state-${slug}.json`);
        if (!fs.existsSync(statePath)) continue;
        const { manifest = {} } = JSON.parse(fs.readFileSync(statePath, "utf8"));
        Object.assign(merged, manifest);
    }
    return merged;
};

const main = async () => {
    const recorded = collect();
    fs.mkdirSync(PUBLISH, { recursive: true });
    const items = {};
    const uploads = [];
    for (const key of Object.keys(recorded).sort()) {
        const item = recorded[key];
        const files = {};
        for (const field of ["webm", "mp4", "poster"]) {
            const source = path.join(ENCODED, item[field]);
            if (!fs.existsSync(source)) throw new Error(`Missing ${source} for ${key}`);
            const ext = field === "poster" ? ".poster.webp" : path.extname(item[field]);
            const base = item[field].replace(/(\.poster)?\.(webm|mp4|webp)$/, "");
            const name = `${base}.${hashOf(source)}${ext}`;
            fs.copyFileSync(source, path.join(PUBLISH, name));
            files[field] = name;
            uploads.push(name);
        }
        items[key] = {
            kind: "clip",
            ...files,
            width: item.width,
            height: item.height,
            duration: item.duration,
            bytes: { webm: item.bytes.webm, mp4: item.bytes.mp4, poster: item.bytes.poster },
        };
    }

    // Rewrite only the `items` literal; the comments and helpers stay as they are.
    const source = fs.readFileSync(MANIFEST_TS, "utf8");
    const itemsLiteral = JSON.stringify(items, null, 4).replace(/\n/g, "\n    ");
    const next = source.replace(/items: \{[\s\S]*?\n    \},\n\};|items: \{\},\n\};/, `items: ${itemsLiteral},\n};`);
    if (next === source && Object.keys(items).length) throw new Error("Could not find the items literal in onboardingMediaManifest.ts");
    fs.writeFileSync(MANIFEST_TS, next);
    const totalBytes = uploads.reduce((sum, name) => sum + fs.statSync(path.join(PUBLISH, name)).size, 0);
    console.log(`${Object.keys(items).length} clips, ${uploads.length} files, ${(totalBytes / 1048576).toFixed(1)} MB -> ${PREFIX}/`);
    console.log(`manifest: ${path.relative(repo, MANIFEST_TS)}`);
    if (!apply) {
        console.log("Dry run. Re-run with --apply to upload.");
        return;
    }

    const { CLOUDFLARE_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET = "simplialeads-help-videos" } = process.env;
    if (!CLOUDFLARE_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
        throw new Error("Missing CLOUDFLARE_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY.");
    }
    const s3 = new S3Client({
        region: "auto",
        endpoint: `https://${CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com`,
        credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
    });
    let uploaded = 0;
    for (const name of uploads) {
        const Key = `${PREFIX}/${name}`;
        const exists = await s3.send(new HeadObjectCommand({ Bucket: R2_BUCKET, Key })).then(() => true, () => false);
        if (exists) continue; // hashed names: same name = same bytes
        await s3.send(new PutObjectCommand({
            Bucket: R2_BUCKET,
            Key,
            Body: fs.readFileSync(path.join(PUBLISH, name)),
            ContentType: CONTENT_TYPES[path.extname(name)],
            CacheControl: "public, max-age=31536000, immutable",
        }));
        uploaded += 1;
    }
    console.log(`uploaded ${uploaded}, already there ${uploads.length - uploaded}`);
};

main().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
