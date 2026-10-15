// One-time editor: cuts the WhatsApp Loom recording into step GIFs,
// cropped and pixel-censored. Shares the pipeline and conventions of the
// other edit-*-loom-gifs.mjs scripts in this folder.
//
// This is the longest recording of the five and the one with the most to
// cover: Meta's embedded signup shows a list of the business's real
// WhatsApp numbers, its portfolio names, and a session identifier.
//
// Scene map, read off 6s contact sheets and then confirmed at every
// boundary:
//   0-24s       portal, Integraciones; the "Conectar WhatsApp" dialog
//               opens at ~6s with INSTRUCTIONS ONLY
//   24-37s      a blank new tab, then Chatwoot: Ajustes -> Entradas
//   37-41s      portal + dialog, now showing the REAL Chatwoot login
//   41-50s      Chatwoot: elegir canal, "Select your API provider"
//   50-70s      Meta's popup: "Seamlessly connect your account"
//   70-96s      "Add your WhatsApp phone number" + the number dropdown
//   96-112s     "Select the business assets" and the review screen
//   112-150s    "Your account is connected to Chatwoot Inc"
//   150-162s    Chatwoot: setting up, agents, inbox ready
//   162-174s    Chatwoot conversations
//   174-177s    portal + dialog with credentials again
//   177-184.9s  portal, "Conectamos WhatsApp", three numbers listed
//
// The brief distinguishes two kinds of phone number: "los que no sean de
// la guía" get a full cover, "el de la guía" a partial one. That is why
// the two pre-existing numbers in the portal card are covered outright
// while the one this recording adds keeps its country code and the first
// digits. Inside Meta's dropdown the numbers are covered in full: that
// list mixes several accounts and test numbers, and nothing there needs
// to be read to follow the step.
//
// Portfolio names get a partial reveal wherever they appear, per the same
// brief ("nombre de portafolio igual parcialmente").
//
// Run: node scripts/video/edit-whatsapp-loom-gifs.mjs <path-to-source.mp4>

import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { encodeSegmentToGif } from "./lib/gif-encode.mjs";
import { buildPixelateFilterComplex } from "./lib/pixelate.mjs";
import { buildMultiPartGif } from "./lib/multipart.mjs";
import { splitStepByIntervals } from "./lib/overlay-intervals.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const OUT_DIR = path.join(REPO_ROOT, "docs", "onboarding-cliente", "guias-simples-integraciones", "assets");

const sourcePath = process.argv[2];
if (!sourcePath) {
  console.error("Usage: node edit-whatsapp-loom-gifs.mjs <path-to-downloaded-source.mp4>");
  process.exit(1);
}

export const CROP = { w: 1920, h: 880, x: 0, y: 148 };

// --- Regions, all in CROPPED coordinates -----------------------------------

const PORTAL_ACCOUNT = { x: 20, y: 752, w: 316, h: 32 };

// The WhatsApp card lists the numbers already connected. The page sits at
// one scroll offset at the start (two numbers) and another at the end
// (three, including the one just added), so each state has its own boxes,
// measured separately rather than reused.
const EARLY_NUMBER_1 = { x: 524, y: 652, w: 156, h: 34 };
const EARLY_NUMBER_2 = { x: 681, y: 750, w: 150, h: 34 };

// Closing state. The first two numbers already existed, so they go
// entirely; the third is the one this guide adds, so it keeps "+5939".
const LATE_NUMBER_1 = { x: 532, y: 530, w: 148, h: 34 };
const LATE_NUMBER_2 = { x: 681, y: 626, w: 148, h: 34 };
const LATE_PORTFOLIO_NAME = { x: 532, y: 722, w: 180, h: 34 };
const LATE_NUMBER_3_PARTIAL = { x: 776, y: 722, w: 92, h: 34 };

// The portal dialog hands the viewer the Chatwoot login to copy. Same
// component and coordinates as the other three recordings.
const DIALOG_EMAIL = { x: 728, y: 412, w: 300, h: 36 };
const DIALOG_PASSWORD = { x: 706, y: 516, w: 114, h: 34 };

// Chatwoot's bottom-left corner: the signed-in agent AND the browser's
// hover status bar, which spells out the Chatwoot account id.
const CHATWOOT_BOTTOM = { x: 0, y: 820, w: 700, h: 60 };

