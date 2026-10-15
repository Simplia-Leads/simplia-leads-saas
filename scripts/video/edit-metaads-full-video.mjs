// One-time editor: cuts the existing Meta Ads Insights Loom recording into
// ONE continuous, cropped, pixelated, narrated video — the "watch it all in
// order, with audio" counterpart to the step GIFs. Reuses the exact same
// crop boxes and region coordinates verified against those GIFs (see
// edit-metaads-loom-gifs.mjs for the full measurement notes); every segment
// below corresponds 1:1 to one of that script's steps.
//
// Run once: node scripts/video/edit-metaads-full-video.mjs <path-to-source.mp4>

import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { buildPixelateFilterComplex } from "./lib/pixelate.mjs";
import { encodeSegmentToClip, concatClips } from "./lib/clip-encode.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const OUT_DIR = path.join(REPO_ROOT, "docs", "onboarding-cliente", "guias-simples-integraciones", "assets");
const OUT_FILE = path.join(OUT_DIR, "metaads-completo.mp4");

const sourcePath = process.argv[2];
if (!sourcePath) {
  console.error("Usage: node edit-metaads-full-video.mjs <path-to-downloaded-source.mp4>");
  process.exit(1);
}

// --- Regions — identical to edit-metaads-loom-gifs.mjs; see that file for ---
// --- the measurement notes and the two real exposure bugs found there ------
const CROP_OPERA = { w: 1850, h: 890, x: 50, y: 140 };
const CROP_EDGE = { w: 1920, h: 930, x: 0, y: 100 };

// Widened 2026-10-14 (see edit-metaads-loom-gifs.mjs for the ground-truth
// finding and the new "cover more than half" policy) — these used to reveal
// 8 of 15 digits of the real Ad Account ID. Re-measured via grid overlay on
// the full-resolution source frame (the first widening used a scaled-GIF
// measurement that read the digit block ~50px too narrow).
const ACCOUNT_ID_DETAIL_PIXELATE = { x: 1030, y: 233, w: 140, h: 32 };
const ACCOUNT_ID_DROPDOWN_PIXELATE = { x: 862, y: 312, w: 190, h: 36 };
const PERSON_JOSE_FULL = { x: 968, y: 762, w: 145, h: 30 };
const PERSON_JUSTIN_FULL = { x: 968, y: 837, w: 240, h: 30 };
// Re-measured from scratch after the Paolo-row exposure bug (see
// edit-metaads-loom-gifs.mjs) — the first measurement was 25px too high and
// too narrow.
const SYSUSER_LUKAS_FULL = { x: 503, y: 328, w: 210, h: 62 };
const SYSUSER_PAOLO_FULL = { x: 503, y: 423, w: 210, h: 62 };
// Third system-user exposure found 2026-10-14 (see edit-metaads-loom-gifs.mjs
// for the full measurement notes): the list's "Conversions API System User"
// row, plus its detail panel repeating the same numeric ID.
const SYSUSER_CONVERSIONS_API_LIST_FULL = { x: 493, y: 248, w: 390, h: 58 };
const SYSUSER_CONVERSIONS_API_DETAIL_FULL = { x: 920, y: 210, w: 360, h: 70 };
// A THIRD occurrence found during a broader spot-check across step2 (see
// edit-metaads-loom-gifs.mjs): the "Ad accounts" page's "People with full
// control" list names it again, right above the Jose/Justin rows.
const SYSUSER_CONVERSIONS_API_PEOPLE_ROW_FULL = { x: 895, y: 678, w: 420, h: 86 };

const ALL_EDGE_REGIONS = [
  ACCOUNT_ID_DETAIL_PIXELATE,
  PERSON_JOSE_FULL,
  PERSON_JUSTIN_FULL,
  ACCOUNT_ID_DROPDOWN_PIXELATE,
  SYSUSER_LUKAS_FULL,
  SYSUSER_PAOLO_FULL,
  SYSUSER_CONVERSIONS_API_LIST_FULL,
  SYSUSER_CONVERSIONS_API_DETAIL_FULL,
  SYSUSER_CONVERSIONS_API_PEOPLE_ROW_FULL,
];

// Same 7 segments as edit-metaads-loom-gifs.mjs, same boundaries (found via
// a 0.25s-resolution Opera/Edge color-signature scan across the whole
// video, not a visual guess) and same defensive-union redaction policy —
// see that file's header comment for the full rationale.
const segments = [
  { start: 0, end: 22.5, crop: CROP_OPERA, regions: [] },
  { start: 22.5, end: 107.4, crop: CROP_EDGE, regions: ALL_EDGE_REGIONS },
  { start: 107.4, end: 119.9, crop: CROP_OPERA, regions: [] },
  { start: 119.9, end: 123.4, crop: CROP_EDGE, regions: ALL_EDGE_REGIONS },
  { start: 123.4, end: 126.4, crop: CROP_OPERA, regions: [] },
  { start: 126.4, end: 204.9, crop: CROP_EDGE, regions: ALL_EDGE_REGIONS },
  { start: 204.9, end: 236, crop: CROP_OPERA, regions: [] },
];

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "metaads-video-"));
const clipPaths = [];

segments.forEach((seg, i) => {
  const filterComplex = buildPixelateFilterComplex({ crop: seg.crop, regions: seg.regions });
  const outPath = path.join(tmpDir, `seg-${String(i).padStart(2, "0")}.mp4`);
  console.log(`-> segment ${i}: ${seg.start}s-${seg.end}s (${(seg.end - seg.start).toFixed(1)}s, ${seg.regions.length} region(s))`);
  encodeSegmentToClip({ sourcePath, outPath, start: seg.start, end: seg.end, filterComplex });
  clipPaths.push(outPath);
});

const totalDuration = segments.reduce((sum, s) => sum + (s.end - s.start), 0);
console.log(`\nConcatenating ${clipPaths.length} segments (~${totalDuration.toFixed(1)}s total)...`);
concatClips(clipPaths, OUT_FILE, path.join(tmpDir, "list.txt"));

const sizeMB = (fs.statSync(OUT_FILE).size / (1024 * 1024)).toFixed(2);
console.log(`Done. ${OUT_FILE} (${sizeMB} MB)`);

fs.rmSync(tmpDir, { recursive: true, force: true });
