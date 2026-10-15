// One-time editor: cuts the Facebook Loom recording into step GIFs,
// cropped and pixel-censored. Shares the pipeline and conventions of the
// other edit-*-loom-gifs.mjs scripts in this folder.
//
// This recording moves between four surfaces that need different region
// sets, so the segments are scene-based rather than one defensive union:
// the credential boxes only make sense while the portal dialog is open,
// and the conversation boxes would blank Chatwoot's own instructions.
//
// Scene map, read off a 5s contact sheet and then confirmed second by
// second at every boundary (never inferred from a colour scan):
//   0-13s       portal, Integraciones; the "Conectar Facebook" dialog
//               opens at ~9s showing INSTRUCTIONS ONLY, no credentials
//   13-23.5s    Chatwoot: Ajustes -> Entradas -> Elegir canal
//   23.5-30.5s  portal + dialog, now showing the REAL Chatwoot login
//   30.5-43.5s  Chatwoot again, up to "Continue with Facebook"
//   43.5-94.5s  Facebook's OAuth popup (pages, businesses, review)
//   94.5-124.5s Chatwoot: inbox details, create, agents
//   124.5-129s  portal + dialog with credentials again
//   129-136s    portal, "Conectamos Facebook"
//   136-158.1s  Chatwoot conversation with the real test contact
//
// One thing worth recording because it looks like an exposure and is not:
// the Facebook popup is a SEPARATE Chrome window whose own address bar
// carries the app_id — but it renders at y=113..153 of the raw desktop,
// and this crop starts at y=148, so it is already gone. Verified on real
// frames rather than assumed; do not add a box for it.
//
// Censoring follows the brief's rule — what the narration walks you
// through gets a partial reveal, anything merely on screen gets a full
// cover — with one tightening: the password is a live credential, so its
// reveal stops at two characters. Same reasoning as the Telegram bot
// token and the Meta CAPI access token.
//
// Run: node scripts/video/edit-facebook-loom-gifs.mjs <path-to-source.mp4>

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
  console.error("Usage: node edit-facebook-loom-gifs.mjs <path-to-downloaded-source.mp4>");
  process.exit(1);
}

// Browser chrome off the top, Windows taskbar off the bottom — measured on
// a real frame, same as the other channel recordings.
export const CROP = { w: 1920, h: 880, x: 0, y: 148 };

// --- Regions, all in CROPPED coordinates -----------------------------------

// The signed-in SimpliaLeads account in the portal sidebar. Never narrated,
// so full cover. Measured at x=28..325, y=758..778.
const PORTAL_ACCOUNT = { x: 20, y: 752, w: 316, h: 32 };

// The Instagram handle already connected on the Integraciones page — another
// network's identity, which the brief asks to cover ("se pixela las otras
// redes sociales credenciales"). The page sits at two different scroll
// positions across the recording, so both rows get a box; whichever one is
// not the live handle lands on card whitespace, verified on both frames.
// The Facebook card's own connected name is deliberately NOT covered: it is
// the business's own name, printed all over the product UI anyway.
const IG_HANDLE_EARLY = { x: 450, y: 628, w: 184, h: 32 };
const IG_HANDLE_LATE = { x: 450, y: 722, w: 184, h: 32 };

// The dialog hands the viewer the Chatwoot login to copy. Both values are
// real. Email measured at x=686..1014 (~10.6px per character), so starting
// the box at 728 leaves roughly "come" readable and covers the rest.
const DIALOG_EMAIL = { x: 728, y: 414, w: 300, h: 32 };
// Password measured at x=686..811 (~10.4px per character). Two characters
// is the whole reveal — this one is a live credential, not a label.
const DIALOG_PASSWORD = { x: 706, y: 520, w: 114, h: 30 };

// Chatwoot's bottom-left corner: the signed-in agent AND the browser's
// hover status bar, which spells out the Chatwoot account id
// (…/app/accounts/165009/inbox/…). One box covers both; nothing else lives
// in that corner, so no navigation is lost.
const CHATWOOT_BOTTOM = { x: 0, y: 820, w: 700, h: 60 };

