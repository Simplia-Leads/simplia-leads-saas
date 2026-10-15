// One-time editor: cuts the TikTok Loom recording into step GIFs,
// cropped and pixel-censored. Shares the pipeline and conventions of the
// other edit-*-loom-gifs.mjs scripts in this folder.
//
// Scene map, read off a 5s contact sheet and then confirmed second by
// second at every boundary:
//   0-10s      portal, Integraciones; the "Conectar TikTok" dialog opens
//              at ~7s showing INSTRUCTIONS ONLY, no credentials
//   10-17s     a blank new tab, then Chatwoot: Ajustes -> Entradas
//   17-24s     portal + dialog, now showing the REAL Chatwoot login
//   24-69s     Chatwoot: elegir canal, "Connect your TikTok Profile",
//              TikTok's own (blank) authorisation tab, agents, inbox ready
//   69-74s     Chatwoot conversations, simplia.social inbox
//   74-77s     portal + dialog with credentials again
//   77-82s     portal, "Conectamos TikTok"
//   82-97.4s   Chatwoot conversations, with the real test contact
//
// The stretch where TikTok's authorisation tab is a blank white page is
// deliberately kept inside the Chatwoot segment: boxes over white are
// invisible, so it needs no scene of its own.
//
// Censoring follows the brief for this network — "se pixela correo, url
// de chatwoot, credenciales parcialmente de correo y contraseña, y las
// otras redes sociales" — with the password reveal cut to two characters
// because it is a live credential, same as the other guides.
//
// Run: node scripts/video/edit-tiktok-loom-gifs.mjs <path-to-source.mp4>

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
  console.error("Usage: node edit-tiktok-loom-gifs.mjs <path-to-downloaded-source.mp4>");
  process.exit(1);
}

export const CROP = { w: 1920, h: 880, x: 0, y: 148 };

// --- Regions, all in CROPPED coordinates -----------------------------------

// The signed-in SimpliaLeads account in the portal sidebar. Never narrated.
const PORTAL_ACCOUNT = { x: 20, y: 752, w: 316, h: 32 };

// The Instagram handle already connected on the Integraciones page —
// another network's identity, which this brief asks to cover. Unlike the
// Facebook recording, the page never scrolls here, so one box is enough
// (measured identical at 2s and 76s). TikTok's own connected handle is
// left visible: it is the subject of this guide, not a credential.
const IG_HANDLE = { x: 450, y: 510, w: 184, h: 34 };

// The dialog hands the viewer the Chatwoot login to copy. It is the same
// component as the Facebook guide's and lands on the same coordinates,
// verified rather than assumed. Email keeps roughly "come"; the password
// keeps two characters.
const DIALOG_EMAIL = { x: 728, y: 412, w: 300, h: 36 };
const DIALOG_PASSWORD = { x: 706, y: 516, w: 114, h: 34 };

// Chatwoot's bottom-left corner: the signed-in agent AND the browser's
// hover status bar, which spells out the Chatwoot account id.
const CHATWOOT_BOTTOM = { x: 0, y: 820, w: 700, h: 60 };

// Chatwoot's "Canales" list: a real WhatsApp number, the Instagram handle
// and the website widget all sit here. Covered as a block — the viewer
// never needs to read another channel's name, and leaving gaps between
// rows is how a number survives.
const CONV_CHANNELS = { x: 36, y: 424, w: 352, h: 290 };

// The test contact's TikTok username in the conversation list, plus the
// header and contact panel for the moments a conversation is open.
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

const simpleSteps = [
  {
    // Integraciones -> TikTok -> Conectar, and the dialog's instructions.
    file: "tiktok-step1-abrir-integraciones.gif",
    start: 1, end: 10, regions: PORTAL,
  },
  {
    // Chatwoot opens in a new tab: Ajustes -> Entradas.
    file: "tiktok-step2-chatwoot-entradas.gif",
    start: 10, end: 17, regions: CHATWOOT,
  },
  {
    // Back in the portal: the dialog shows the login to copy.
    file: "tiktok-step3-credenciales.gif",
    start: 17, end: 24, regions: PORTAL_DIALOG,
  },
  {
    // Elegir canal -> TikTok -> "Connect your TikTok Profile".
    file: "tiktok-step4-elegir-canal.gif",
    start: 24, end: 36, regions: CHATWOOT,
  },
  {
    // TikTok's own authorisation tab, and the return to Chatwoot.
    file: "tiktok-step5-autorizar.gif",
    start: 36, end: 47, regions: CHATWOOT,
  },
  {
    // Chatwoot: add the agents, and the inbox is ready.
    file: "tiktok-step6-agentes.gif",
    start: 47, end: 69, regions: CHATWOOT,
  },
  {
    // The new simplia.social inbox listed among the channels.
    file: "tiktok-step7-bandeja-creada.gif",
    start: 69, end: 74, regions: CONVERSATION,
  },
  {
    // Portal: "Ya conecté, verificar" -> "Conectamos TikTok".
    file: "tiktok-step8-verificar.gif",
    start: 74, end: 82, regions: PORTAL_DIALOG,
  },
  {
    // The test message landing in Chatwoot.
    file: "tiktok-step9-prueba.gif",
    start: 82, end: 97.3, regions: CONVERSATION,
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
