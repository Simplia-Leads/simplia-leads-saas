// One-time editor: cuts the Telegram Loom recording into ONE continuous,
// cropped, pixelated, narrated video — the "watch it all in order, with
// audio" counterpart to the step GIFs. Same crop and the same region sets
// as edit-telegram-loom-gifs.mjs; see that file for what each box covers
// and the measured scene map.
//
// Standing rule for this series: a full video covers the ENTIRE original
// recording, start to finish, with zero gaps. Nothing is cut for being
// sensitive — sensitive things get pixelated in place.
//
// Each scene change is straddled by a short buffered window applying BOTH
// neighbours' regions, so a boundary that is off by a few tenths of a
// second cannot leave the incoming scene unredacted — the same technique
// as the Outlook/Gmail scripts (lib/scene-timeline.mjs).
//
// Run: node scripts/video/edit-telegram-full-video.mjs <path-to-source.mp4>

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
const OUT_FILE = path.join(OUT_DIR, "telegram-completo.mp4");

const sourcePath = process.argv[2];
if (!sourcePath) {
  console.error("Usage: node edit-telegram-full-video.mjs <path-to-downloaded-source.mp4>");
  process.exit(1);
}

const CROP = { w: 1920, h: 880, x: 0, y: 148 };

// Identical to edit-telegram-loom-gifs.mjs — see there for the notes.
const WIDGET_PORTAL = { x: 18, y: 118, w: 108, h: 216 };
const WIDGET_TELEGRAM = { x: 18, y: 186, w: 108, h: 232 };
const ACCOUNT_EMAIL = { x: 22, y: 732, w: 205, h: 58 };
const SITIO_WEB = { x: 498, y: 643, w: 495, h: 40 };
const BOT_TOKEN_PARTIAL = { x: 688, y: 546, w: 514, h: 38 };
const TELEGRAM_SIDEBAR = { x: 16, y: 86, w: 334, h: 790 };

const PORTAL_REGIONS = [WIDGET_PORTAL, ACCOUNT_EMAIL, SITIO_WEB];
const PORTAL_DIALOG_REGIONS = [...PORTAL_REGIONS, BOT_TOKEN_PARTIAL];
const TELEGRAM_REGIONS = [WIDGET_TELEGRAM, TELEGRAM_SIDEBAR];


// Windows in which the portal's "Conectar" dialog is actually on screen,
// measured from the recording itself with a brightness probe on the dimmed
// backdrop (scratchpad/detect_modal.mjs, 10 fps) and padded by a second on
// each side. These are NOT scene boundaries: the dialog opens and closes on
// its own schedule, and reading those moments off a contact sheet is exactly
// what published the real Chatwoot credentials uncovered at 42s of the
// WhatsApp video. The boxes below now ride these windows as well, so they
// can no longer drift apart from the dialog they exist to cover.
const MODAL_INTERVALS = [[11.8, 26.5], [76.4, 92.9]];
const DIALOG_OVERLAY = [BOT_TOKEN_PARTIAL];

const TRANSITION_BUFFER = 0.5;

const SOURCE_END = 97.75;

const segments = buildBufferedParts(
  withOverlayIntervals(
    [
    { time: 0, regions: PORTAL_REGIONS },
    { time: 13, regions: PORTAL_DIALOG_REGIONS },
    { time: 26, regions: TELEGRAM_REGIONS },
    { time: 77.5, regions: PORTAL_DIALOG_REGIONS },
    { time: 92, regions: PORTAL_REGIONS, end: SOURCE_END },
    ],
    MODAL_INTERVALS,
    DIALOG_OVERLAY
  ),
  TRANSITION_BUFFER
);

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "telegram-video-"));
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
