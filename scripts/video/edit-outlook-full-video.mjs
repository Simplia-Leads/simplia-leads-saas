// One-time editor: cuts the existing Microsoft 365/Outlook Loom recording
// into ONE continuous, cropped, censored, narrated video — the "watch it
// all in order, with audio" counterpart to the step GIFs. Reuses the exact
// same crop box and region coordinates verified against those GIFs (see
// edit-outlook-loom-gifs.mjs for the full measurement notes); every
// sub-window below corresponds 1:1 to a part of one of that script's steps.
//
// Governing rule (explicit user correction): never CUT a moment just
// because something sensitive is on screen — show it and PIXELATE
// (mosaic, not a solid block) only the specific sensitive text, surgically,
// never a whole UI panel. A value the tutorial has the viewer copy/use
// (Tenant ID, Client ID, Client Secret) gets a partial reveal (first ~8
// chars visible); a value that's merely incidentally visible but never
// discussed (Object ID, Secret ID, personal names/emails in an account
// switcher or account picker) gets full pixelation, no reveal.
//
// Run once: node scripts/video/edit-outlook-full-video.mjs <path-to-source.mp4>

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
const OUT_FILE = path.join(OUT_DIR, "azure-outlook-completo.mp4");

const sourcePath = process.argv[2];
if (!sourcePath) {
  console.error("Usage: node edit-outlook-full-video.mjs <path-to-downloaded-source.mp4>");
  process.exit(1);
}

const CROP = { w: 1855, h: 785, x: 65, y: 183 };

// --- Regions — identical to edit-outlook-loom-gifs.mjs; see that file ---
// --- for the measurement notes behind every coordinate -------------------
const WIDGET_COVER = { x: 10, y: 95, w: 110, h: 200 };
const BADGE = { x: 1540, y: 0, w: 310, h: 40 };

const NAME_EMAIL = { x: 1490, y: 144, w: 360, h: 66 };
const UDLA_ROW = { x: 1440, y: 334, w: 375, h: 48 };
const JUSTIN_ROW = { x: 1440, y: 424, w: 375, h: 48 };

const CLIENTID_PRESHIFT = { x: 530, y: 489, w: 295, h: 26 };
const OBJECTID_PRESHIFT = { x: 445, y: 553, w: 390, h: 25 };
const TENANTID_PRESHIFT = { x: 530, y: 618, w: 295, h: 28 };

const CLIENTID_POSTSHIFT = { x: 545, y: 490, w: 285, h: 22 };
const OBJECTID_POSTSHIFT = { x: 455, y: 553, w: 365, h: 24 };
const TENANTID_POSTSHIFT = { x: 545, y: 619, w: 285, h: 24 };

const CLIENTID_TRANSLATE_L = { x: 160, y: 293, w: 410, h: 42 };
const CLIENTID_TRANSLATE_R = { x: 1062, y: 293, w: 410, h: 42 };
const TENANTID_TRANSLATE_L = { x: 160, y: 424, w: 410, h: 44 };
const TENANTID_TRANSLATE_R = { x: 1062, y: 424, w: 410, h: 44 };
const SECRET_TRANSLATE_L = { x: 160, y: 511, w: 500, h: 32 };
const SECRET_TRANSLATE_R = { x: 1062, y: 511, w: 500, h: 32 };

const SECRETVALUE_PARTIAL = { x: 1100, y: 675, w: 230, h: 26 };
const SECRETID_FULL = { x: 1395, y: 673, w: 350, h: 26 };

const TENANTID_SIMPLIALEADS = { x: 639, y: 293, w: 276, h: 28 };
const CLIENTID_SIMPLIALEADS = { x: 639, y: 393, w: 276, h: 26 };

const PICK_ROW1_FULL = { x: 748, y: 215, w: 420, h: 62 };
const PICK_ROW2_FULL = { x: 748, y: 328, w: 420, h: 62 };
const PICK_ROW3_FULL = { x: 748, y: 440, w: 420, h: 85 };

const CONSENT_EMAIL_FULL = { x: 648, y: 113, w: 505, h: 34 };

const OVERVIEW_POSTSHIFT_REGIONS = [WIDGET_COVER, BADGE, CLIENTID_POSTSHIFT, OBJECTID_POSTSHIFT, TENANTID_POSTSHIFT];
const TRANSLATE_CLIENTID_REGIONS = [WIDGET_COVER, CLIENTID_TRANSLATE_L, CLIENTID_TRANSLATE_R];
const TRANSLATE_BOTH_IDS_REGIONS = [
  WIDGET_COVER,
  CLIENTID_TRANSLATE_L, CLIENTID_TRANSLATE_R,
  TENANTID_TRANSLATE_L, TENANTID_TRANSLATE_R,
];
const TRANSLATE_ALL_3_REGIONS = [
  WIDGET_COVER,
  CLIENTID_TRANSLATE_L, CLIENTID_TRANSLATE_R,
  TENANTID_TRANSLATE_L, TENANTID_TRANSLATE_R,
  SECRET_TRANSLATE_L, SECRET_TRANSLATE_R,
];
const CERTS_SECRET_REGIONS = [WIDGET_COVER, BADGE, SECRETVALUE_PARTIAL, SECRETID_FULL];
const SIMPLIALEADS_REGIONS = [WIDGET_COVER, TENANTID_SIMPLIALEADS, CLIENTID_SIMPLIALEADS];

