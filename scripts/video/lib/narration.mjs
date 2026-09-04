// Synthesizes narration audio for one shot via OpenAI TTS, cached by a hash
// of (text + voice + instructions + model) so re-rendering a video after
// editing ONE shot's wording doesn't re-synthesize (and re-bill) every other
// shot — the same "the script is the source, re-render reuses what didn't
// change" principle the prompt compiler and the doc generators already use
// in this repo (see computeChangedBlocks in CLAUDE.md's catalog/RAG section).

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const DEFAULT_TTS_MODEL = "gpt-4o-mini-tts";
export const DEFAULT_TTS_VOICE = "onyx";
export const DEFAULT_TTS_INSTRUCTIONS =
    "Voz masculina neutra en español latinoamericano, tono profesional, cálido y muy pausado, con pausas naturales entre frases, como un narrador de documental explicando algo importante, nunca apresurado.";
// The script's timecodes assume a deliberate human presenter pace; the raw
// model reads roughly 2x faster than that (measured: a 20s-budgeted shot
// came out at 10.7s at speed 1.0). `speed` is OpenAI's own post-synthesis
// playback-rate control (0.25-4.0, pitch-preserving) — 0.75 combined with
// the "muy pausado" instructions above brought that same shot to 19.4s,
// matching its script budget almost exactly. Re-tune here, not per call
// site, if a future voice/model needs a different value.
export const DEFAULT_TTS_SPEED = 0.75;

const hashOf = (payload) => createHash("sha256").update(JSON.stringify(payload)).digest("hex").slice(0, 24);

/** Reads an mp3/wav's duration in seconds via ffmpeg's stderr (no ffprobe binary is bundled by ffmpeg-static, so we parse ffmpeg's own info output). */
export const probeDurationSeconds = async (filePath) => {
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

const fileExists = async (filePath) => {
    try {
        await stat(filePath);
        return true;
    } catch {
        return false;
    }
};

/**
 * Synthesizes (or reuses from cache) one shot's narration.
 *
 * @param {string} text - The exact narration text from the script fiche.
 * @param {object} options
 * @param {string} options.cacheDir - Directory to store/read cached mp3s + a sidecar .json with metadata.
 * @param {string} [options.apiKey] - Falls back to process.env.OPENAI_API_KEY.
 * @param {string} [options.voice]
 * @param {string} [options.instructions]
 * @param {string} [options.model]
 * @returns {Promise<{ path: string, durationSeconds: number, cached: boolean }>}
 */
export const synthesizeNarration = async (text, options = {}) => {
    const {
        cacheDir,
        apiKey = process.env.OPENAI_API_KEY,
        voice = DEFAULT_TTS_VOICE,
        instructions = DEFAULT_TTS_INSTRUCTIONS,
        model = DEFAULT_TTS_MODEL,
        speed = DEFAULT_TTS_SPEED,
    } = options;
    if (!cacheDir) throw new Error("synthesizeNarration: options.cacheDir es obligatorio.");
    if (!apiKey) throw new Error("synthesizeNarration: falta OPENAI_API_KEY (o options.apiKey).");

    await mkdir(cacheDir, { recursive: true });
    const key = hashOf({ text, voice, instructions, model, speed });
    const mp3Path = path.join(cacheDir, `${key}.mp3`);
    const metaPath = path.join(cacheDir, `${key}.json`);

    if (await fileExists(mp3Path)) {
        const meta = JSON.parse(await readFile(metaPath, "utf-8"));
        return { path: mp3Path, durationSeconds: meta.durationSeconds, cached: true };
    }

    const response = await fetch("https://api.openai.com/v1/audio/speech", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ model, voice, input: text, instructions, response_format: "mp3", speed }),
    });
    if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`OpenAI TTS respondió ${response.status}: ${errorBody}`);
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    await writeFile(mp3Path, buffer);

    const durationSeconds = await probeDurationSeconds(mp3Path);
    await writeFile(metaPath, JSON.stringify({ text, voice, instructions, model, speed, durationSeconds }, null, 2));

    return { path: mp3Path, durationSeconds, cached: false };
};