// Facebook's asset pickers. The same two rows hold the Pages list and then
// the Businesses list, so one box serves both screens: it starts inside
// each name and each id, leaving ~5 leading characters — the partial the
// brief asks for ("portafolio, páginas y esos números, parcialmente").
const POPUP_ASSETS = { x: 828, y: 402, w: 160, h: 156 };

// Chatwoot's conversation view. The inbox list carries a real WhatsApp
// number and the Instagram handle; the test contact's real name and photo
// show in three places at once.
const CONV_INBOX_LIST = { x: 36, y: 100, w: 352, h: 180 };
const CONV_LIST_ITEM = { x: 412, y: 126, w: 330, h: 50 };
const CONV_HEADER = { x: 926, y: 6, w: 330, h: 46 };
const CONV_CONTACT = { x: 1484, y: 76, w: 326, h: 112 };

const PORTAL = [PORTAL_ACCOUNT, IG_HANDLE_EARLY, IG_HANDLE_LATE];
const PORTAL_DIALOG = [...PORTAL, DIALOG_EMAIL, DIALOG_PASSWORD];
const CHATWOOT = [CHATWOOT_BOTTOM];
const POPUP = [CHATWOOT_BOTTOM, POPUP_ASSETS];
const CONVERSATION = [CHATWOOT_BOTTOM, CONV_INBOX_LIST, CONV_LIST_ITEM, CONV_HEADER, CONV_CONTACT];


// Windows in which the portal's "Conectar" dialog is actually on screen,
// measured from the recording itself with a brightness probe on the dimmed
// backdrop (scratchpad/detect_modal.mjs, 10 fps) and padded by a second on
// each side. These are NOT scene boundaries: the dialog opens and closes on
// its own schedule, and reading those moments off a contact sheet is exactly
// what published the real Chatwoot credentials uncovered at 42s of the
// WhatsApp video. The boxes below now ride these windows as well, so they
// can no longer drift apart from the dialog they exist to cover.
const MODAL_INTERVALS = [[7.8, 14.3], [23.5, 32.3], [125.1, 130.5]];
const DIALOG_OVERLAY = [DIALOG_EMAIL, DIALOG_PASSWORD];

const simpleSteps = [
  {
    // Integraciones -> Facebook -> Conectar, and the dialog's instructions.
    file: "facebook-step1-abrir-integraciones.gif",
    start: 1, end: 13, regions: PORTAL,
  },
  {
    // Chatwoot opens in a new tab: Ajustes -> Entradas -> Agregar bandeja.
    file: "facebook-step2-chatwoot-entradas.gif",
    start: 13, end: 23.5, regions: CHATWOOT,
  },
  {
    // Back in the portal: the dialog shows the login to copy.
    file: "facebook-step3-credenciales.gif",
    start: 23.5, end: 30.5, regions: PORTAL_DIALOG,
  },
  {
    // Elegir canal -> Facebook -> "Continue with Facebook".
    file: "facebook-step4-elegir-canal.gif",
    start: 30.5, end: 43.5, regions: CHATWOOT,
  },
  {
    // Facebook's popup: granting access to the Pages.
    file: "facebook-step5-permisos-paginas.gif",
    start: 43.5, end: 70, regions: POPUP,
  },
  {
    // Same popup: the Businesses, the review screen, and the confirmation.
    file: "facebook-step6-permisos-portafolio.gif",
    start: 70, end: 94.5, regions: POPUP,
  },
  {
    // Chatwoot: pick the page, name the inbox, create it.
    file: "facebook-step7-crear-bandeja.gif",
    start: 94.5, end: 112, regions: CHATWOOT,
  },
  {
    // Chatwoot: add the agents who will answer this inbox.
    file: "facebook-step8-agentes.gif",
    start: 112, end: 124.5, regions: CHATWOOT,
  },
  {
    // Portal: "Ya conecté, verificar" -> "Conectamos Facebook".
    file: "facebook-step9-verificar.gif",
    start: 124.5, end: 136, regions: PORTAL_DIALOG,
  },
  {
    // The test message landing in Chatwoot.
    file: "facebook-step10-prueba.gif",
    start: 136, end: 158, regions: CONVERSATION,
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
