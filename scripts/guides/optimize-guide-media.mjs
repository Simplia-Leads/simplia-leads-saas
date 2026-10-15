#!/usr/bin/env node
/**
 * Converts the integration-guide media into web-friendly files and writes the
 * manifest the app reads (src/shared/integration-guides/mediaManifest.ts), plus
 * a JSON twin for the uploader (scripts/guides/out/media-manifest.json).
 *
 * Only files referenced by the extracted guide JSON are processed (an explicit
 * allowlist): assets/ still holds superseded, uncensored captures
 * (facebook-login*.png, tiktok-login*.png, meta-ad-accounts.png — README v18)
 * that must never be published. Every output is re-encoded from the already
 * censored sources (README v19), so no censoring is redone or lost here.
 *
 *  - step GIF  -> muted WebM (VP9) + MP4 (H.264) loop + WebP poster (first frame)
 *  - full MP4  -> H.264/AAC, faststart, <=1280px wide + WebP poster
 *                 (keeps a faststart remux of the original if re-encoding is bigger)
 *  - PNG       -> WebP (illustrations 720px, screenshots <=1280px)
 *
 * GIF was dropped as a delivery format on purpose: the step GIFs weigh up to
 * 7 MB each and cannot be paused; a muted <video> is far lighter, pausable,
 * and only plays while visible.
 *
 * Incremental: an output newer than its source is reused.
 *
 * Usage: node scripts/guides/optimize-guide-media.mjs [--force]
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import ffmpegPath from "ffmpeg-static";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const assetsDir = path.join(repo, "docs/onboarding-cliente/guias-simples-integraciones/assets");
const dataDir = path.join(repo, "src/shared/integration-guides/data");
export const MEDIA_VERSION = "v1";
const outDir = path.join(repo, "scripts/guides/out/guias", MEDIA_VERSION);
const manifestPath = path.join(repo, "src/shared/integration-guides/mediaManifest.ts");
const manifestJsonPath = path.join(repo, "scripts/guides/out/media-manifest.json");
const force = process.argv.includes("--force");

const run = (args) =>
  new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, ["-hide_banner", "-y", ...args], { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("close", (code) => (code === 0 ? resolve(stderr) : reject(new Error(`ffmpeg ${args.join(" ")}\n${stderr.slice(-1500)}`))));
  });

/** Reads width/height/duration from ffmpeg's own banner (ffmpeg-static ships no ffprobe). */
const probe = async (file) => {
  const stderr = await new Promise((resolve) => {
    const child = spawn(ffmpegPath, ["-hide_banner", "-i", file], { stdio: ["ignore", "ignore", "pipe"] });
    let out = "";
    child.stderr.on("data", (c) => { out += c; });
    child.on("close", () => resolve(out));
  });
  const size = /Video: .*?(\d{2,5})x(\d{2,5})/.exec(stderr);
  const dur = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
  return {
    width: size ? Number(size[1]) : null,
    height: size ? Number(size[2]) : null,
    duration: dur ? Math.round((Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3])) * 10) / 10 : null,
  };
};

const fresh = (output, source) => !force && fs.existsSync(output) && fs.statSync(output).mtimeMs >= fs.statSync(source).mtimeMs;
const bytes = (file) => fs.statSync(file).size;
const SCALE = (max) => `scale='min(${max},iw)':-2:flags=lanczos`;

const referencedMedia = () => {
  const names = new Set();
  for (const file of fs.readdirSync(dataDir).filter((f) => f.endsWith(".ts"))) {
    for (const match of fs.readFileSync(path.join(dataDir, file), "utf8").matchAll(/"src":\s*"([^"]+)"/g)) names.add(match[1]);
  }
  return [...names].sort();
};

