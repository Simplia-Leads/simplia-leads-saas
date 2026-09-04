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
//   OPENAI_API_KEY=... node scripts/video/build-video.mjs <videoNumber>
//
// Reads scripts/video/shots/video-<NN>.json for the per-shot visual plan
// (Brand V2 slide vs. real-app capture — see that file's own header comment
// for why the pilot uses slides only). Writes the final MP4 + a .vtt
// subtitle sidecar to scripts/video/out/video-<NN>/.

import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import ffmpegPath from "ffmpeg-static";

import { parseVideoScript } from "./lib/script-parser.mjs";
import { synthesizeNarration } from "./lib/narration.mjs";
import { renderSlide, closeSlideBrowser } from "./lib/slides.mjs";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");

const PLAN_MD = path.join(REPO_ROOT, "docs/help-center/Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_v2.md");

const videoNumber = Number(process.argv[2]);
if (!Number.isInteger(videoNumber) || videoNumber < 1) {
    console.error("Uso: node scripts/video/build-video.mjs <videoNumber>");
    process.exit(1);
}
const paddedNumber = String(videoNumber).padStart(2, "0");

const OUT_DIR = path.join(__dirname, "out", `video-${paddedNumber}`);
const NARRATION_CACHE_DIR = path.join(__dirname, ".cache", "narration");
const SLIDES_CACHE_DIR = path.join(__dirname, ".cache", "slides");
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

/** Builds one shot's segment: a static Brand V2 slide (or app screenshot) held for exactly the narration's real duration, muxed with the narration audio. */
const buildSlideSegment = async ({ imagePath, audioPath, durationSeconds, outPath }) => {
    await runFfmpeg([
        "-loop", "1",
        "-i", imagePath,
        "-i", audioPath,
        "-c:v", "libx264",
        "-tune", "stillimage",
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
    const visualByIndex = new Map(manifest.shots.map((s) => [s.index, s.visual]));

    await mkdir(SEGMENTS_DIR, { recursive: true });

    const segmentPaths = [];
    const vttCues = [];
    let cumulativeSeconds = 0;
    let totalDriftSeconds = 0;

    for (const shot of script.shots) {
        const visual = visualByIndex.get(shot.index);
        if (!visual) throw new Error(`Video ${videoNumber}, toma ${shot.index}: falta su entrada en ${manifestPath}`);
        if (visual.kind !== "title" && visual.kind !== "bullets") {
            throw new Error(
                `Video ${videoNumber}, toma ${shot.index}: visual.kind="${visual.kind}" no está soportado todavía por build-video.mjs (solo "title"/"bullets"; "capture" requiere lib/capture.mjs y SUPABASE_SERVICE_ROLE_KEY).`,
            );
        }

        console.log(`Toma ${shot.index} (${shot.timeRangeLabel}): sintetizando narración...`);
        const narration = await synthesizeNarration(shot.narration, { cacheDir: NARRATION_CACHE_DIR });
        const drift = narration.durationSeconds - shot.durationSeconds;
        totalDriftSeconds += drift;
        console.log(
            `  audio real: ${narration.durationSeconds.toFixed(2)}s (guion: ${shot.durationSeconds}s, desvío: ${drift >= 0 ? "+" : ""}${drift.toFixed(2)}s)${narration.cached ? " [cache]" : ""}`,
        );

        const slide = await renderSlide(visual, SLIDES_CACHE_DIR);

        const segmentPath = path.join(SEGMENTS_DIR, `${String(shot.index).padStart(2, "0")}.mp4`);
        await buildSlideSegment({
            imagePath: slide.path,
            audioPath: narration.path,
            durationSeconds: narration.durationSeconds,
            outPath: segmentPath,
        });
        segmentPaths.push(segmentPath);

        vttCues.push({ start: cumulativeSeconds, end: cumulativeSeconds + narration.durationSeconds, text: shot.narration });
        cumulativeSeconds += narration.durationSeconds;
        console.log(`  segmento listo: ${path.relative(REPO_ROOT, segmentPath)}\n`);
    }

    await closeSlideBrowser();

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
