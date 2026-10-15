// One-time editor: cuts the Telegram Loom recording into step GIFs,
// cropped and pixel-censored. Same pipeline as the Outlook/Gmail/Meta
// guides — see those scripts for the shared conventions.
//
// This recording alternates between two windows that need DIFFERENT region
// sets, so the segments below are scene-based rather than one defensive
// union over everything: the SimpliaLeads portal (its own left nav must
// stay readable — the tutorial is about navigating to Integraciones) and
// Telegram Web (whose left column is a list of real conversations that has
// to go entirely). A single union would blank the portal's own navigation,
// which is content the viewer needs.
//
// Scene map, measured with a probe-colour scan every 0.5s and then
// confirmed frame-by-frame at each boundary (never inferred from colour
// alone):
//   0-13s     portal, Integraciones page
//   13-26s    portal + "Conectar Telegram" dialog (BOT TOKEN ON SCREEN)
//   26-77.5s  Telegram Web, @BotFather
//   77.5-92s  portal + dialog again (BOT TOKEN ON SCREEN)
//   92-97.7s  portal, "Canal de Telegram conectado"
//
// Run: node scripts/video/edit-telegram-loom-gifs.mjs <path-to-source.mp4>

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
  console.error("Usage: node edit-telegram-loom-gifs.mjs <path-to-downloaded-source.mp4>");
  process.exit(1);
}

// Crop: browser chrome (tabs + URL + bookmarks, 148px) off the top and the
// Windows taskbar off the bottom, measured on a real frame with a pixel
// grid — the recording is a full 1920x1080 desktop capture.
export const CROP = { w: 1920, h: 880, x: 0, y: 148 };

// --- Regions, all in CROPPED coordinates -----------------------------------

// The Loom recorder overlay. It sits lower in the Telegram-Web scenes than
// in the portal scenes (it is a floating widget), so each scene gets its
// own box instead of one tall box that would swallow the portal's nav.
const WIDGET_PORTAL = { x: 18, y: 118, w: 108, h: 216 };
const WIDGET_TELEGRAM = { x: 18, y: 186, w: 108, h: 232 };

// The signed-in SimpliaLeads account, bottom-left of the portal sidebar.
// Never mentioned in the narration, so full cover.
const ACCOUNT_EMAIL = { x: 22, y: 732, w: 205, h: 58 };

// The "Sitio web" integration card shows the business's own domain. The
// video is about Telegram, so this is incidental — full cover, as the
// brief asks ("se pixela sitio web que indica").
const SITIO_WEB = { x: 498, y: 643, w: 495, h: 40 };

// The real bot token, visible in the dialog the whole time it is open.
// The brief asks for partial ("se pixela el token de telegram
// parcialmente") and the token IS what the tutorial has you copy, but a
// Telegram token is a live bearer credential in the form <bot_id>:<secret>
// — so the reveal stops inside the bot_id and the ENTIRE secret after the
// colon is covered. Measured against the real field: the string spans
// x=628-1182, ~12px per character, so only ~5 of its 46 characters remain.
const BOT_TOKEN_PARTIAL = { x: 688, y: 546, w: 514, h: 38 };

// Telegram Web's left column: real contact names, message previews and
// dates. Full cover, keeping the search bar above it visible as harmless
// UI context.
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

const simpleSteps = [
  {
    // Integraciones -> Telegram -> Conectar.
    file: "telegram-step1-abrir-integraciones.gif",
    start: 1, end: 13, regions: PORTAL_REGIONS,
  },
  {
    // The dialog explains what it wants: a bot made with @BotFather and its
    // token. Token already on screen here, hence the dialog region set.
    file: "telegram-step2-dialogo-token.gif",
    start: 13, end: 26, regions: PORTAL_DIALOG_REGIONS,
  },
  {
    // Telegram Web: finding @BotFather and sending /newbot.
    file: "telegram-step3-botfather-newbot.gif",
    start: 26, end: 50, regions: TELEGRAM_REGIONS,
  },
  {
    // Naming the bot, then the username attempts (two are taken) until one
    // is accepted and BotFather hands over the token.
    file: "telegram-step4-nombre-y-usuario.gif",
    start: 50, end: 77.5, regions: TELEGRAM_REGIONS,
  },
  {
    // Back in the portal: channel name + token pasted, then Conectar.
    file: "telegram-step5-pegar-token.gif",
    start: 77.5, end: 92, regions: PORTAL_DIALOG_REGIONS,
  },
  {
    // "Canal de Telegram conectado."
    file: "telegram-step6-conectado.gif",
    start: 92, end: 97.7, regions: PORTAL_REGIONS,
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
