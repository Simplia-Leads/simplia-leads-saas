// One-time editor: cuts GENUINELY LIVE segments from the Meta CAPI Loom
// recording into step GIFs, cropped and pixel-censored.
//
// Real finding (not assumed going in — confirmed via a full-video
// Opera/Edge color-signature scan, same method as edit-metaads-loom-gifs.mjs):
// unlike the Outlook/Gmail/Meta Ads recordings, this one is NOT a
// continuous live click-through. Only ~0-47s (intro: Ads Manager → Events
// Manager → Datasets Overview) and a handful of brief revisits around
// 234-295s are real live browser footage. The ~185s in between (and most
// of the back half) show the presenter narrating over
// "Future_2_Meta_CAPI_Email_Events_Guia.docx" — a Word document, already
// scrolled through on screen, that was ALREADY mined for static screenshots
// in an earlier session (see this guide's own prior changelog entries:
// `meta-capi-datasets.png`/`meta-capi-overview-emq.png`). There is no live
// footage anywhere in this recording of the actual dataset-creation/
// web-source/permissions/token-generation clicks the written guide
// describes — only a before-and-after of the Events Manager Datasets page.
// Fabricating "step" GIFs for those middle actions from document-scrolling
// footage would misrepresent what was actually recorded, so this script
// only cuts the two segments that are real: the intro, and the clearest of
// the three repeated end-of-video revisits (they all show the identical
// page — the 234-257s one additionally shows the real "copy the Dataset
// ID" action, so it was kept over the two bare repeats).
//
// Run: node scripts/video/edit-metacapi-loom-gifs.mjs <path-to-source.mp4>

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
  console.error("Usage: node edit-metacapi-loom-gifs.mjs <path-to-downloaded-source.mp4>");
  process.exit(1);
}

// Same Edge-window crop as edit-metaads-loom-gifs.mjs — same recording
// environment (same 1920x1080 Edge window, no bookmarks bar), verified
// directly against this video's own frames, not assumed from the other one.
const CROP_EDGE = { w: 1920, h: 930, x: 0, y: 100 };

// The real Dataset ID (1284299760404128) is the identifier this tutorial
// explicitly has the viewer copy ("necesitamos copiarlo") — partial reveal,
// same policy as the Ad Account ID/Client ID in the other three guides. It
// appears at TWO on-screen spots in this same page (the middle dataset-list
// row AND the right "Dataset ID" sidebar), both measured directly via a
// grid-overlay pixel scan on the full-resolution source frame.
//
// Standing policy change (found live 2026-10-14, same session as the Meta
// Ads fix): the original sidebar box revealed "1284299760" — 10 of 16
// digits, well over half. Every partial-reveal box must now cover MORE than
// half; both boxes below were re-measured and widened so only ~4-5 of 16
// digits stay visible. The list-row occurrence had NO box at all before —
// it rendered the full 16-digit ID in plaintext.
const DATASET_ID_SIDEPANEL_PIXELATE = { x: 1675, y: 345, w: 160, h: 30 };
const DATASET_ID_LIST_PIXELATE = { x: 455, y: 150, w: 110, h: 30 };
// Real exposure found live 2026-10-14 (user screenshot): opening the
// business-portfolio/account switcher (top-right dropdown) on this SAME
// page shows the real Ad Account ID ("SimpliaRedes — Ad account ID:
// 972437795379273") fully — this is the exact identifier already handled
// in the Meta Ads guide, so the same partial-reveal + "cover more than
// half" policy applies: measured via grid overlay on the full-resolution
// frame, only ~5 of 15 digits stay visible.
// Re-calibrated after a ground-truth check showed the first measurement's
// y-coordinate rendering ~23px below the real text row (a drawbox marker
// test at the original y=288 landed entirely in empty whitespace below the
// line) — moved to y=265, verified by marker-overlay against the real
// frame before trusting it.
const ADACCOUNT_DROPDOWN_PIXELATE = { x: 1745, y: 265, w: 140, h: 30 };
// Second real exposure found live 2026-10-15 (user screenshot of the full
// video at 0:15): the SAME dropdown opens again on the "Campaigns" page
// (Ads Manager, before navigating to Datasets) — a different page header
// than the Datasets page, so the dropdown panel renders at a different
// on-screen position and the box above never covered it. Measured
// separately via grid overlay on this page's own frame.
const ADACCOUNT_DROPDOWN_CAMPAIGNS_PIXELATE = { x: 848, y: 316, w: 190, h: 34 };
const ALL_DATASET_ID_REGIONS = [
  DATASET_ID_SIDEPANEL_PIXELATE,
  DATASET_ID_LIST_PIXELATE,
  ADACCOUNT_DROPDOWN_PIXELATE,
  ADACCOUNT_DROPDOWN_CAMPAIGNS_PIXELATE,
];

const simpleSteps = [
  {
    // Ads Manager "Campaigns" (same account/header as the Meta Ads guide,
    // already truncated by Meta's own UI — safe) → Events Manager →
    // Datasets Overview, where the real Dataset ID first appears.
    // Real exposure bug found verifying this step's own TAIL frame: at the
    // first-assumed boundary (47.2s) the Word document (see this file's
    // header comment) had ALREADY appeared, showing an embedded screenshot
    // that lists several OTHER clients' dataset names inside the same Meta
    // Business account ("Chatwoot Simplia Leads", "ChatwootPONT", "MyApp",
    // etc.) — unrelated-client business information that must never appear
    // in a public customer guide. The fine color-signature scan had found
    // the real cut between 47.0s (confirmed clean) and 47.5s (confirmed
    // Word doc); moved well inside the confirmed-clean side.
    file: "metacapi-step1-datasets-overview.gif",
    start: 0, end: 46.5, crop: CROP_EDGE, redactions: ALL_DATASET_ID_REGIONS,
  },
  {
    // The clearest of three near-identical end-of-video revisits to this
    // same page (the other two, ~265-269s and ~283-295s, show nothing new
    // and were left out) — this one additionally shows the real "select
    // and copy the Dataset ID" action the tutorial describes.
    file: "metacapi-step2-copiar-dataset-id.gif",
    start: 234, end: 257, crop: CROP_EDGE, redactions: ALL_DATASET_ID_REGIONS,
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
