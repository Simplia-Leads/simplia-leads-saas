/**
 * Turns a list of scene "change points" (when the on-screen content/layout
 * switches to a different set of sensitive regions) into a safe list of
 * {start, end, regions} parts for buildMultiPartGif()/the full-video
 * segment list, WITHOUT requiring the exact transition frame to be known.
 *
 * Why this exists: a hard cut at a hand-measured transition timestamp is
 * only as accurate as that measurement — one real run in this pipeline put
 * the cut 0.3s later than the actual scene change, so for ~0.3s of
 * concatenated video the PREVIOUS scene's (wrong) region set was applied to
 * the NEW scene, leaving real Tenant/Client/Object ID data completely
 * unredacted in the published GIF. Since pixelating extra blank/irrelevant
 * area is harmless (already established elsewhere in this pipeline), this
 * builds a short buffer window straddling each transition where BOTH the
 * outgoing and incoming scene's regions are applied together — whichever
 * scene is actually on screen during that window is still fully covered.
 *
 * `changePoints`: [{time, regions}, ...] sorted ascending — `regions`
 * applies from `time` up to (but not including) the next point's time. The
 * final point also needs an explicit `end`.
 * `bufferSeconds`: half-width of the transition buffer on each side.
 */
export function buildBufferedParts(changePoints, bufferSeconds = 0.3) {
  if (changePoints.length === 0) return [];
  const last = changePoints[changePoints.length - 1];
  if (last.end === undefined) {
    throw new Error("The last change point needs an explicit `end`.");
  }

  const parts = [];

  // Pure, single-scene regions: each one stops `bufferSeconds` short of the
  // transition that follows it (and starts `bufferSeconds` after the one
  // that precedes it) — that shaved-off sliver on BOTH sides of every
  // transition is covered instead by the straddling buffer region below,
  // so nothing in the timeline is ever left uncovered.
  for (let i = 0; i < changePoints.length; i++) {
    const point = changePoints[i];
    const next = changePoints[i + 1];
    const start = i === 0 ? point.time : point.time + bufferSeconds;
    const end = next ? next.time - bufferSeconds : point.end;
    if (end > start) parts.push({ start, end, regions: point.regions });
  }

  // Transition buffers: straddle each change point symmetrically with the
  // union of the outgoing and incoming scene's regions, so the exact
  // transition frame never has to be known precisely.
  for (let i = 0; i < changePoints.length - 1; i++) {
    const point = changePoints[i];
    const next = changePoints[i + 1];
    parts.push({
      start: next.time - bufferSeconds,
      end: next.time + bufferSeconds,
      regions: [...point.regions, ...next.regions],
    });
  }

  parts.sort((a, b) => a.start - b.start);
  return parts;
}
