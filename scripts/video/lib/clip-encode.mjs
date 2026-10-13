import { execFileSync } from "node:child_process";
import fs from "node:fs";
import ffmpegPath from "ffmpeg-static";

/**
 * Cuts [start,end) from a source video, applies either a simple `-vf`
 * filter chain (`preFilter`) or a `filter_complex` graph ending in `[vout]`
 * (`filterComplex`, e.g. crop+pixelate-regions from lib/pixelate.mjs),
 * re-encodes to H.264/AAC with explicit bitrate caps (so N segments
 * concatenated later land under a known total size budget), and keeps the
 * audio track — unlike gif-encode.mjs, which is silent by design (GIF has
 * no audio). Exactly one of `preFilter`/`filterComplex` must be given; with
 * `filterComplex`, ffmpeg does no auto-mapping, so both the filtered video
 * and the original audio stream must be mapped explicitly.
 */
export function encodeSegmentToClip({
  sourcePath,
  outPath,
  start,
  end,
  preFilter,
  filterComplex,
  videoBitrate = "480k",
  audioBitrate = "64k",
}) {
  const args = [
    "-y",
    "-ss", String(start),
    "-to", String(end),
    "-i", sourcePath,
  ];
  if (filterComplex) {
    args.push("-filter_complex", filterComplex, "-map", "[vout]", "-map", "0:a?");
  } else {
    args.push("-vf", preFilter);
  }
  args.push(
    "-c:v", "libx264",
    "-preset", "medium",
    "-b:v", videoBitrate,
    "-maxrate", videoBitrate,
    "-bufsize", "1000k",
    "-pix_fmt", "yuv420p",
    "-c:a", "aac",
    "-b:a", audioBitrate,
    "-ac", "1",
    "-movflags", "+faststart",
    "-hide_banner",
    "-loglevel", "error",
    outPath
  );
  execFileSync(ffmpegPath, args, { stdio: "inherit" });
}

/** Concatenates MP4 segments (all encoded with identical codec params) via
 *  the ffmpeg concat demuxer, stream-copied (no re-encode). */
export function concatClips(segmentPaths, outPath, listPath) {
  const list = segmentPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n");
  fs.writeFileSync(listPath, list, "utf8");
  const args = [
    "-y",
    "-f", "concat",
    "-safe", "0",
    "-i", listPath,
    "-c", "copy",
    "-movflags", "+faststart",
    "-hide_banner",
    "-loglevel", "error",
    outPath,
  ];
  execFileSync(ffmpegPath, args, { stdio: "inherit" });
}
