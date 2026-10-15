// One-time editor: cuts the Meta Ads Insights Loom recording into step GIFs,
// cropped and pixel-censored. Two DIFFERENT browser windows alternate in this
// recording (Opera, for the SimpliaLeads app itself — with its own bookmarks
// bar and a floating Loom recorder widget — and a plain Edge window for Meta
// Business Suite/Ads Manager, with no bookmarks bar), so two distinct CROP
// boxes are used, picked per step by which window that step shows. Measured
// and verified against real frames (see the session notes in the README
// changelog, not duplicated here).
//
// Run: node scripts/video/edit-metaads-loom-gifs.mjs <path-to-source.mp4>

import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { encodeSegmentToGif } from "./lib/gif-encode.mjs";
import { buildPixelateFilterComplex } from "./lib/pixelate.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const OUT_DIR = path.join(REPO_ROOT, "docs", "onboarding-cliente", "guias-simples-integraciones", "assets");

const sourcePath = process.argv[2];
if (!sourcePath) {
  console.error("Usage: node edit-metaads-loom-gifs.mjs <path-to-downloaded-source.mp4>");
  process.exit(1);
}

// --- Crop boxes — real browser chrome differs between the two windows ---
// Opera (SimpliaLeads app): tabs + toolbar + bookmarks bar ≈140px, no window
// controls drawn separately (Opera merges them into the tab row).
const CROP_OPERA = { w: 1850, h: 890, x: 50, y: 140 };
// Edge (Meta Business Suite / Ads Manager): tabs + address bar only, no
// bookmarks bar — content starts higher.
const CROP_EDGE = { w: 1920, h: 930, x: 0, y: 100 };

// --- Regions (Edge-crop-relative; the Opera segments never show any real
// sensitive value — the SimpliaLeads dialog stays empty/placeholder/masked
// dots for its entire appearance in this recording, verified frame-by-frame,
// so no Opera-side region is needed at all) ---

// The real Ad Account ID (972437795379273) is the one identifier this
// tutorial explicitly reads aloud and has the viewer copy — partial reveal,
// same policy as Outlook/Gmail's Client ID. Two distinct on-screen spots
// show it at different coordinates (different pages), each measured
// separately via pixel scan.
//
// Standing policy change (found live 2026-10-14): a ground-truth check at
// the exact timestamp (1:39-1:42, "SimpliaRedes" ad-account picker) showed
// "Ad account ID: 97243779" — 8 of 15 digits, more than half — visible
// before the pixel box began. From now on every partial-reveal box must
// cover MORE than half the value, not "about half".
//
// A grid-overlay re-measurement on the full-resolution source frame (not
// the scaled-down GIF output, which gave a misleadingly narrow reading the
// first time) found the real digit block ("972437795379273") spans
// x≈850-1013 at full CROP_EDGE resolution — about 50px wider than first
// estimated. Widened generously past both ends of that real span so only
// ~4-5 of 15 digits ("97243") stay visible.
const ACCOUNT_ID_DETAIL_PIXELATE = { x: 1030, y: 233, w: 140, h: 32 };
const ACCOUNT_ID_DROPDOWN_PIXELATE = { x: 862, y: 312, w: 190, h: 36 };

// Personal names of real team members, never discussed in the narration —
// full cover, same policy as Gmail's account-picker names.
const PERSON_JOSE_FULL = { x: 968, y: 762, w: 145, h: 30 };
const PERSON_JUSTIN_FULL = { x: 968, y: 837, w: 240, h: 30 };
// Real exposure bug found verifying the generated GIF (not the plan): the
// first measurement of Paolo's row was simply wrong — 25px too high and
// too narrow — so his real ID ("61578769546874") rendered completely
// unredacted while Lukas's (measured correctly) was fine right next to it.
// Re-measured both from scratch, generously, directly against a frame at
// the exact timestamp the bug was found in (not a different calibration
// frame assumed to match).
const SYSUSER_LUKAS_FULL = { x: 503, y: 328, w: 210, h: 62 };
const SYSUSER_PAOLO_FULL = { x: 503, y: 423, w: 210, h: 62 };
// Third exposure found live 2026-10-14 (~2:25): the System Users LIST has a
// THIRD row above Lukas/Paolo — "Conversions API System User" — and the
// DETAIL panel on the right (opened by clicking that row) repeats its full
// numeric ID a second time next to "Generate token"/"Revoke tokens". Both
// measured directly against the frame at 2:25 (not assumed from the
// Lukas/Paolo boxes, even though the list row turned out to sit exactly one
// row-height above Lukas's, confirming the list's row spacing).
const SYSUSER_CONVERSIONS_API_LIST_FULL = { x: 493, y: 248, w: 390, h: 58 };
const SYSUSER_CONVERSIONS_API_DETAIL_FULL = { x: 920, y: 210, w: 360, h: 70 };
// A THIRD occurrence of this same label, found during a broader spot-check
// across step2 (not just the two flagged timestamps): the "Ad accounts"
// page's "People with full control" list names it again, right above the
// Jose/Justin rows the existing boxes already cover.
const SYSUSER_CONVERSIONS_API_PEOPLE_ROW_FULL = { x: 895, y: 678, w: 420, h: 86 };

