#!/usr/bin/env node
// Uploads a compiled video (scripts/video/out/video-<NN>/video-<NN>.mp4) to
// the Cloudflare R2 bucket, then registers/updates it in help_videos via
// support-api's existing admin_save_help_video action — the same write path
// /admin → Soporte → Contenido already uses, so nothing new is added to the
// backend's trust surface.
//
// R2 was chosen over Supabase Storage because the project's Supabase org is
// on the free plan (5 GB/month egress shared with the whole product — a
// handful of full-catalog views would exhaust it); R2 never charges egress.
// See docs/help-center/PRODUCCION_DE_VIDEOS.md for the full rationale and
// the one-time bucket setup this script assumes already happened (R2 must
// be enabled once in the Cloudflare dashboard — there is no API for that
// first activation).
//
// Usage:
//   CLOUDFLARE_ACCOUNT_ID=... \
//   R2_ACCESS_KEY_ID=... R2_SECRET_ACCESS_KEY=... \
//   R2_BUCKET=simplialeads-help-videos \
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
//   node scripts/video/publish-video.mjs <videoNumber> <slug> [--publish]
//
// Without --publish, uploads the file and prints the resulting public URL
// without writing to help_videos — lets you sanity-check the upload first.
// With --publish, also calls admin_save_help_video with status:"draft" (a
// human still reviews and flips it to "published" from /admin, same as any
// Loom video today — this script never auto-publishes).

import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { createClient } from "@supabase/supabase-js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const videoNumber = Number(process.argv[2]);
const slug = process.argv[3];
const shouldPublish = process.argv.includes("--publish");

if (!Number.isInteger(videoNumber) || videoNumber < 1 || !slug) {
    console.error("Uso: node scripts/video/publish-video.mjs <videoNumber> <slug> [--publish]");
    console.error('Ejemplo: node scripts/video/publish-video.mjs 1 bienvenida-simplia-leads --publish');
    process.exit(1);
}

const {
    CLOUDFLARE_ACCOUNT_ID,
    R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY,
    R2_BUCKET = "simplialeads-help-videos",
    R2_PUBLIC_HOST = "videos.simpliaconsulting.com",
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
} = process.env;

if (!CLOUDFLARE_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
    console.error("Faltan CLOUDFLARE_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY.");
    process.exit(1);
}

const paddedNumber = String(videoNumber).padStart(2, "0");
const localPath = path.join(__dirname, "out", `video-${paddedNumber}`, `video-${paddedNumber}.mp4`);

const main = async () => {
    await stat(localPath).catch(() => {
        throw new Error(`No existe ${localPath}. Corre primero: node scripts/video/build-video.mjs ${videoNumber}`);
    });
    const body = await readFile(localPath);

    const s3 = new S3Client({
        region: "auto",
        endpoint: `https://${CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com`,
        credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
    });

    const objectKey = `help/${slug}.mp4`;
    console.log(`Subiendo ${localPath} (${(body.length / 1024 / 1024).toFixed(2)} MB) -> r2://${R2_BUCKET}/${objectKey}`);
    await s3.send(
        new PutObjectCommand({
            Bucket: R2_BUCKET,
            Key: objectKey,
            Body: body,
            ContentType: "video/mp4",
            CacheControl: "public, max-age=31536000, immutable",
        }),
    );

    const publicUrl = `https://${R2_PUBLIC_HOST}/${objectKey}`;
    console.log(`Subido. URL pública: ${publicUrl}`);

    if (!shouldPublish) {
        console.log("\n(No se registró en help_videos — corre de nuevo con --publish para hacerlo.)");
        return;
    }

    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
        console.error("\nFaltan SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY para --publish.");
        process.exitCode = 1;
        return;
    }

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

    // admin_save_help_video does a full read-modify-write from whatever body
    // it receives (see saveVideo in supabase/functions/support-api/index.ts)
    // — it is NOT a partial PATCH. Sending only {id, videoUrl} would blank
    // out title/description/category/etc. on that row, exactly the class of
    // bug this repo has hit before (the empty-array-looks-configured
    // landmine documented in CLAUDE.md). So: fetch the row as it exists
    // today, and resend it whole with only video_url changed — the same
    // thing HelpContentPanel.tsx's own editor does when a human clicks save.
    const { data: existing, error: fetchError } = await admin.from("help_videos").select("*").eq("slug", slug).maybeSingle();
    if (fetchError) throw new Error(`No se pudo leer help_videos (slug="${slug}"): ${fetchError.message}`);
    if (!existing) {
        throw new Error(`No existe ninguna fila help_videos con slug="${slug}". Sembrarla primero (migración) antes de publicar su URL.`);
    }

    const response = await fetch(`${SUPABASE_URL}/functions/v1/support-api`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
            apikey: SUPABASE_SERVICE_ROLE_KEY,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            action: "admin_save_help_video",
            id: existing.id,
            slug: existing.slug,
            title: existing.title,
            description: existing.description,
            category: existing.category,
            priority: existing.priority,
            durationSeconds: existing.duration_seconds,
            videoUrl: publicUrl,
            thumbnailUrl: existing.thumbnail_url,
            transcript: existing.transcript,
            audienceRoles: existing.audience_roles,
            displayOrder: existing.display_order,
            isStartHere: existing.is_start_here,
            status: existing.status,
            contentVersion: existing.content_version,
        }),
    });
    if (!response.ok) {
        throw new Error(`admin_save_help_video respondió ${response.status}: ${await response.text()}`);
    }
    console.log(`\nActualizado help_videos.video_url (slug="${slug}"). Estado sin cambios ("${existing.status}") — publícalo desde /admin → Soporte → Contenido cuando esté listo.`);
};

main().catch((error) => {
    console.error("\nFALLÓ:", error.message);
    process.exitCode = 1;
});
