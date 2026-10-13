/**
 * Builds an ffmpeg `-filter_complex` graph that crops to the content area,
 * then PIXELATES (not a solid block) one or more specific rectangular
 * regions in place — each region is cropped out, scaled way down then back
 * up with nearest-neighbor (no smoothing), and composited back at its exact
 * position, so everything outside the named regions stays untouched.
 *
 * Replaces the earlier drawbox()-based approach in gif-encode.mjs per
 * explicit correction: (a) a solid black block reads as "something was
 * deleted here", a mosaic/pixelated look reads as "this was intentionally
 * obscured" without implying removal, and (b) redaction must be scoped to
 * the specific sensitive text, never a whole UI panel — a technique that
 * can only pixelate one rectangle at a time forces exactly that scoping
 * (you name N small regions, not one big one).
 *
 * `regions`: array of {x,y,w,h} in CROPPED-frame coordinates (same
 * convention as the old drawbox boxes — already shifted by -crop.x/-crop.y).
 * `pixelFactor`: how blocky the mosaic is (region width/height divided by
 * this before scaling back up) — higher = more obscured/blockier.
 * `fps`/`outputWidth`: optional final fps-drop/downscale, applied after
 * compositing — omit both for a full-resolution, native-fps graph (the
 * clip/video path, which keeps native resolution); pass both for the GIF
 * path (which always downscales+drops fps before palette work anyway).
 * Always emits a graph ending in a named `[vout]` — callers must `-map
 * "[vout]"` explicitly (filter_complex, unlike `-vf`, does no auto-mapping).
 */
export function buildPixelateFilterComplex({ crop, regions, fps, outputWidth, pixelFactor = 10 }) {
  const lines = [`[0:v]crop=${crop.w}:${crop.h}:${crop.x}:${crop.y}[base]`];
  const finalStage = fps && outputWidth ? `fps=${fps},scale=${outputWidth}:-1:flags=lanczos` : null;

  if (!regions || regions.length === 0) {
    lines.push(finalStage ? `[base]${finalStage}[vout]` : `[base]null[vout]`);
    return lines.join(";");
  }

  const splitOuts = ["b0", ...regions.map((_, i) => `r${i}`)];
  lines.push(`[base]split=${splitOuts.length}${splitOuts.map((l) => `[${l}]`).join("")}`);

  regions.forEach((r, i) => {
    const pw = Math.max(1, Math.round(r.w / pixelFactor));
    const ph = Math.max(1, Math.round(r.h / pixelFactor));
    lines.push(
      `[r${i}]crop=${r.w}:${r.h}:${r.x}:${r.y},scale=${pw}:${ph}:flags=bilinear,scale=${r.w}:${r.h}:flags=neighbor[p${i}]`
    );
  });

  let prev = "b0";
  regions.forEach((r, i) => {
    const isLast = i === regions.length - 1;
    const out = isLast ? "merged" : `m${i}`;
    lines.push(`[${prev}][p${i}]overlay=${r.x}:${r.y}[${out}]`);
    prev = out;
  });

  lines.push(finalStage ? `[merged]${finalStage}[vout]` : `[merged]null[vout]`);
  return lines.join(";");
}
