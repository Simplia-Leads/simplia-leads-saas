// One-time editor: cuts the WhatsApp Loom recording into ONE continuous,
// cropped, pixelated, narrated video — the "watch it all in order, with
// audio" counterpart to the step GIFs. Same crop and the same region sets
// as edit-whatsapp-loom-gifs.mjs; see that file for what each box covers,
// the measured scene map, and the full-vs-partial rule for the numbers.
//
// Standing rule for this series: a full video covers the ENTIRE original
// recording, start to finish, with zero gaps. Nothing is cut for being
// sensitive — sensitive things get pixelated in place.
//
// Each scene change is straddled by a short buffered window applying BOTH
// neighbours' regions, so a boundary off by a few tenths of a second
// cannot leave the incoming scene unredacted (lib/scene-timeline.mjs).
// That matters more here than anywhere else in the series: Meta's popup
// changes screen several times, and each screen puts something different
// in the same place.
//
// The regions are deliberately duplicated from the GIF script rather than
// imported: that module runs its generation loop at import time.
//
// Run: node scripts/video/edit-whatsapp-full-video.mjs <path-to-source.mp4>

import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { buildPixelateFilterComplex } from "./lib/pixelate.mjs";
import { encodeSegmentToClip, concatClips } from "./lib/clip-encode.mjs";
import { buildBufferedParts } from "./lib/scene-timeline.mjs";
import { withOverlayIntervals } from "./lib/overlay-intervals.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const OUT_DIR = path.join(REPO_ROOT, "docs", "onboarding-cliente", "guias-simples-integraciones", "assets");
const OUT_FILE = path.join(OUT_DIR, "whatsapp-completo.mp4");

const sourcePath = process.argv[2];
if (!sourcePath) {
  console.error("Usage: node edit-whatsapp-full-video.mjs <path-to-downloaded-source.mp4>");
  process.exit(1);
}

const CROP = { w: 1920, h: 880, x: 0, y: 148 };

// Identical to edit-whatsapp-loom-gifs.mjs — see there for the notes.
const PORTAL_ACCOUNT = { x: 20, y: 752, w: 316, h: 32 };
const EARLY_NUMBER_1 = { x: 524, y: 652, w: 156, h: 34 };
const EARLY_NUMBER_2 = { x: 681, y: 750, w: 150, h: 34 };
const LATE_NUMBER_1 = { x: 532, y: 530, w: 148, h: 34 };
const LATE_NUMBER_2 = { x: 681, y: 626, w: 148, h: 34 };
const LATE_PORTFOLIO_NAME = { x: 532, y: 722, w: 180, h: 34 };
const LATE_NUMBER_3_PARTIAL = { x: 776, y: 722, w: 92, h: 34 };
const DIALOG_EMAIL = { x: 728, y: 412, w: 300, h: 36 };
const DIALOG_PASSWORD = { x: 706, y: 516, w: 114, h: 34 };
const CHATWOOT_BOTTOM = { x: 0, y: 820, w: 700, h: 60 };
const SESSION_ID = { x: 676, y: 800, w: 386, h: 28 };
const NUMBER_LIST = { x: 688, y: 412, w: 464, h: 208 };
const PORTFOLIO_1 = { x: 788, y: 230, w: 94, h: 30 };
const PORTFOLIO_2 = { x: 788, y: 320, w: 94, h: 30 };
const CONNECTED_ASSET = { x: 728, y: 518, w: 206, h: 30 };
const CONV_HEADER = { x: 494, y: 22, w: 196, h: 32 };

const PORTAL_EARLY = [PORTAL_ACCOUNT, EARLY_NUMBER_1, EARLY_NUMBER_2];
const PORTAL_EARLY_DIALOG = [...PORTAL_EARLY, DIALOG_EMAIL, DIALOG_PASSWORD];
const PORTAL_LATE = [
  PORTAL_ACCOUNT,
  LATE_NUMBER_1,
  LATE_NUMBER_2,
  LATE_PORTFOLIO_NAME,
  LATE_NUMBER_3_PARTIAL,
];
const PORTAL_LATE_DIALOG = [...PORTAL_LATE, DIALOG_EMAIL, DIALOG_PASSWORD];
const CHATWOOT = [CHATWOOT_BOTTOM];
const META_INTRO = [CHATWOOT_BOTTOM, SESSION_ID];
const META_NUMBERS = [CHATWOOT_BOTTOM, SESSION_ID, NUMBER_LIST];
const META_ASSETS = [CHATWOOT_BOTTOM, SESSION_ID, PORTFOLIO_1, PORTFOLIO_2];
const META_CONNECTED = [CHATWOOT_BOTTOM, CONNECTED_ASSET];
const CONVERSATION = [CHATWOOT_BOTTOM, CONV_HEADER];


// Windows in which the portal's "Conectar" dialog is actually on screen,
// measured from the recording itself with a brightness probe on the dimmed
// backdrop (scratchpad/detect_modal.mjs, 10 fps) and padded by a second on
// each side. These are NOT scene boundaries: the dialog opens and closes on
// its own schedule, and reading those moments off a contact sheet is exactly
// what published the real Chatwoot credentials uncovered at 42s of the
// WhatsApp video. The boxes below now ride these windows as well, so they
// can no longer drift apart from the dialog they exist to cover.
const MODAL_INTERVALS = [[6.7, 24.1], [36, 43.3], [171.7, 176.8]];
const DIALOG_OVERLAY = [DIALOG_EMAIL, DIALOG_PASSWORD];

const TRANSITION_BUFFER = 0.5;

// Real duration of the source, read with ffprobe — not the Loom page's
// rounded label.
const SOURCE_END = 184.85;

const segments = buildBufferedParts(
  withOverlayIntervals(
    [
    { time: 0, regions: PORTAL_EARLY },
    { time: 24, regions: CHATWOOT },
    { time: 37, regions: PORTAL_EARLY_DIALOG },
    { time: 41, regions: CHATWOOT },
    { time: 50, regions: META_INTRO },
    { time: 70, regions: META_NUMBERS },
    { time: 96, regions: META_ASSETS },
    { time: 112, regions: META_CONNECTED },
    { time: 150, regions: CHATWOOT },
    { time: 162, regions: CONVERSATION },
    { time: 174, regions: PORTAL_LATE_DIALOG },
    { time: 177, regions: PORTAL_LATE, end: SOURCE_END },
    ],
    MODAL_INTERVALS,
    DIALOG_OVERLAY
  ),
  TRANSITION_BUFFER
);

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "whatsapp-video-"));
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
