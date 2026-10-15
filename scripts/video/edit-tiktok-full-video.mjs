// One-time editor: cuts the TikTok Loom recording into ONE continuous,
// cropped, pixelated, narrated video — the "watch it all in order, with
// audio" counterpart to the step GIFs. Same crop and the same region sets
// as edit-tiktok-loom-gifs.mjs; see that file for what each box covers
// and the measured scene map.
//
// Standing rule for this series: a full video covers the ENTIRE original
// recording, start to finish, with zero gaps. Nothing is cut for being
// sensitive — sensitive things get pixelated in place.
//
// Each scene change is straddled by a short buffered window applying BOTH
// neighbours' regions, so a boundary off by a few tenths of a second
// cannot leave the incoming scene unredacted (lib/scene-timeline.mjs).
//
// The regions are deliberately duplicated from the GIF script rather than
// imported: that module runs its generation loop at import time.
//
// Run: node scripts/video/edit-tiktok-full-video.mjs <path-to-source.mp4>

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
const OUT_FILE = path.join(OUT_DIR, "tiktok-completo.mp4");

const sourcePath = process.argv[2];
if (!sourcePath) {
  console.error("Usage: node edit-tiktok-full-video.mjs <path-to-downloaded-source.mp4>");
  process.exit(1);
}

const CROP = { w: 1920, h: 880, x: 0, y: 148 };

// Identical to edit-tiktok-loom-gifs.mjs — see there for the notes.
const PORTAL_ACCOUNT = { x: 20, y: 752, w: 316, h: 32 };
const IG_HANDLE = { x: 450, y: 510, w: 184, h: 34 };
const DIALOG_EMAIL = { x: 728, y: 412, w: 300, h: 36 };
const DIALOG_PASSWORD = { x: 706, y: 516, w: 114, h: 34 };
const CHATWOOT_BOTTOM = { x: 0, y: 820, w: 700, h: 60 };
const CONV_CHANNELS = { x: 36, y: 424, w: 352, h: 290 };
const CONV_LIST_ITEM = { x: 412, y: 120, w: 330, h: 58 };
const CONV_HEADER = { x: 926, y: 6, w: 330, h: 46 };
const CONV_CONTACT = { x: 1484, y: 76, w: 326, h: 112 };

const PORTAL = [PORTAL_ACCOUNT, IG_HANDLE];
const PORTAL_DIALOG = [...PORTAL, DIALOG_EMAIL, DIALOG_PASSWORD];
const CHATWOOT = [CHATWOOT_BOTTOM];
const CONVERSATION = [CHATWOOT_BOTTOM, CONV_CHANNELS, CONV_LIST_ITEM, CONV_HEADER, CONV_CONTACT];


// Windows in which the portal's "Conectar" dialog is actually on screen,
// measured from the recording itself with a brightness probe on the dimmed
// backdrop (scratchpad/detect_modal.mjs, 10 fps) and padded by a second on
// each side. These are NOT scene boundaries: the dialog opens and closes on
// its own schedule, and reading those moments off a contact sheet is exactly
// what published the real Chatwoot credentials uncovered at 42s of the
// WhatsApp video. The boxes below now ride these windows as well, so they
// can no longer drift apart from the dialog they exist to cover.
const MODAL_INTERVALS = [[6.4, 11.2], [16.4, 25.3], [73.1, 78.1]];
const DIALOG_OVERLAY = [DIALOG_EMAIL, DIALOG_PASSWORD];

const TRANSITION_BUFFER = 0.5;

// Real duration of the source, read with ffprobe — not the Loom page's
// rounded label.
const SOURCE_END = 97.37;

const segments = buildBufferedParts(
  withOverlayIntervals(
    [
    { time: 0, regions: PORTAL },
    { time: 10, regions: CHATWOOT },
    { time: 17, regions: PORTAL_DIALOG },
    { time: 24, regions: CHATWOOT },
    { time: 69, regions: CONVERSATION },
    { time: 74, regions: PORTAL_DIALOG },
    { time: 77, regions: PORTAL },
    { time: 82, regions: CONVERSATION, end: SOURCE_END },
    ],
    MODAL_INTERVALS,
    DIALOG_OVERLAY
  ),
  TRANSITION_BUFFER
);

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tiktok-video-"));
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