const processClip = async (name, source) => {
  const base = name.replace(/\.gif$/, "");
  const webm = path.join(outDir, `${base}.webm`);
  const mp4 = path.join(outDir, `${base}.mp4`);
  const poster = path.join(outDir, `${base}.poster.webp`);
  if (!fresh(webm, source)) {
    await run(["-i", source, "-vf", SCALE(1280), "-an", "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "38",
      "-row-mt", "1", "-deadline", "good", "-cpu-used", "2", "-pix_fmt", "yuv420p", webm]);
  }
  if (!fresh(mp4, source)) {
    await run(["-i", source, "-vf", SCALE(1280), "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "27",
      "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4]);
  }
  if (!fresh(poster, source)) {
    await run(["-i", source, "-frames:v", "1", "-vf", SCALE(1280), "-c:v", "libwebp", "-quality", "78", poster]);
  }
  const info = await probe(mp4);
  return {
    kind: "clip",
    webm: path.basename(webm), mp4: path.basename(mp4), poster: path.basename(poster),
    width: info.width, height: info.height, duration: info.duration,
    bytes: { source: bytes(source), webm: bytes(webm), mp4: bytes(mp4), poster: bytes(poster) },
  };
};

const processVideo = async (name, source) => {
  const base = name.replace(/\.mp4$/, "");
  const mp4 = path.join(outDir, `${base}.mp4`);
  const poster = path.join(outDir, `${base}.poster.webp`);
  if (!fresh(mp4, source)) {
    await run(["-i", source, "-vf", SCALE(1280), "-c:v", "libx264", "-preset", "slow", "-crf", "28", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", mp4]);
    if (bytes(mp4) >= bytes(source)) {
      await run(["-i", source, "-c", "copy", "-movflags", "+faststart", mp4]);
    }
  }
  if (!fresh(poster, source)) {
    await run(["-ss", "1", "-i", source, "-frames:v", "1", "-vf", SCALE(1280), "-c:v", "libwebp", "-quality", "78", poster]);
  }
  const info = await probe(mp4);
  return {
    kind: "video",
    mp4: path.basename(mp4), poster: path.basename(poster),
    width: info.width, height: info.height, duration: info.duration,
    bytes: { source: bytes(source), mp4: bytes(mp4), poster: bytes(poster) },
  };
};

const processImage = async (name, source) => {
  const base = name.replace(/\.png$/, "");
  const webp = path.join(outDir, `${base}.webp`);
  const max = name.startsWith("ai-") ? 720 : 1280;
  if (!fresh(webp, source)) {
    await run(["-i", source, "-vf", SCALE(max), "-c:v", "libwebp", "-quality", "80", webp]);
  }
  const info = await probe(webp);
  return { kind: "image", webp: path.basename(webp), width: info.width, height: info.height, bytes: { source: bytes(source), webp: bytes(webp) } };
};

const main = async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const names = referencedMedia();
  const missing = names.filter((n) => !fs.existsSync(path.join(assetsDir, n)));
  if (missing.length) throw new Error(`Referenced media missing from assets/: ${missing.join(", ")}`);

  const items = {};
  const queue = [...names];
  const workers = Array.from({ length: Math.max(2, Math.min(4, os.cpus().length - 1)) }, async () => {
    while (queue.length) {
      const name = queue.shift();
      const source = path.join(assetsDir, name);
      if (name.endsWith(".gif")) items[name] = await processClip(name, source);
      else if (name.endsWith(".mp4")) items[name] = await processVideo(name, source);
      else if (name.endsWith(".png")) items[name] = await processImage(name, source);
      else throw new Error(`Unsupported media type: ${name}`);
      process.stdout.write(".");
    }
  });
  await Promise.all(workers);
  process.stdout.write("\n");

  const sorted = Object.fromEntries(Object.entries(items).sort(([a], [b]) => a.localeCompare(b)));
  const manifest = { version: MEDIA_VERSION, prefix: `guias/${MEDIA_VERSION}`, items: sorted };
  fs.writeFileSync(manifestJsonPath, `${JSON.stringify(manifest, null, 2)}\n`);
  fs.writeFileSync(manifestPath, [
    "// Generated by scripts/guides/optimize-guide-media.mjs — do not edit by hand.",
    'import type { GuideMediaManifest } from "./types";',
    "",
    `export const GUIDE_MEDIA_MANIFEST: GuideMediaManifest = ${JSON.stringify(manifest, null, 4)};`,
    "",
  ].join("\n"));

  const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0);
  const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;
  const all = Object.values(sorted);
  const clips = all.filter((i) => i.kind === "clip");
  const videos = all.filter((i) => i.kind === "video");
  const images = all.filter((i) => i.kind === "image");
  console.log(`${names.length} media files`);
  console.log(`step clips (${clips.length}): GIF ${mb(sum(clips, (i) => i.bytes.source))} -> WebM ${mb(sum(clips, (i) => i.bytes.webm))} | MP4 ${mb(sum(clips, (i) => i.bytes.mp4))} | posters ${mb(sum(clips, (i) => i.bytes.poster))}`);
  console.log(`full videos (${videos.length}): ${mb(sum(videos, (i) => i.bytes.source))} -> ${mb(sum(videos, (i) => i.bytes.mp4))}`);
  console.log(`images (${images.length}): PNG ${mb(sum(images, (i) => i.bytes.source))} -> WebP ${mb(sum(images, (i) => i.bytes.webp))}`);
  console.log(`manifest: ${path.relative(repo, manifestPath)}`);
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
