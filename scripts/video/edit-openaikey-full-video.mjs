// One-time editor: cuts the "API key de OpenAI" Loom recording into ONE
// continuous, cropped, pixelated, narrated video — the "watch it all in
// order, with audio" counterpart to the step GIFs. Same crop and the same
// region sets as edit-openaikey-loom-gifs.mjs; see that file for what each
// box covers and the measured scene map.
//
// Standing rule for this series: a full video covers the ENTIRE original
// recording, start to finish, with zero gaps. Nothing is cut for being
// sensitive — sensitive things get pixelated in place.
//
// Each scene change is straddled by a short buffered window applying BOTH
// neighbours' regions, so a boundary off by a few tenths of a second
// cannot leave the incoming scene unredacted (lib/scene-timeline.mjs).
// That matters more here than in any other guide in the series: this
// recording changes screen eleven times, and several of those screens put
// something different in the same place.
//
// The regions are deliberately duplicated from the GIF script rather than
// imported: that module runs its generation loop at import time.
//
// Run: node scripts/video/edit-openaikey-full-video.mjs <path-to-source.mp4>

import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { buildPixelateFilterComplex } from "./lib/pixelate.mjs";
import { encodeSegmentToClip, concatClips } from "./lib/clip-encode.mjs";
import { buildBufferedParts } from "./lib/scene-timeline.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const OUT_DIR = path.join(REPO_ROOT, "docs", "onboarding-cliente", "guias-simples-integraciones", "assets");
const OUT_FILE = path.join(OUT_DIR, "openaikey-completo.mp4");

const sourcePath = process.argv[2];
if (!sourcePath) {
  console.error("Usage: node edit-openaikey-full-video.mjs <path-to-downloaded-source.mp4>");
  process.exit(1);
}

const CROP = { w: 1860, h: 952, x: 60, y: 66 };

// Identical to edit-openaikey-loom-gifs.mjs — see there for the notes.
const BOOKMARKS = { x: 0, y: 44, w: 1860, h: 54 };
const AVATAR = { x: 1660, y: 2, w: 52, h: 48 };
const ORG = { x: 8, y: 856, w: 208, h: 96 };
const PROJ_TABLE = { x: 416, y: 386, w: 680, h: 566 };
// Tall on purpose: the auto-reload dialog grows and shrinks as its options
// are toggled, so the payment row sits at y≈756 at one moment and y≈892 at
// another. See edit-openaikey-loom-gifs.mjs for the full note.
const VISA = { x: 1084, y: 612, w: 184, h: 340 };
const APIKEY_FULL = { x: 416, y: 274, w: 1052, h: 678 };
const BAND_LEFT = { x: 416, y: 274, w: 186, h: 678 };
// Reaches past the dialog's right edge on purpose — see the GIF script.
const BAND_RIGHT = { x: 1230, y: 274, w: 240, h: 678 };
const BOTTOM_HIGH = { x: 416, y: 804, w: 1052, h: 148 };
const BOTTOM_LOW = { x: 416, y: 750, w: 1052, h: 202 };
const DROPDOWN = { x: 652, y: 202, w: 338, h: 394 };
const KEY_VALUE = { x: 626, y: 516, w: 486, h: 72 };

const BASE = [BOOKMARKS, AVATAR];
const PLATFORM = [...BASE, ORG];
const PROJECTS = [...PLATFORM, PROJ_TABLE];
const BILLING = [...PLATFORM, VISA];
const NEW_PROJECT = [...PLATFORM, BAND_LEFT, BOTTOM_LOW];
const KEYS_TABLE = [...PLATFORM, APIKEY_FULL];
const KEYS_DIALOG = [...PLATFORM, BAND_LEFT, BAND_RIGHT, BOTTOM_HIGH];
const KEYS_DROPDOWN = [...KEYS_DIALOG, DROPDOWN];
const KEYS_REVEALED = [...KEYS_DIALOG, KEY_VALUE];

const TRANSITION_BUFFER = 0.5;

// Real duration of the source, read with ffprobe — not the Loom page's
// rounded label.
const SOURCE_END = 154.09;

const segments = buildBufferedParts(
  [
    { time: 0, regions: BASE },
    { time: 41, regions: PROJECTS },
    // No card is on screen on the billing page itself; it appears only while
    // the auto-reload dialog is open (~59 to ~97.5), which is the only
    // stretch that needs the large card box.
    { time: 47, regions: PLATFORM },
    { time: 59, regions: BILLING },
    { time: 97.5, regions: PLATFORM },
    { time: 99, regions: PROJECTS },
    { time: 101, regions: NEW_PROJECT },
    { time: 110, regions: PROJECTS },
    // The API-keys table is on screen bare from ~112 to ~116.5, and the
    // dialog only opens at ~117 — an earlier guess of 115.5 left the table
    // readable for a second behind nothing but the bands.
    { time: 112, regions: KEYS_TABLE },
    { time: 117, regions: KEYS_DIALOG },
    { time: 126.5, regions: KEYS_DROPDOWN },
    { time: 131.5, regions: KEYS_DIALOG },
    { time: 137, regions: KEYS_REVEALED },
    { time: 151.5, regions: KEYS_TABLE, end: SOURCE_END },
  ],
  TRANSITION_BUFFER
);

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "openaikey-video-"));
const clipPaths = [];

segments.forEach((seg, i) => {
  const filterComplex = buildPixelateFilterComplex({ crop: CROP, regions: seg.regions });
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
