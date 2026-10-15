// One-time editor: cuts the Meta CAPI Loom recording into ONE continuous,
// cropped, pixelated, narrated video — the "watch it all in order, with
// audio" counterpart to the step GIFs. Reuses the exact same crop box and
// region coordinates verified against those GIFs (see
// edit-metacapi-loom-gifs.mjs for the full measurement notes).
//
// Deliberately only 2 segments, same as the GIFs: the ~185s in between (and
// most of the back half) is the presenter narrating over a Word document,
// not live footage, and one of its embedded screenshots lists several OTHER
// clients' real dataset names inside the same Meta Business account — that
// can never appear in a public guide. A "full video" that skips straight
// from segment 1 to segment 2 is the safe, honest choice here: it still
// lets the viewer watch with audio instead of a silent GIF, but never
// touches the Word-document footage at all.
//
// Run: node scripts/video/edit-metacapi-full-video.mjs <path-to-source.mp4>

import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { buildPixelateFilterComplex } from "./lib/pixelate.mjs";
import { encodeSegmentToClip, concatClips } from "./lib/clip-encode.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const OUT_DIR = path.join(REPO_ROOT, "docs", "onboarding-cliente", "guias-simples-integraciones", "assets");
const OUT_FILE = path.join(OUT_DIR, "metacapi-completo.mp4");

const sourcePath = process.argv[2];
if (!sourcePath) {
  console.error("Usage: node edit-metacapi-full-video.mjs <path-to-downloaded-source.mp4>");
  process.exit(1);
}

// --- Regions — identical to edit-metacapi-loom-gifs.mjs; see that file for ---
// --- the measurement notes and the "cover more than half" policy fix -------
const CROP_EDGE = { w: 1920, h: 930, x: 0, y: 100 };
const DATASET_ID_SIDEPANEL_PIXELATE = { x: 1675, y: 345, w: 160, h: 30 };
const DATASET_ID_LIST_PIXELATE = { x: 455, y: 150, w: 110, h: 30 };
const ALL_DATASET_ID_REGIONS = [DATASET_ID_SIDEPANEL_PIXELATE, DATASET_ID_LIST_PIXELATE];

// Same 2 segments as edit-metacapi-loom-gifs.mjs, same boundaries.
const segments = [
  { start: 0, end: 46.5, crop: CROP_EDGE, regions: ALL_DATASET_ID_REGIONS },
  { start: 234, end: 257, crop: CROP_EDGE, regions: ALL_DATASET_ID_REGIONS },
];

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "metacapi-video-"));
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
