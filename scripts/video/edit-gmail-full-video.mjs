// One-time editor: cuts the existing Google Calendar/Gmail Loom recording
// into ONE continuous, cropped, pixelated, narrated video — the "watch it
// all in order, with audio" counterpart to the step GIFs. Reuses the exact
// same crop box and region coordinates verified against those GIFs (see
// edit-gmail-loom-gifs.mjs for the full measurement notes); every
// sub-window below corresponds 1:1 to a part of one of that script's steps.
//
// Run once: node scripts/video/edit-gmail-full-video.mjs <path-to-source.mp4>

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
const OUT_FILE = path.join(OUT_DIR, "gcal-gmail-completo.mp4");

const sourcePath = process.argv[2];
if (!sourcePath) {
  console.error("Usage: node edit-gmail-full-video.mjs <path-to-downloaded-source.mp4>");
  process.exit(1);
}

const CROP = { w: 1855, h: 785, x: 65, y: 183 };

// --- Regions — identical to edit-gmail-loom-gifs.mjs; see that file for ---
// --- the measurement notes behind every coordinate -------------------------
const ACCOUNT_TOOLTIP_FULL = { x: 1420, y: 78, w: 405, h: 50 };
const CONTACT_EMAIL_FULL = { x: 425, y: 460, w: 410, h: 35 };

const OAUTH_MODAL_L2_PIXELATE = { x: 875, y: 421, w: 335, h: 21 };
const OAUTH_MODAL_L3_PIXELATE = { x: 875, y: 448, w: 335, h: 18 };
const DETAIL_BREADCRUMB_PIXELATE = { x: 538, y: 84, w: 550, h: 20 };
const DETAIL_PANEL_L2_PIXELATE = { x: 1425, y: 319, w: 360, h: 21 };
const DETAIL_PANEL_L3_PIXELATE = { x: 1425, y: 346, w: 360, h: 20 };
const LIST_ID_PIXELATE = { x: 1474, y: 312, w: 100, h: 20 };
// See edit-gmail-loom-gifs.mjs's comment on this constant: the SimpliaLeads
// field reflows mid-window (~110px vertical shift) and a narrow box
// measured against only the early layout left the real Client ID fully
// exposed once the page reflowed — this generous full-cover box spans both
// layout states.
const SIMPLIALEADS_CLIENTID_FULL = { x: 560, y: 425, w: 715, h: 155 };

// See edit-gmail-loom-gifs.mjs's comment on this constant: the account
// list scrolls (12 accounts, taller than the viewport) and one email ran
// wider than the old box — extended to the full crop height and width.
const PICK_ACCOUNT_FULL = { x: 980, y: 0, w: 440, h: 785 };

const UNVERIFIED_EMAIL_1 = { x: 546, y: 343, w: 386, h: 22 };
const UNVERIFIED_EMAIL_2 = { x: 546, y: 565, w: 386, h: 22 };

const ACCOUNT_IDENTITY_FULL = { x: 322, y: 366, w: 220, h: 20 };
const DEV_EMAIL_ORANGE_FULL = { x: 1005, y: 287, w: 385, h: 22 };

const OAUTH_ID_REGIONS = [OAUTH_MODAL_L2_PIXELATE, OAUTH_MODAL_L3_PIXELATE];
const DETAIL_ID_REGIONS = [DETAIL_BREADCRUMB_PIXELATE, DETAIL_PANEL_L2_PIXELATE, DETAIL_PANEL_L3_PIXELATE];
const LIST_ID_REGIONS = [LIST_ID_PIXELATE];

// Same buffer technique and same reason as edit-outlook-full-video.mjs: a
// hand-measured scene-change timestamp can be off by a few tenths of a
// second, and during that gap the wrong (outgoing) scene's regions would
// leave the new scene's real sensitive data unredacted. See
// scene-timeline.mjs for the full rationale.
const TRANSITION_BUFFER = 0.5;

