// Free narration backend: Microsoft Edge's neural TTS (the same voices
// behind Edge's "Read aloud"), reached via the unofficial-but-widely-used
// `msedge-tts` package — no API key, no account, no cost, ever. Mirrors
// lib/narration.mjs's contract exactly (same cache shape, same return
// shape) so build-video.mjs can use either backend interchangeably.
//
// Chosen over OpenAI TTS once cost became a real question for producing 26
// videos on an ongoing basis: OpenAI is pay-per-use (~$0.015/min, cheap in
// absolute terms) but Edge TTS is $0 forever with no account to manage.
// Quality is genuinely good — real Microsoft neural voices, one per
// Spanish-speaking country (45 total), not a synthesized-sounding fallback.
//
// Also returns real per-word timing (wordBoundaries), which
// scripts/video/build-video.mjs uses to trigger each visual beat at the
// EXACT moment its word is spoken — not an even-spread guess. Verified
// empirically (2026-09-04): Edge's boundary events report Offset/Duration
// in 100-nanosecond ticks (10,000,000 ticks = 1 second) — cross-checked a
// sentence's last word-end against the real measured mp3 duration.

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { applyTtsPronunciationFixes } from "./pronunciation.mjs";

const execFileAsync = promisify(execFile);

// "Paloma C" — chosen 2026-09-04 after comparing 25 candidates across two
// rounds (6 regional accents, then 12 broader, then 7 US-female-only energy
// variants). es-US-PalomaNeural is Microsoft's only dedicated es-US female
// neural voice; +28%/+12% was the most energetic of its three tested
// calibrations and won out as "most natural yet enthusiastic."
export const DEFAULT_EDGE_VOICE = "es-US-PalomaNeural";
export const DEFAULT_EDGE_RATE = "+28%";
export const DEFAULT_EDGE_PITCH = "+12%";
export const DEFAULT_EDGE_VOLUME = "+0%";

// 100ns per tick, per Azure/Edge's boundary-event convention (verified above).
const TICKS_PER_SECOND = 10_000_000;

const hashOf = (payload) => createHash("sha256").update(JSON.stringify(payload)).digest("hex").slice(0, 24);

const fileExists = async (filePath) => {
    try {
        await stat(filePath);
        return true;
    } catch {
        return false;
    }
};

/** Same ffmpeg-stderr duration probe lib/narration.mjs uses — no ffprobe binary is bundled by ffmpeg-static. */
const probeDurationSeconds = async (filePath) => {
    try {
        await execFileAsync(ffmpegPath, ["-i", filePath], { windowsHide: true });
        throw new Error("ffmpeg -i unexpectedly exited 0");
    } catch (error) {
        const output = String(error.stderr ?? error.message ?? "");
        const match = /Duration:\s*(\d+):(\d+):(\d+\.\d+)/.exec(output);
        if (!match) throw new Error(`No se pudo leer la duración de ${filePath}. Salida de ffmpeg:\n${output}`);
        const [, hh, mm, ss] = match;
        return Number(hh) * 3600 + Number(mm) * 60 + Number(ss);
    }
};

/**
 * Synthesizes (or reuses from cache) one shot's narration via free Edge TTS,
 * including real per-word timing.
 *
 * @param {string} text - The exact narration text from the script fiche.
 * @param {object} options
 * @param {string} options.cacheDir
 * @param {string} [options.voice]
 * @param {string} [options.rate] - e.g. "+28%"
 * @param {string} [options.pitch] - e.g. "+12%" or "+10Hz"
 * @param {string} [options.volume]
 * @returns {Promise<{ path: string, durationSeconds: number, wordBoundaries: Array<{text: string, startSeconds: number, durationSeconds: number}>, cached: boolean }>}
 */
export const synthesizeNarrationEdge = async (text, options = {}) => {
    const {
        cacheDir,
        voice = DEFAULT_EDGE_VOICE,
        rate = DEFAULT_EDGE_RATE,
        pitch = DEFAULT_EDGE_PITCH,
        volume = DEFAULT_EDGE_VOLUME,
    } = options;
    if (!cacheDir) throw new Error("synthesizeNarrationEdge: options.cacheDir es obligatorio.");

    await mkdir(cacheDir, { recursive: true });
    const key = hashOf({ text, voice, rate, pitch, volume, backend: "edge-tts-v2" });
    const mp3Path = path.join(cacheDir, `${key}.mp3`);
    const metaPath = path.join(cacheDir, `${key}.json`);

    if (await fileExists(mp3Path)) {
        const meta = JSON.parse(await readFile(metaPath, "utf-8"));
        return { path: mp3Path, durationSeconds: meta.durationSeconds, wordBoundaries: meta.wordBoundaries ?? [], cached: true };
    }

    const tts = new MsEdgeTTS();
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3, { wordBoundaryEnabled: true });
    const { audioStream, metadataStream } = tts.toStream(applyTtsPronunciationFixes(text), { rate, pitch, volume });

    const wordBoundaries = [];
    metadataStream.on("data", (buf) => {
        try {
            const parsed = JSON.parse(buf.toString("utf-8"));
            for (const entry of parsed.Metadata ?? []) {
                if (entry.Type === "WordBoundary") {
                    wordBoundaries.push({
                        text: entry.Data.text.Text,
                        startSeconds: entry.Data.Offset / TICKS_PER_SECOND,
                        durationSeconds: entry.Data.Duration / TICKS_PER_SECOND,
                    });
                }
            }
        } catch {
            // A malformed metadata chunk loses sync timing, never the audio itself.
        }
    });

    await new Promise((resolve, reject) => {
        const out = createWriteStream(mp3Path);
        audioStream.pipe(out);
        audioStream.on("error", reject);
        out.on("error", reject);
        out.on("finish", resolve);
    });

    const durationSeconds = await probeDurationSeconds(mp3Path);
    await writeFile(metaPath, JSON.stringify({ text, voice, rate, pitch, volume, backend: "edge-tts-v2", durationSeconds, wordBoundaries }, null, 2));

    return { path: mp3Path, durationSeconds, wordBoundaries, cached: false };
};
