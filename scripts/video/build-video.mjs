#!/usr/bin/env node
// Compiles one video from its Markdown fiche in
// docs/help-center/Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_v2.md —
// the script is the single source; this only renders it. Re-running after
// editing one shot's wording re-synthesizes only that shot's narration
// (content-hash cache in lib/narration.mjs) and re-encodes only that
// segment before re-concatenating — the same "cheap incremental re-render"
// principle CLAUDE.md describes for the prompt compiler and doc generators.
//
// Audio governs timing, never the other way around: each shot's on-screen
// visual is held for exactly as long as its synthesized narration actually
// runs, not the script's nominal timecode range (see the CLI summary this
// script prints — it reports how far each shot drifted from its target).
//
// Usage:
//   node scripts/video/build-video.mjs <videoNumber>
//
// Narration uses free Microsoft Edge TTS (lib/edge-narration.mjs) — no API
// key needed. lib/narration.mjs (OpenAI, paid) stays in the codebase as an
// alternative backend but is no longer the default: after comparing 25
// voice candidates across both engines, "Paloma C" (es-US-PalomaNeural,
// +28% rate, +12% pitch — see edge-narration.mjs's own header) won for
// sounding the most natural yet enthusiastic, at zero ongoing cost.
//
// Reads scripts/video/shots/video-<NN>.json for the per-shot visual plan.
// Two shot families today: Brand V2 slides ("title"/"bullets"/"chapter", via
// lib/slides.mjs) and real recorded app footage ("capture", via
// lib/app-capture.mjs) with a spotlight, a synthetic cursor and callouts
// drawn over it. A video mixes them per shot: slides carry the "why",
// footage carries the "where". Each video also picks a THEME
// (lib/themes.mjs) so the catalog doesn't render as 26 identical videos.
//
// Writes the final MP4 + a .vtt subtitle sidecar to
// scripts/video/out/video-<NN>/.
//
// Capture shots need credentials (read from .env / .env.qa, never hardcoded):
//   VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE (or SUPABASE_SERVICE_ROLE_KEY)
// and optionally APP_URL / CAPTURE_EMAIL to point at a different deployment
// or demo account. A slides-only video needs none of them.
//
//   node scripts/video/build-video.mjs <videoNumber> [--recapture]
//
// --recapture re-records every capture shot instead of reusing the cached
// clip: the app is live and changes under us, so a cached recording can go
// stale in a way a cached slide never can.

