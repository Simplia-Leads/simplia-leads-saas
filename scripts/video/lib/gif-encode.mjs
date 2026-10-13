import { execFileSync } from "node:child_process";
import fs from "node:fs";
import ffmpegPath from "ffmpeg-static";

/**
 * Cuts [start,end) from a source video, applies either a simple `-vf` filter
 * chain (`preFilter`, e.g. crop+drawbox) or a `filter_complex` graph ending
 * in `[vout]` (`filterComplex`, e.g. crop+pixelate-regions from
 * lib/pixelate.mjs — used for surgical mosaic redaction of sensitive text),
 * and encodes the result to an animated GIF via the standard two-pass
 * palette technique (palettegen then paletteuse) — this repo's video
 * pipeline (scripts/video/lib/app-capture.mjs) only ever produced mp4/webm,
 * so this is new, self-contained GIF tooling.
 *
 * Exactly one of `preFilter`/`filterComplex` must be given. When
 * `filterComplex` is used it must already include the fps/scale stage
 * (build it via buildPixelateFilterComplex(..., { fps, outputWidth })) since
 * a filter_complex graph can't be followed by a separate `-vf`.
 */
export function encodeSegmentToGif({
  sourcePath,
  outPath,
  start,
  end,
  preFilter,
  filterComplex,
  fps = 10,
  width = 960,
  loop = 0,
}) {
  const simpleChain = preFilter ? `${preFilter},fps=${fps},scale=${width}:-1:flags=lanczos` : null;

  const paletteArgs = [
    "-y",
    "-ss", String(start),
    "-to", String(end),
    "-i", sourcePath,
  ];
  if (filterComplex) {
    // stats_mode defaults to "full" (every pixel of every frame) — do NOT
    // pass stats_mode=diff here: it was tried first and is wrong for this
    // use case. diff mode weights colors by how much they change between
    // frames, specifically to prioritize animated regions; a redaction box
    // is identical in every frame, so diff mode gives it ~zero weight and
    // palettegen doesn't reserve it a true-black palette entry. The result
    // LOOKS like a solid box at a glance but is actually dithered between
    // near-black and whatever color was underneath — the censored text
    // stays faintly legible through it. Verified live: re-measuring a
    // produced Client ID box at high zoom showed the real ID ghosted
    // through the "black" rectangle. The pixelated-region graph composites
    // real mosaic pixels (not a flat fill), so this risk doesn't apply to
    // it the same way, but palettegen is still run in full/non-diff mode
    // for consistency with the rest of this pipeline.
    paletteArgs.push("-filter_complex", `${filterComplex};[vout]palettegen=max_colors=192`);
  } else {
    paletteArgs.push("-vf", `${simpleChain},palettegen=max_colors=192`);
  }
  paletteArgs.push("-hide_banner", "-loglevel", "error", `${outPath}.palette.png`);
  execFileSync(ffmpegPath, paletteArgs, { stdio: "inherit" });

  const encodeArgs = [
    "-y",
    "-ss", String(start),
    "-to", String(end),
    "-i", sourcePath,
    "-i", `${outPath}.palette.png`,
  ];
  if (filterComplex) {
    encodeArgs.push(
      "-filter_complex",
      `${filterComplex};[vout][1:v]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle`
    );
  } else {
    encodeArgs.push(
      "-filter_complex",
      `${simpleChain}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle`
    );
  }
  encodeArgs.push("-loop", String(loop), "-hide_banner", "-loglevel", "error", outPath);
  execFileSync(ffmpegPath, encodeArgs, { stdio: "inherit" });
  fs.rmSync(`${outPath}.palette.png`, { force: true });
}

/** Builds a `crop=...,drawbox=...,drawbox=...` filter string.
 *  `crop` is {w,h,x,y} in source pixel coords.
 *  `redactions` is an array of {x,y,w,h} already relative to the CROPPED frame
 *  (i.e. subtract crop.x/crop.y yourself when you measure them against a raw frame). */
export function buildCropRedactFilter(crop, redactions = []) {
  const parts = [`crop=${crop.w}:${crop.h}:${crop.x}:${crop.y}`];
  for (const r of redactions) {
    parts.push(`drawbox=x=${r.x}:y=${r.y}:w=${r.w}:h=${r.h}:color=black@1:t=fill`);
  }
  return parts.join(",");
}
