import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { buildPixelateFilterComplex } from "./pixelate.mjs";
import { encodeSegmentToClip, concatClips } from "./clip-encode.mjs";
import { encodeSegmentToGif } from "./gif-encode.mjs";

/**
 * Builds ONE GIF file out of several time windows of the source video that
 * each need a DIFFERENT set of pixelated regions (because the on-screen
 * content/layout changes between them — e.g. an Azure blade, then a Google
 * Translate tab, then the Azure blade again). A single ffmpeg filter graph
 * can't swap regions mid-clip, so each window is first rendered to its own
 * native-resolution silent clip (crop + pixelate only, no fps/scale yet),
 * those clips are concatenated into one temp file, and THAT is what gets
 * the standard two-pass GIF palette encode (fps-drop + downscale happen
 * only once, on the already-assembled clip, so there's no seam artifact at
 * the part boundaries).
 *
 * `parts`: array of {start, end, regions} — times are source-video seconds,
 * `regions` is whatever lib/pixelate.mjs's buildPixelateFilterComplex takes.
 */
export function buildMultiPartGif({ sourcePath, outPath, crop, parts, fps = 10, width = 960 }) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "outlook-gif-part-"));
  const partPaths = [];

  parts.forEach((part, i) => {
    const filterComplex = buildPixelateFilterComplex({ crop, regions: part.regions });
    const partPath = path.join(tmpDir, `part-${String(i).padStart(2, "0")}.mp4`);
    encodeSegmentToClip({
      sourcePath,
      outPath: partPath,
      start: part.start,
      end: part.end,
      filterComplex,
      videoBitrate: "8000k",
      audioBitrate: "64k",
    });
    partPaths.push(partPath);
  });

  const concatPath = path.join(tmpDir, "concat.mp4");
  concatClips(partPaths, concatPath, path.join(tmpDir, "list.txt"));

  const totalDuration = parts.reduce((sum, p) => sum + (p.end - p.start), 0);
  const passthroughFilter = buildPixelateFilterComplex({
    crop: { x: 0, y: 0, w: crop.w, h: crop.h },
    regions: [],
    fps,
    outputWidth: width,
  });

  encodeSegmentToGif({
    sourcePath: concatPath,
    outPath,
    start: 0,
    end: totalDuration,
    filterComplex: passthroughFilter,
    fps,
    width,
  });

  fs.rmSync(tmpDir, { recursive: true, force: true });
}
