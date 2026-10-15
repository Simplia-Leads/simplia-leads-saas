/**
 * Applies an extra set of pixelated regions over the exact time windows in
 * which a floating element is on screen, independently of the scene map.
 *
 * Why this exists, concretely: the channel guides' scene maps were read off
 * contact sheets sampled every few seconds, and the portal's credential
 * dialog does not line up with those scenes — it opens and closes on its own
 * schedule, sometimes in the middle of a stretch classified as something
 * else. One of those misreadings shipped: WhatsApp's dialog was still open
 * at 42s inside a window labelled "Chatwoot", so the real Chatwoot email and
 * password were published completely uncovered, after being correctly
 * covered seconds earlier in the same video. Every one of the five guides
 * turned out to have the same defect at one edge or another.
 *
 * lib/scene-timeline.mjs cannot express this: it buffers the BOUNDARY between
 * two scenes, which assumes the sensitive thing belongs to a scene. Here the
 * sensitive thing has its own lifetime, so the windows are measured from the
 * video itself (a brightness probe on the dimmed backdrop) and the regions
 * are attached to those windows rather than to a scene.
 *
 * The windows are expected to arrive already padded. Covering a moment where
 * the dialog is not actually open is harmless — the boxes land on the dimmed
 * backdrop or on empty card space — while covering a moment short is the
 * exact bug this prevents, so the padding is deliberately generous.
 */

const sameRegions = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const isInside = (time, intervals) =>
  intervals.some(([from, to]) => time >= from && time < to);

/**
 * Splits a scene-change list at the interval edges and adds `extraRegions`
 * to whichever resulting segments fall inside one. Returns a new change-point
 * list in the same shape lib/scene-timeline.mjs expects, so the result can be
 * passed straight to buildBufferedParts().
 */
export function withOverlayIntervals(changePoints, intervals, extraRegions) {
  if (changePoints.length === 0) return [];
  const finalEnd = changePoints[changePoints.length - 1].end;
  if (finalEnd === undefined) {
    throw new Error("The last change point needs an explicit `end`.");
  }

  const times = new Set(changePoints.map((p) => p.time));
  for (const [from, to] of intervals) {
    if (from > 0 && from < finalEnd) times.add(from);
    if (to > 0 && to < finalEnd) times.add(to);
  }

  const baseRegionsAt = (time) => {
    let regions = changePoints[0].regions;
    for (const point of changePoints) {
      if (point.time <= time) regions = point.regions;
      else break;
    }
    return regions;
  };

  const out = [];
  for (const time of [...times].sort((a, b) => a - b)) {
    const regions = isInside(time, intervals)
      ? [...baseRegionsAt(time), ...extraRegions]
      : baseRegionsAt(time);
    // Splitting at an interval edge that sits inside a single scene can
    // produce two neighbours with identical regions; collapsing them keeps
    // the segment count (and the encode) down without changing the output.
    const previous = out[out.length - 1];
    if (previous && sameRegions(previous.regions, regions)) continue;
    out.push({ time, regions });
  }

  out[out.length - 1].end = finalEnd;
  return out;
}

/**
 * The same idea for a single GIF step: returns the {start, end, regions}
 * parts that lib/multipart.mjs's buildMultiPartGif() takes, so one step can
 * carry the extra regions only while the element is actually on screen
 * instead of for its whole duration.
 *
 * Returns a single part when the step never overlaps an interval, so the
 * caller can keep using the cheaper single-pass encoder in that case.
 */
export function splitStepByIntervals({ start, end, regions }, intervals, extraRegions) {
  const edges = new Set([start, end]);
  for (const [from, to] of intervals) {
    if (from > start && from < end) edges.add(from);
    if (to > start && to < end) edges.add(to);
  }

  const sorted = [...edges].sort((a, b) => a - b);
  const parts = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const from = sorted[i];
    const to = sorted[i + 1];
    const partRegions = isInside(from, intervals) ? [...regions, ...extraRegions] : regions;
    const previous = parts[parts.length - 1];
    if (previous && sameRegions(previous.regions, partRegions)) previous.end = to;
    else parts.push({ start: from, end: to, regions: partRegions });
  }
  return parts;
}