// Meta's embedded signup prints a session identifier along its bottom
// edge. On the final screen that band also holds the two buttons, so
// their lower edge picks up a little of the mosaic — cosmetic, and far
// better than leaving the identifier readable.
const SESSION_ID = { x: 676, y: 800, w: 386, h: 28 };

// The number picker. The box stops short of the right-hand column on
// purpose: the "Registered" / "Ineligible" badges stay readable, and they
// are the part of each row the narration actually talks about.
const NUMBER_LIST = { x: 688, y: 412, w: 464, h: 208 };

// The two portfolio pickers on the asset screen, partial.
const PORTFOLIO_1 = { x: 788, y: 230, w: 94, h: 30 };
const PORTFOLIO_2 = { x: 788, y: 320, w: 94, h: 30 };

// "Simplia Portafolio - Chatwoot Inc" on the confirmation screen, partial.
const CONNECTED_ASSET = { x: 728, y: 518, w: 206, h: 30 };

// The inbox name in Chatwoot's conversation header is a portfolio name.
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

const simpleSteps = [
  {
    // Integraciones -> WhatsApp -> Conectar, and the dialog's instructions.
    file: "whatsapp-step1-abrir-integraciones.gif",
    start: 1, end: 24, regions: PORTAL_EARLY,
  },
  {
    // Chatwoot opens in a new tab: Ajustes -> Entradas.
    file: "whatsapp-step2-chatwoot-entradas.gif",
    start: 24, end: 37, regions: CHATWOOT,
  },
  {
    // Back in the portal: the dialog shows the login to copy.
    file: "whatsapp-step3-credenciales.gif",
    start: 37, end: 41, regions: PORTAL_EARLY_DIALOG,
  },
  {
    // Elegir canal -> WhatsApp -> Meta Cloud API -> Connect with WhatsApp.
    file: "whatsapp-step4-elegir-canal.gif",
    start: 41, end: 70, regions: CHATWOOT,
  },
  {
    // Meta's popup: choosing which WhatsApp number to use.
    file: "whatsapp-step5-numero.gif",
    start: 70, end: 96, regions: META_NUMBERS,
  },
  {
    // Choosing the business portfolio and the WhatsApp account.
    file: "whatsapp-step6-portafolio.gif",
    start: 96, end: 112, regions: META_ASSETS,
  },
  {
    // "Your account is connected to Chatwoot Inc".
    file: "whatsapp-step7-conectado.gif",
    start: 112, end: 150, regions: META_CONNECTED,
  },
  {
    // Chatwoot finishes setting the inbox up and adds the agents.
    file: "whatsapp-step8-agentes.gif",
    start: 150, end: 162, regions: CHATWOOT,
  },
  {
    // The new WhatsApp inbox listed in Chatwoot.
    file: "whatsapp-step9-bandeja-creada.gif",
    start: 162, end: 174, regions: CONVERSATION,
  },
  {
    // Portal: "Ya conecté, verificar" -> "Conectamos WhatsApp".
    file: "whatsapp-step10-verificar.gif",
    start: 174, end: 184.8, regions: PORTAL_LATE_DIALOG,
  },
];

fs.mkdirSync(OUT_DIR, { recursive: true });

for (const step of simpleSteps) {
  const outPath = path.join(OUT_DIR, step.file);
  // A step can straddle the moment the dialog opens or closes, so it is cut
  // at those edges and only the parts that actually show it carry the extra
  // boxes — covering the whole step instead would smear them over unrelated
  // screens, and covering none of it is the leak this replaced.
  const parts = splitStepByIntervals(step, MODAL_INTERVALS, DIALOG_OVERLAY);

  if (parts.length === 1) {
    const filterComplex = buildPixelateFilterComplex({
      crop: CROP,
      regions: parts[0].regions,
      fps: 10,
      outputWidth: 960,
    });
    console.log(`-> ${step.file} (${step.start}s-${step.end}s, ${parts[0].regions.length} region(s))`);
    encodeSegmentToGif({ sourcePath, outPath, start: step.start, end: step.end, filterComplex });
  } else {
    const shape = parts.map((p) => p.regions.length).join("+");
    console.log(`-> ${step.file} (${step.start}s-${step.end}s, ${parts.length} parts, ${shape} region(s))`);
    buildMultiPartGif({ sourcePath, outPath, crop: CROP, parts, fps: 10, width: 960 });
  }
}

console.log(`\nDone. ${simpleSteps.length} GIFs written to ${OUT_DIR}`);