// Every window here was individually verified live (frame-by-frame where
// the source showed any sign of a scene change, or pixel-measured where
// legibility was at stake) before being trusted — see
// edit-gmail-loom-gifs.mjs's comments for the full notes. Gaps between
// entries are brief, confirmed-non-sensitive transitions deliberately left
// as plain cuts (no regions needed on either side), not cuts of anything
// sensitive.
const segments = [
  { start: 0, end: 16, regions: [] },
  ...buildBufferedParts(
    [
      { time: 16, regions: [] },
      { time: 19.3, regions: [ACCOUNT_TOOLTIP_FULL] },
      { time: 25.5, regions: [], end: 28 },
    ],
    TRANSITION_BUFFER
  ),
  { start: 28, end: 54, regions: [] },
  ...buildBufferedParts(
    [
      { time: 54, regions: [] },
      { time: 96, regions: [CONTACT_EMAIL_FULL], end: 99 },
    ],
    TRANSITION_BUFFER
  ),
  // Real exposure bug found verifying the GIF pipeline: the OAuth-created
  // modal actually appears ~3s before the assumed 140s boundary, left
  // fully unredacted in the prior segment's tail (which defines no
  // regions). Both boundaries moved to the verified-safe 136.5.
  { start: 99, end: 136.5, regions: [] },
  // Real sequencing bug caught verifying the GIF pipeline: the actual
  // order is modal -> brief form view -> list page -> detail page ->
  // browser-tab glitch (no redaction needed) -> detail page again -> list
  // page again -> Público — see edit-gmail-loom-gifs.mjs's comment on this
  // exact step for the full verification notes.
  ...buildBufferedParts(
    [
      { time: 136.5, regions: OAUTH_ID_REGIONS },
      { time: 145, regions: [] },
      { time: 147, regions: LIST_ID_REGIONS },
      { time: 153, regions: DETAIL_ID_REGIONS },
      { time: 156, regions: [] },
      { time: 158.5, regions: DETAIL_ID_REGIONS },
      { time: 161.3, regions: LIST_ID_REGIONS, end: 164 },
    ],
    TRANSITION_BUFFER
  ),
  { start: 164, end: 190, regions: [] },
  // Real exposure bug found TWICE verifying the GIF pipeline's own tail
  // frames — see edit-gmail-loom-gifs.mjs's full comment on this exact
  // pair of steps. Moved well earlier than either assumed boundary (210,
  // then 209.4), to 207.0, solidly inside the confirmed-clean tab-switch
  // blip, since the GIF encode's actual cut point didn't line up with
  // direct source.mp4 scans at the same nominal timestamp.
  { start: 190, end: 207, regions: [] },
  // Real exposure bugs found verifying the GIF pipeline's own frames (full
  // decode, not spot samples) — see edit-gmail-loom-gifs.mjs's full
  // comment on this exact pair of steps: the account-picker screen was
  // already rendered by ~222.5s, AND step10's own first ~1s+ still showed
  // the SimpliaLeads form with a third, previously-unseen exposed Client
  // ID. Same defensive-union fix as the step10/step11 pair below: both
  // region sets applied to both segments' entire duration.
  { start: 207, end: 222, regions: [SIMPLIALEADS_CLIENTID_FULL, PICK_ACCOUNT_FULL, UNVERIFIED_EMAIL_1, UNVERIFIED_EMAIL_2] },
  // Real boundary bug found verifying the GIF pipeline: the unverified-app
  // warning screen actually starts ~1.3s before the assumed 238s split —
  // see edit-gmail-loom-gifs.mjs's comment on this exact pair of steps.
  // Both region sets applied to both segments (safe no-op wherever a
  // region doesn't apply to that page) instead of chasing the exact frame.
  // Start also moved 223 -> 222 to absorb the step9/step10 transition.
  { start: 222, end: 238, regions: [PICK_ACCOUNT_FULL, UNVERIFIED_EMAIL_1, UNVERIFIED_EMAIL_2, SIMPLIALEADS_CLIENTID_FULL] },
  { start: 238, end: 248, regions: [UNVERIFIED_EMAIL_1, UNVERIFIED_EMAIL_2, PICK_ACCOUNT_FULL] },
  ...buildBufferedParts(
    [
      { time: 248, regions: [ACCOUNT_IDENTITY_FULL, DEV_EMAIL_ORANGE_FULL] },
      { time: 254, regions: [], end: 266 },
    ],
    TRANSITION_BUFFER
  ),
  // Standing rule (explicit user correction, 2026-10-14): a "full video"
  // must cover the ENTIRE original recording, not stop short of it. This
  // file's segments used to end at 266s, but the real source runs to
  // 271.02s — the missing ~5s tail was checked frame-by-frame (the
  // onboarding wizard's "Activa tu dashboard" screen, all placeholder/
  // generic text, no real sensitive value) and needs no redaction.
  { start: 266, end: 271.02, regions: [] },
];

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gcal-video-"));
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