// Real exposure bug found and corrected while verifying this video: the
// presenter tab-cycles between the Opera (SimpliaLeads) and Edge (Meta
// Business Suite) windows more times, and more briefly, than a first
// 3-second-interval contact sheet suggested — a naive per-scene region
// assignment (e.g. "the Ads Manager dropdown only needs the dropdown's own
// region") missed a ~4s reappearance of the Ad-accounts detail panel (ID +
// personal names) sandwiched between two dropdown glimpses. Rather than
// keep chasing exact sub-page boundaries, every Edge-window span uses the
// FULL union of all six known-sensitive regions regardless of which Meta
// sub-page is showing at that instant — the same "defensive union" pattern
// used for ambiguous scene boundaries in the Outlook/Gmail sessions, scaled
// up here to cover a window that cycles instead of a single clean cut.
// Verified: a pixel-color signature (Opera's dark top-left icon rail vs.
// Edge's light Meta header) sampled every 0.25s across the whole video
// found exactly 7 Opera/Edge spans — these boundaries, not a visual guess.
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

const simpleSteps = [
  {
    file: "metaads-step1-dialogo-intro.gif",
    start: 0, end: 22.5, crop: CROP_OPERA, redactions: [],
  },
  {
    // Business Settings "Ad accounts" (ID + 6 people), "Add an ad account"
    // modal, Ads Manager Campaigns + Opportunity score tooltip, and the
    // account/business-portfolio dropdown — one continuous Edge-window
    // take covering all of it; the real Ad Account ID appears at multiple
    // on-screen spots (partial reveal, it's the exact value the tutorial
    // has you copy) and two real team member names appear once (full
    // cover, never discussed).
    file: "metaads-step2-portafolio-y-ads-manager.gif",
    start: 22.5, end: 107.4, crop: CROP_EDGE, redactions: ALL_EDGE_REGIONS,
  },
  {
    // Brief revisit to the SimpliaLeads dialog: only types the "act_"
    // prefix, never pastes the real digits (verified frame-by-frame) — no
    // sensitive value on screen, no redaction needed.
    file: "metaads-step3-vuelta-dialogo.gif",
    start: 107.4, end: 119.9, crop: CROP_OPERA, redactions: [],
  },
  {
    // Quick glance back at the Ads Manager dropdown (~3.5s).
    file: "metaads-step4-glimpse-ads-manager.gif",
    start: 119.9, end: 123.4, crop: CROP_EDGE, redactions: ALL_EDGE_REGIONS,
  },
  {
    // Back to the dialog for a few seconds before the final Meta Business
    // Suite stretch.
    file: "metaads-step5-vuelta-dialogo2.gif",
    start: 123.4, end: 126.4, crop: CROP_OPERA, redactions: [],
  },
  {
    // The long remaining Edge-window take: back to Ad accounts, then
    // System Users through the whole "Generate token" wizard (select app,
    // set expiration, assign permissions, generate). The real token value
    // is NEVER shown in plaintext anywhere in this recording (verified via
    // a dense frame-by-frame scan across the whole "Generate token" flow)
    // — Meta's own UI never displays it on screen here.
    file: "metaads-step6-system-users-token.gif",
    start: 126.4, end: 204.9, crop: CROP_EDGE, redactions: ALL_EDGE_REGIONS,
  },
  {
    // Final SimpliaLeads dialog visit — Bearer Token field stays masked
    // (app's own password-style dots, same as Azure's/Google's already-
    // masked secret fields), Account ID field stays at the "act_" prefix;
    // the recording ends before "Guardar configuración" is actually
    // clicked. No real value ever appears here. This is the field the guide
    // text now clarifies: the field literally expects the word "Bearer",
    // a space, then the pasted token — not the raw token alone.
    file: "metaads-step7-guardar-dialogo.gif",
    start: 204.9, end: 236, crop: CROP_OPERA, redactions: [],
  },
];

fs.mkdirSync(OUT_DIR, { recursive: true });

for (const step of simpleSteps) {
  const filterComplex = buildPixelateFilterComplex({
    crop: step.crop,
    regions: step.redactions,
    fps: 10,
    outputWidth: 960,
  });
  const outPath = path.join(OUT_DIR, step.file);
  console.log(
    `-> ${step.file} (${step.start}s-${step.end}s, ${step.redactions.length} redaction box(es), pixelated)`
  );
  encodeSegmentToGif({ sourcePath, outPath, start: step.start, end: step.end, filterComplex });
}

console.log(`\nDone. ${simpleSteps.length} GIFs written to ${OUT_DIR}`);