// Same buffer technique and same reason as edit-outlook-loom-gifs.mjs: a
// hand-measured scene-change timestamp can be off by a few tenths of a
// second, and during that gap the wrong (outgoing) scene's regions would
// leave the new scene's real sensitive data unredacted. Straddling every
// transition with a window that pixelates the union of both scenes' boxes
// removes that risk — see scene-timeline.mjs for the full rationale and
// the real bug this caught during verification of the GIF pipeline.
const TRANSITION_BUFFER = 0.5;

// Every window here was individually verified live (frame-by-frame where
// the source showed any sign of reflow/scrolling/tab-switching, or
// pixel-measured where legibility was at stake) before being trusted — see
// edit-outlook-loom-gifs.mjs's comments for the full notes.
//
// Standing rule (explicit user correction, 2026-10-14): a "full video" must
// cover the ENTIRE original recording, start to finish, with zero gaps —
// never skip a moment just because it looked like a safe, nothing-happening
// transition. The 5 small gaps this file used to leave (53-56, 97-100,
// 139-146, 208-215, 269-270) plus an unaccounted tail (280-285.06, the true
// end of the source) were all checked frame-by-frame and closed below with
// the same regions already proven safe for their immediate neighbors —
// none of them contained anything not already covered by those regions.
const segments = [
  { start: 0, end: 16, regions: [WIDGET_COVER] },
  { start: 16, end: 40, regions: [WIDGET_COVER] },
  ...buildBufferedParts(
    [
      { time: 40, regions: [WIDGET_COVER, BADGE] },
      { time: 44.4, regions: [WIDGET_COVER, BADGE, NAME_EMAIL, UDLA_ROW, JUSTIN_ROW] },
      { time: 48.8, regions: [WIDGET_COVER, BADGE], end: 56 },
    ],
    TRANSITION_BUFFER
  ),
  { start: 56, end: 64, regions: [WIDGET_COVER, BADGE] },
  { start: 64, end: 100, regions: [WIDGET_COVER, BADGE] },
  {
    start: 100, end: 101.3,
    regions: [WIDGET_COVER, BADGE, CLIENTID_PRESHIFT, OBJECTID_PRESHIFT, TENANTID_PRESHIFT],
  },
  ...buildBufferedParts(
    [
      { time: 101.3, regions: OVERVIEW_POSTSHIFT_REGIONS },
      { time: 107.6, regions: TRANSLATE_CLIENTID_REGIONS },
      { time: 109.9, regions: OVERVIEW_POSTSHIFT_REGIONS },
      { time: 114.6, regions: TRANSLATE_BOTH_IDS_REGIONS },
      { time: 115.7, regions: OVERVIEW_POSTSHIFT_REGIONS },
      { time: 117.6, regions: [WIDGET_COVER, BADGE], end: 120 },
    ],
    TRANSITION_BUFFER
  ),
  // See edit-outlook-loom-gifs.mjs's comment on this exact window: the
  // source video already shows the secret created/revealed/copied by the
  // time this segment ends, so it needs the same two boxes as the
  // dedicated reveal segment below, applied for the whole clip (harmless —
  // "Client secrets (0)", no row exists yet for most of it).
  { start: 120, end: 131, regions: [WIDGET_COVER, BADGE, SECRETVALUE_PARTIAL, SECRETID_FULL] },
  ...buildBufferedParts(
    [
      { time: 131, regions: CERTS_SECRET_REGIONS },
      { time: 133, regions: TRANSLATE_ALL_3_REGIONS },
      { time: 134.9, regions: CERTS_SECRET_REGIONS, end: 146 },
    ],
    TRANSITION_BUFFER
  ),
  { start: 146, end: 208, regions: [WIDGET_COVER, BADGE] },
  ...buildBufferedParts(
    [
      { time: 208, regions: [WIDGET_COVER, BADGE] },
      { time: 215, regions: [WIDGET_COVER] },
      { time: 218.8, regions: TRANSLATE_ALL_3_REGIONS },
      { time: 230.2, regions: SIMPLIALEADS_REGIONS, end: 236 },
    ],
    TRANSITION_BUFFER
  ),
  { start: 236, end: 248, regions: SIMPLIALEADS_REGIONS },
  ...buildBufferedParts(
    [
      { time: 248, regions: SIMPLIALEADS_REGIONS },
      { time: 252.3, regions: [WIDGET_COVER] },
      { time: 254.3, regions: [WIDGET_COVER, PICK_ROW1_FULL, PICK_ROW2_FULL, PICK_ROW3_FULL] },
      { time: 257.8, regions: [WIDGET_COVER] },
      { time: 258.9, regions: [WIDGET_COVER, CONSENT_EMAIL_FULL], end: 270 },
    ],
    TRANSITION_BUFFER
  ),
  { start: 270, end: 285.06, regions: [WIDGET_COVER] },
];

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "outlook-video-"));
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
