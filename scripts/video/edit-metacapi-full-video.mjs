// One-time editor: cuts the Meta CAPI Loom recording into ONE continuous,
// cropped, pixelated, narrated video — the "watch it all in order, with
// audio" counterpart to the step GIFs.
//
// Standing rule (explicit user correction, 2026-10-14): a "full video" must
// cover the ENTIRE original recording, start to finish, with zero gaps —
// never skip a segment just because part of it isn't a live UI
// walkthrough. The first version of this script only cut the two genuinely
// live segments (~70s of the 298s source) and left out the ~228s of
// narration over "Future_2_Meta_CAPI_Email_Events_Guia.docx" entirely.
// That reasoning was wrong: the fix for "this segment shows something
// sensitive" is to PIXELATE the specific sensitive text, never to delete
// the segment.
//
// A full re-scan of the whole 0-298s recording (not just the two live
// segments) found FOUR distinct sensitive exposures inside the Word
// document's own embedded screenshots, on top of the Ad Account ID
// dropdown exposure already fixed in edit-metacapi-loom-gifs.mjs:
//   - "Imagen 1" (~47-50s): the Datasets Overview screenshot lists several
//     OTHER clients' real dataset names ("ChatwootPOINT", "MyApp", etc.)
//     plus the real App ID — full cover of the whole embedded image.
//   - "Imagen 14" (~219-233s): the Test Events screenshot's dataset-list
//     sidebar repeats the same other-clients' list — full cover of just
//     that list panel (the right-hand "Test events" UI is generic/safe).
//   - "Imagen 15" (~258.5-261s, section 13 "Construcción del request..."):
//     a Postman screenshot's URL bar shows a REAL access_token value in
//     plaintext, not just an ID — full cover of the whole URL bar line.
//   - Section 16 screenshot (~260-263s): repeats our OWN Dataset ID (not
//     another client's) in two spots — partial reveal, same policy as the
//     Dataset ID everywhere else in this guide.
//
// The back third of the recording (257-295s) rapidly alternates between
// the live Datasets Overview page and brief Word-doc dips showing only
// safe placeholder text ("Se necesita: dataset_id: access_token: ...") —
// rather than chase every toggle's exact boundary, the full region set
// (live-page regions + the two tail-specific covers) is applied across the
// whole 257-295s window; harmless over-redaction of a few words of
// placeholder text is an acceptable trade for not having to pinpoint every
// sub-second toggle, the same "defensive union" principle used throughout
// this series.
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

// --- Regions — the first three are identical to edit-metacapi-loom-gifs.mjs ---
const CROP_EDGE = { w: 1920, h: 930, x: 0, y: 100 };
const DATASET_ID_SIDEPANEL_PIXELATE = { x: 1675, y: 345, w: 160, h: 30 };
const DATASET_ID_LIST_PIXELATE = { x: 455, y: 150, w: 110, h: 30 };
const ADACCOUNT_DROPDOWN_PIXELATE = { x: 1745, y: 265, w: 140, h: 30 };
// Second real exposure found live 2026-10-15 (user screenshot at 0:15 in
// this exact file): the same dropdown opens on the "Campaigns" page (Ads
// Manager, before navigating to Datasets) at a different on-screen
// position than the Datasets-page dropdown above — measured separately.
const ADACCOUNT_DROPDOWN_CAMPAIGNS_PIXELATE = { x: 848, y: 316, w: 190, h: 34 };
const ALL_DATASET_ID_REGIONS = [
  DATASET_ID_SIDEPANEL_PIXELATE,
  DATASET_ID_LIST_PIXELATE,
  ADACCOUNT_DROPDOWN_PIXELATE,
  ADACCOUNT_DROPDOWN_CAMPAIGNS_PIXELATE,
];

// New regions, specific to the Word-document segment — measured directly
// against CROP_EDGE-relative full-resolution frames (see this script's
// header comment for what each one covers and why).
const IMAGEN1_FULL_COVER = { x: 465, y: 155, w: 970, h: 450 };
const IMAGEN14_LIST_COVER = { x: 365, y: 290, w: 355, h: 390 };
// Full cover, not partial reveal — this line contains a real bearer token,
// not just an identifier the tutorial has the viewer copy.
const IMAGEN15_URLBAR_COVER = { x: 430, y: 220, w: 1100, h: 40 };
// Our own Dataset ID, repeated twice on this one screenshot (sidebar +
// list row) — partial reveal, same policy as every other Dataset ID
// occurrence in this guide.
const SECTION16_SIDEPANEL_PARTIAL = { x: 1500, y: 615, w: 100, h: 28 };
const SECTION16_LIST_PARTIAL = { x: 575, y: 483, w: 160, h: 26 };

const segments = [
  // 0-46.5s: live Datasets Overview (same as GIF step1).
  { start: 0, end: 46.5, regions: ALL_DATASET_ID_REGIONS },
  // 46.5-50s: Word doc opens directly into "Imagen 1" — full cover.
  { start: 46.5, end: 50, regions: [IMAGEN1_FULL_COVER] },
  // 50-219s: Word doc narration, verified safe at ~5-10s resolution across
  // this whole span (generic setup/dialog/API-reference screenshots, no
  // account-specific data).
  { start: 50, end: 219, regions: [] },
  // 219-233s: "Imagen 14" — cover just the sensitive list panel.
  { start: 219, end: 233, regions: [IMAGEN14_LIST_COVER] },
  // 233-234s: brief safe transition back to live.
  { start: 233, end: 234, regions: [] },
  // 234-257s: live Datasets Overview + account dropdown (same as GIF step2).
  { start: 234, end: 257, regions: ALL_DATASET_ID_REGIONS },
  // 257-295s: rapid live/Word-doc alternation — defensive union of every
  // region relevant to this whole span (see header comment).
  {
    start: 257, end: 295,
    regions: [...ALL_DATASET_ID_REGIONS, IMAGEN15_URLBAR_COVER, SECTION16_SIDEPANEL_PARTIAL, SECTION16_LIST_PARTIAL],
  },
  // 295-298.05s: recording's own closing gradient screen, same as the
  // opening — nothing on screen, safe.
  { start: 295, end: 298.05, regions: [] },
];

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "metacapi-video-"));
const clipPaths = [];

segments.forEach((seg, i) => {
  const filterComplex = buildPixelateFilterComplex({ crop: CROP_EDGE, regions: seg.regions });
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