import { mkdir, writeFile, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import ffmpegPath from "ffmpeg-static";
import dotenv from "dotenv";
import { chromium } from "playwright";

import { parseVideoScript } from "./lib/script-parser.mjs";
import { synthesizeNarrationEdge } from "./lib/edge-narration.mjs";
import { renderAnimatedSlide, closeSlideBrowser, SLIDE_KINDS } from "./lib/slides.mjs";
import { mintSessionForEmail } from "./lib/capture.mjs";
import { recordAppShot } from "./lib/app-capture.mjs";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");

dotenv.config({ path: path.join(REPO_ROOT, ".env"), quiet: true });
dotenv.config({ path: path.join(REPO_ROOT, ".env.qa"), quiet: true });

const PLAN_MD = path.join(REPO_ROOT, "docs/help-center/Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_v2.md");

const videoNumber = Number(process.argv[2]);
if (!Number.isInteger(videoNumber) || videoNumber < 1) {
    console.error("Uso: node scripts/video/build-video.mjs <videoNumber> [--recapture]");
    process.exit(1);
}
const forceRecapture = process.argv.includes("--recapture");
const paddedNumber = String(videoNumber).padStart(2, "0");

const APP_URL = process.env.APP_URL ?? "https://leads.simpliaconsulting.com";
const CAPTURE_EMAIL = process.env.CAPTURE_EMAIL ?? "justin.gomezcoello@simpliaconsulting.com";

const OUT_DIR = path.join(__dirname, "out", `video-${paddedNumber}`);
const NARRATION_CACHE_DIR = path.join(__dirname, ".cache", "narration");
const SLIDES_CACHE_DIR = path.join(__dirname, ".cache", "slides");
const CAPTURES_CACHE_DIR = path.join(__dirname, ".cache", "captures");
const SEGMENTS_DIR = path.join(OUT_DIR, "segments");

const runFfmpeg = async (args) => {
    try {
        await execFileAsync(ffmpegPath, ["-y", "-hide_banner", "-loglevel", "error", ...args], {
            windowsHide: true,
            maxBuffer: 1024 * 1024 * 64,
        });
    } catch (error) {
        throw new Error(`ffmpeg falló (${args.join(" ")}):\n${error.stderr ?? error.message}`);
    }
};

/**
 * Muxes one shot's animated Brand V2 clip (or app screen recording) with its
 * narration audio, trimmed to the audio's exact duration — audio drives
 * timing, never the other way around.
 *
 * `videoStartOffsetSeconds` discards the head of the clip. Capture shots need
 * it: the recorder starts with the browser context, so the app's boot/settle
 * time is unavoidably recorded before the choreography can begin, and that
 * pre-roll must not shift the footage away from the narration.
 */
const buildSlideSegment = async ({ videoClipPath, audioPath, durationSeconds, outPath, videoStartOffsetSeconds = 0 }) => {
    await runFfmpeg([
        ...(videoStartOffsetSeconds > 0 ? ["-ss", videoStartOffsetSeconds.toFixed(3)] : []),
        "-i", videoClipPath,
        "-i", audioPath,
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-vf", "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0xF5F5F8",
        "-r", "30",
        "-c:a", "aac",
        "-b:a", "128k",
        "-ar", "44100",
        "-t", String(durationSeconds),
        "-shortest",
        outPath,
    ]);
};

/**
 * Resolves each bullet's real reveal time from the narration's actual
 * word-boundary timing: finds the bullet's `anchor` — one word, or several
 * space-separated words matched as a consecutive sequence, which is what
 * disambiguates a word that appears more than once in the shot (e.g. "lids"
 * from the pronunciation-fixed "SimpliaLeads" mention at the top of a shot
 * vs. a later plain "leads" in a list — anchor "de lids" only matches the
 * second) — among the words spoken so far (search starts right after the
 * previous bullet's match, so repeats still resolve left-to-right) and
 * reveals it ~150ms BEFORE the match starts, which reads more naturally
 * than the visual trailing the voice. A bullet whose anchor isn't found
 * (typo in the manifest, or the pronunciation-fix changed the word in a way
 * the anchor didn't account for) falls back to an even spread across the
 * shot rather than silently piling every bullet at time zero — logged so
 * the mismatch is never invisible.
 */
const LEAD_IN_SECONDS = 0.15;
const MIN_GAP_SECONDS = 0.4;

/** Index of the first word of `anchorWords` found as a consecutive run in `wordBoundaries`, searching from `searchFrom`; -1 if no run matches. */
const findAnchorSequence = (wordBoundaries, anchorWords, searchFrom) => {
    for (let i = searchFrom; i <= wordBoundaries.length - anchorWords.length; i += 1) {
        const isMatch = anchorWords.every((anchorWord, offset) => wordBoundaries[i + offset].text.toLowerCase() === anchorWord);
        if (isMatch) return i;
    }
    return -1;
};

/**
 * Resolves a list of anchored items (slide bullets, or capture choreography
 * steps) to real seconds. An item may instead pin itself explicitly with
 * `at` (absolute) or `atFromEnd` (counted back from the shot's end), which is
 * what a closing beat like a brand outro needs — it belongs to the end of the
 * shot, not to any particular word.
 *
 * `minGapSeconds` is larger for capture than for slides: a spotlight has to
 * physically travel to the next element, so beats stacked 0.4s apart would
 * arrive before the previous move finished.
 */
const resolveAnchorTimes = (items, wordBoundaries, durationSeconds, shotIndex, minGapSeconds = MIN_GAP_SECONDS) => {
    let searchFrom = 0;
    let previousReveal = 0;
    return items.map((item, itemIndex) => {
        let revealAtSeconds;
        if (typeof item.at === "number") {
            revealAtSeconds = item.at;
        } else if (typeof item.atFromEnd === "number") {
            revealAtSeconds = Math.max(0, durationSeconds - item.atFromEnd);
        } else {
            // Edge TTS word-boundary tokens never carry punctuation, so an anchor
            // written with a comma ("canal, integracion") would otherwise compare
            // "canal," against "canal" and silently never match — strip anything
            // that isn't a letter/digit from each token's edges before comparing.
            const anchorWords = String(item.anchor ?? "")
                .toLowerCase()
                .split(/\s+/)
                .map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
                .filter(Boolean);
            const matchIndex = anchorWords.length ? findAnchorSequence(wordBoundaries, anchorWords, searchFrom) : -1;
            if (matchIndex === -1) {
                console.warn(`  aviso: toma ${shotIndex}, elemento ${itemIndex}: no se encontró la palabra ancla "${item.anchor}" en la narración real — usando reparto uniforme.`);
                const fallbackWindow = Math.max(2.5, Math.min(durationSeconds * 0.55, 9));
                revealAtSeconds = 0.7 + itemIndex * (items.length > 1 ? fallbackWindow / items.length : 0);
            } else {
                searchFrom = matchIndex + anchorWords.length;
                revealAtSeconds = Math.max(0, wordBoundaries[matchIndex].startSeconds - LEAD_IN_SECONDS);
            }
        }
        revealAtSeconds = Math.max(revealAtSeconds, previousReveal + (itemIndex > 0 ? minGapSeconds : 0));
        previousReveal = revealAtSeconds;
        return { ...item, revealAtSeconds };
    });
};

/** A spotlight move needs longer to read than a bullet fade-in. */
const CAPTURE_MIN_GAP_SECONDS = 0.9;

const fileExists = async (filePath) => {
    try {
        await stat(filePath);
        return true;
    } catch {
        return false;
    }
};

const hashOf = (payload) => createHash("sha256").update(JSON.stringify(payload)).digest("hex").slice(0, 24);

const secondsToVttTimestamp = (totalSeconds) => {
    const hh = Math.floor(totalSeconds / 3600);
    const mm = Math.floor((totalSeconds % 3600) / 60);
    const ss = totalSeconds % 60;
    const pad2 = (n) => String(n).padStart(2, "0");
    return `${pad2(hh)}:${pad2(mm)}:${ss.toFixed(3).padStart(6, "0")}`;
};

const buildVtt = (cues) => {
    const lines = ["WEBVTT", ""];
    cues.forEach((cue, i) => {
        lines.push(String(i + 1));
        lines.push(`${secondsToVttTimestamp(cue.start)} --> ${secondsToVttTimestamp(cue.end)}`);
        lines.push(cue.text);
        lines.push("");
    });
    return lines.join("\n");
};

const main = async () => {
    console.log(`\n=== Compilando Video ${videoNumber} desde ${path.relative(REPO_ROOT, PLAN_MD)} ===\n`);

    const script = await parseVideoScript(PLAN_MD, videoNumber);
    console.log(`Título: ${script.title}`);
    console.log(`Sección: ${script.section} | Duración objetivo: ${script.targetDuration}`);
    console.log(`Tomas: ${script.shots.length} | Narración total (guion): ${script.totalNarratedSeconds}s\n`);

    const manifestPath = path.join(__dirname, "shots", `video-${paddedNumber}.json`);
    const manifest = JSON.parse(await readFile(manifestPath, "utf-8"));
    const theme = manifest.theme ?? null;
    // Capture shots of the same app share setup/redactions/settle timing; the
    // manifest declares them once instead of repeating them per shot.
    const captureDefaults = manifest.captureDefaults ?? {};
    const visualByIndex = new Map(
        manifest.shots.map((s) => [
            s.index,
            s.visual?.kind === "capture" ? { ...captureDefaults, ...s.visual } : s.visual,
        ]),
    );

    // Capture shots talk to the live app, so the browser and the Supabase
    // session are set up once and only when the manifest actually needs them —
    // a slides-only video must keep building with no credentials at all.
    const needsCapture = manifest.shots.some((s) => s.visual?.kind === "capture");
    let captureContext = null;
    if (needsCapture) {
        const supabaseUrl = process.env.VITE_SUPABASE_URL;
        const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_ROLE;
        if (!supabaseUrl || !serviceRoleKey) {
            throw new Error(
                "Este video tiene tomas de tipo \"capture\" y faltan credenciales: se necesitan VITE_SUPABASE_URL (.env) y SUPABASE_SERVICE_ROLE (.env.qa).",
            );
        }
        console.log(`Grabación de app activada: ${APP_URL} como ${CAPTURE_EMAIL}\n`);
        const session = await mintSessionForEmail(supabaseUrl, serviceRoleKey, CAPTURE_EMAIL);
        const browser = await chromium.launch({ headless: true });
        captureContext = { browser, session, supabaseUrl };
    }

    await mkdir(SEGMENTS_DIR, { recursive: true });

    const segmentPaths = [];
    const vttCues = [];
    let cumulativeSeconds = 0;
    let totalDriftSeconds = 0;

    for (const shot of script.shots) {
        const visual = visualByIndex.get(shot.index);
        if (!visual) throw new Error(`Video ${videoNumber}, toma ${shot.index}: falta su entrada en ${manifestPath}`);
        if (visual.kind !== "capture" && !SLIDE_KINDS.includes(visual.kind)) {
            throw new Error(
                `Video ${videoNumber}, toma ${shot.index}: visual.kind="${visual.kind}" no existe. Disponibles: ${[...SLIDE_KINDS, "capture"].join(", ")}.`,
            );
        }

        console.log(`Toma ${shot.index} (${shot.timeRangeLabel}) [${visual.kind}]: sintetizando narración...`);
        const narration = await synthesizeNarrationEdge(shot.narration, { cacheDir: NARRATION_CACHE_DIR });
        const drift = narration.durationSeconds - shot.durationSeconds;
        totalDriftSeconds += drift;
        console.log(
            `  audio real: ${narration.durationSeconds.toFixed(2)}s (guion: ${shot.durationSeconds}s, desvío: ${drift >= 0 ? "+" : ""}${drift.toFixed(2)}s)${narration.cached ? " [cache]" : ""}`,
        );

        const segmentPath = path.join(SEGMENTS_DIR, `${String(shot.index).padStart(2, "0")}.mp4`);
        let videoClipPath;
        let videoStartOffsetSeconds = 0;

        if (visual.kind === "capture") {
            const steps = resolveAnchorTimes(
                visual.steps ?? [],
                narration.wordBoundaries,
                narration.durationSeconds,
                shot.index,
                CAPTURE_MIN_GAP_SECONDS,
            ).map(({ revealAtSeconds, ...step }) => ({ ...step, atSeconds: revealAtSeconds }));
            steps.forEach((s) => console.log(`  ${s.action} @ ${s.atSeconds.toFixed(2)}s ${s.label ? `— "${s.label}"` : s.text ? `— "${s.text}"` : ""}`));

            await mkdir(CAPTURES_CACHE_DIR, { recursive: true });
            const key = hashOf({ visual, steps, app: APP_URL, email: CAPTURE_EMAIL, duration: Math.ceil(narration.durationSeconds * 4) / 4 });
            const clipPath = path.join(CAPTURES_CACHE_DIR, `${key}.webm`);
            const metaPath = path.join(CAPTURES_CACHE_DIR, `${key}.json`);

            if (!forceRecapture && (await fileExists(clipPath)) && (await fileExists(metaPath))) {
                videoStartOffsetSeconds = JSON.parse(await readFile(metaPath, "utf-8")).preRollSeconds;
                videoClipPath = clipPath;
                console.log(`  grabación reutilizada de cache (pre-roll ${videoStartOffsetSeconds.toFixed(2)}s)`);
            } else {
                console.log(`  grabando ${visual.route} en vivo...`);
                const recorded = await recordAppShot({
                    browser: captureContext.browser,
                    appUrl: APP_URL,
                    supabaseUrl: captureContext.supabaseUrl,
                    session: captureContext.session,
                    route: visual.route,
                    durationSeconds: narration.durationSeconds,
                    steps,
                    outPath: clipPath,
                    redactions: visual.redactions ?? [],
                    hides: visual.hides ?? [],
                    setup: visual.setup ?? [],
                    preSettleMs: visual.preSettleMs,
                    settleMs: visual.settleMs,
                    waitForSelector: visual.waitForSelector ?? null,
                });
                recorded.warnings.forEach((w) => console.warn(`  aviso de grabación: ${w}`));
                await writeFile(metaPath, JSON.stringify({ preRollSeconds: recorded.preRollSeconds, warnings: recorded.warnings }, null, 2));
                videoStartOffsetSeconds = recorded.preRollSeconds;
                videoClipPath = recorded.path;
                console.log(`  grabado (pre-roll descartado: ${videoStartOffsetSeconds.toFixed(2)}s)`);
            }
        } else {
            let resolvedVisual = theme && !visual.theme ? { ...visual, theme } : visual;
            if (visual.kind === "bullets") {
                const resolvedBullets = resolveAnchorTimes(visual.bullets, narration.wordBoundaries, narration.durationSeconds, shot.index);
                resolvedVisual = { ...resolvedVisual, bullets: resolvedBullets };
                resolvedBullets.forEach((b) => console.log(`  sincronizado: "${b.anchor}" -> ${b.revealAtSeconds.toFixed(2)}s`));
            }
            const slide = await renderAnimatedSlide(resolvedVisual, narration.durationSeconds, SLIDES_CACHE_DIR);
            videoClipPath = slide.path;
        }

        await buildSlideSegment({
            videoClipPath,
            audioPath: narration.path,
            durationSeconds: narration.durationSeconds,
            outPath: segmentPath,
            videoStartOffsetSeconds,
        });
        segmentPaths.push(segmentPath);

        vttCues.push({ start: cumulativeSeconds, end: cumulativeSeconds + narration.durationSeconds, text: shot.narration });
        cumulativeSeconds += narration.durationSeconds;
        console.log(`  segmento listo: ${path.relative(REPO_ROOT, segmentPath)}\n`);
    }

    await closeSlideBrowser();
    if (captureContext) await captureContext.browser.close();

    const listPath = path.join(OUT_DIR, "concat-list.txt");
    const listContent = segmentPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n");
    await writeFile(listPath, listContent, "utf-8");

    const finalPath = path.join(OUT_DIR, `video-${paddedNumber}.mp4`);
    console.log(`Concatenando ${segmentPaths.length} segmentos -> ${path.relative(REPO_ROOT, finalPath)}`);
    await runFfmpeg(["-f", "concat", "-safe", "0", "-i", listPath, "-c", "copy", finalPath]);

    const vttPath = path.join(OUT_DIR, `video-${paddedNumber}.vtt`);
    await writeFile(vttPath, buildVtt(vttCues), "utf-8");

    console.log(`\n=== Listo ===`);
    console.log(`MP4:        ${finalPath}`);
    console.log(`Subtítulos: ${vttPath}`);
    console.log(`Duración real total: ${cumulativeSeconds.toFixed(2)}s (guion: ${script.totalNarratedSeconds}s, desvío total: ${totalDriftSeconds >= 0 ? "+" : ""}${totalDriftSeconds.toFixed(2)}s)`);
};

main().catch((error) => {
    console.error("\nFALLÓ:", error.message);
    process.exitCode = 1;
});
