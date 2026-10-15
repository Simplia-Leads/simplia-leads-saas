// One-time editor: cuts the Instagram Loom recording into step GIFs,
// cropped and pixel-censored. Shares the pipeline and conventions of the
// other edit-*-loom-gifs.mjs scripts in this folder.
//
// Scene map, read off a 5s contact sheet and then confirmed second by
// second at every boundary:
//   0-14s       portal, Integraciones; the "Conectar Instagram" dialog
//               opens at ~9s showing INSTRUCTIONS ONLY, no credentials
//   14-24s      a blank new tab, then Chatwoot: Ajustes -> Entradas
//   24-31s      portal + dialog, now showing the REAL Chatwoot login
//   31-43s      Chatwoot: elegir canal, "Connect your Instagram Profile"
//   43-60s      Instagram's own login page — REAL email and password
//   60-73s      "Save your login info?" and Instagram's Allow screen
//   73-85s      Chatwoot: agents, inbox ready
//   85-117.5s   Chatwoot conversations, with the real test contact
//
// This is the only recording in the series where the brief asks for a
// full cover rather than a partial: "se pixela correo y contraseña de
// Instagram". The Chatwoot login in the portal dialog stays partial, as
// everywhere else, because the narration walks you through copying it.
//
// The Instagram box is deliberately lifted at 60s instead of running to
// the end of that tab. The Allow screen's explanatory text sits exactly
// where the login fields were, and the viewer has to read it — covering
// it would hide the step rather than a secret.
//
// Run: node scripts/video/edit-instagram-loom-gifs.mjs <path-to-source.mp4>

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
  console.error("Usage: node edit-instagram-loom-gifs.mjs <path-to-downloaded-source.mp4>");
  process.exit(1);
}

export const CROP = { w: 1920, h: 880, x: 0, y: 148 };

// --- Regions, all in CROPPED coordinates -----------------------------------

// The signed-in SimpliaLeads account in the portal sidebar.
const PORTAL_ACCOUNT = { x: 20, y: 752, w: 316, h: 32 };

// The TikTok handle already connected on the Integraciones page. Here
// TikTok is the OTHER network, so it goes; Instagram's own handle stays
// visible, because it is what this guide is about. (The TikTok guide
// makes the mirror-image choice for the same reason.)
const TIKTOK_HANDLE = { x: 450, y: 758, w: 184, h: 34 };

// The portal dialog hands the viewer the Chatwoot login to copy. Same
// component and same coordinates as the Facebook and TikTok recordings,
// verified rather than assumed. Email keeps roughly "come"; the password
// keeps two characters.
const DIALOG_EMAIL = { x: 728, y: 412, w: 300, h: 36 };
const DIALOG_PASSWORD = { x: 706, y: 516, w: 114, h: 34 };

// Instagram's own login form: both fields, plus the browser's autofill
// dropdown that appears under them at ~53s offering the saved address.
// One box covers all three, which is why it reaches lower than the
// password field alone. The "Log in" button falls inside it and is
// pixelated too — it stays an obvious blue bar, and the narration names
// it, so nothing is lost.
const IG_LOGIN = { x: 782, y: 292, w: 400, h: 164 };

// Chatwoot's bottom-left corner: the signed-in agent AND the browser's
// hover status bar, which spells out the Chatwoot account id.
const CHATWOOT_BOTTOM = { x: 0, y: 820, w: 700, h: 60 };

// Chatwoot's "Canales" list. It is longer in this recording than in the
// others (seven rows, two of them real phone numbers), so this box
// reaches further down than its TikTok counterpart — measured, not reused.
const CONV_CHANNELS = { x: 36, y: 424, w: 352, h: 320 };

// The test contact in the conversation list, plus the header and contact
// panel for the moments a conversation is open.
const CONV_LIST_ITEM = { x: 412, y: 124, w: 330, h: 60 };
const CONV_HEADER = { x: 926, y: 6, w: 330, h: 46 };
const CONV_CONTACT = { x: 1484, y: 76, w: 326, h: 112 };

const PORTAL = [PORTAL_ACCOUNT, TIKTOK_HANDLE];
const PORTAL_DIALOG = [...PORTAL, DIALOG_EMAIL, DIALOG_PASSWORD];
const CHATWOOT = [CHATWOOT_BOTTOM];
const INSTAGRAM_LOGIN = [IG_LOGIN];
const CONVERSATION = [CHATWOOT_BOTTOM, CONV_CHANNELS, CONV_LIST_ITEM, CONV_HEADER, CONV_CONTACT];


// Windows in which the portal's "Conectar" dialog is actually on screen,
// measured from the recording itself with a brightness probe on the dimmed
// backdrop (scratchpad/detect_modal.mjs, 10 fps) and padded by a second on
// each side. These are NOT scene boundaries: the dialog opens and closes on
// its own schedule, and reading those moments off a contact sheet is exactly
// what published the real Chatwoot credentials uncovered at 42s of the
// WhatsApp video. The boxes below now ride these windows as well, so they
// can no longer drift apart from the dialog they exist to cover.
const MODAL_INTERVALS = [[8.5, 16.5], [22.6, 32.2]];
const DIALOG_OVERLAY = [DIALOG_EMAIL, DIALOG_PASSWORD];

const simpleSteps = [
  {
    // Integraciones -> Instagram -> Conectar, and the dialog's instructions.
    file: "instagram-step1-abrir-integraciones.gif",
    start: 1, end: 14, regions: PORTAL,
  },
  {
    // Chatwoot opens in a new tab: Ajustes -> Entradas.
    file: "instagram-step2-chatwoot-entradas.gif",
    start: 14, end: 24, regions: CHATWOOT,
  },
  {
    // Back in the portal: the dialog shows the login to copy.
    file: "instagram-step3-credenciales.gif",
    start: 24, end: 31, regions: PORTAL_DIALOG,
  },
  {
    // Elegir canal -> Instagram -> "Connect your Instagram Profile".
    file: "instagram-step4-elegir-canal.gif",
    start: 31, end: 43, regions: CHATWOOT,
  },
  {
    // Instagram's own login page.
    file: "instagram-step5-iniciar-sesion.gif",
    start: 43, end: 60, regions: INSTAGRAM_LOGIN,
  },
  {
    // "Save your login info?" and then Instagram's Allow screen.
    file: "instagram-step6-autorizar.gif",
    start: 60, end: 73, regions: [],
  },
  {
    // Chatwoot: add the agents, and the inbox is ready.
    file: "instagram-step7-agentes.gif",
    start: 73, end: 85, regions: CHATWOOT,
  },
  {
    // The new simpliasocial inbox listed among the channels.
    file: "instagram-step8-bandeja-creada.gif",
    start: 85, end: 100, regions: CONVERSATION,
  },
  {
    // The test message landing in Chatwoot.
    file: "instagram-step9-prueba.gif",
    start: 100, end: 117.4, regions: CONVERSATION,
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
