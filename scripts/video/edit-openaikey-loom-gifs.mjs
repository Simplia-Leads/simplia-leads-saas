// One-time editor: cuts the "API key de OpenAI" Loom recording into step
// GIFs, cropped and pixel-censored. Same pipeline as the other
// edit-*-loom-gifs.mjs scripts in this folder.
//
// This is the densest recording of the series for sensitive data. The
// OpenAI platform shows, on almost every screen: the organization name,
// every project this account owns with its proj_ id, the API-keys table
// with per-key tracking ids and creator user ids, the card on file, and —
// for about fifteen seconds — the freshly minted secret key itself.
//
// Measured scene map (confirmed on real frames, not inferred):
//   0-41s       openai.com, a web search, and the Log in menu
//   41-47s      Projects table (names + proj_ ids)
//   47-99s      Billing: balance, payment method, auto-reload dialog
//   99-113s     Projects table, then "Create a new project"
//   113-115.5s  API keys table, uncovered by any dialog
//   115.5-137s  "Create new secret key" dialog, with the project
//               dropdown open from ~126.5 to ~131.5
//   137-151.5s  "Save your key" — THE REAL KEY IS ON SCREEN
//   151.5-end   API keys table again
//
// Two deliberate choices in how this is covered:
//
// 1. Where a dialog is open, the table behind it is covered with three
//    bands (left of the dialog, right of it, below it) instead of one
//    block, because a block would also pixelate the dialog — and the
//    dialog is precisely what the guide is teaching. The dialog's own
//    fields ("Simplia - Bot", "Simplia Leads SaaS") stay readable.
// 2. The project dropdown is covered from the top of the list down to
//    just above its last entry, so "Simplia Leads SaaS" — the only
//    project this guide is about — stays visible while the other eight
//    do not. That was an explicit instruction, and it is why this box is
//    its own short scene rather than part of the dialog's set.
//
// Run: node scripts/video/edit-openaikey-loom-gifs.mjs <path-to-source.mp4>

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
  console.error("Usage: node edit-openaikey-loom-gifs.mjs <path-to-downloaded-source.mp4>");
  process.exit(1);
}

// Unlike the channel recordings, this one was captured in Opera: there is a
// vertical app sidebar on the left and a taskbar at the bottom, and the
// address bar is worth keeping (the guide is about reaching a specific URL).
// So the crop starts after the app sidebar and below the tab strip, and
// stops above the taskbar.
export const CROP = { w: 1860, h: 952, x: 60, y: 66 };

// --- Regions, all in CROPPED coordinates -----------------------------------

// The bookmarks bar is personal browsing, nothing to do with the guide.
const BOOKMARKS = { x: 0, y: 44, w: 1860, h: 54 };

// The browser profile initial, top right.
const AVATAR = { x: 1660, y: 2, w: 52, h: 48 };

// "SIMPLIA / Organization" at the foot of the platform sidebar — the
// account name, which the brief asks to cover outright.
const ORG = { x: 8, y: 856, w: 208, h: 96 };

// Projects table: the NAME and ID columns together, from the first row to
// the bottom of the frame. Everything to the right of them (geography,
// members, dates, spend) is left alone.
const PROJ_TABLE = { x: 416, y: 386, w: 680, h: 566 };

// The card's last four digits in the auto-reload dialog. The amounts are
// deliberately left visible elsewhere — the brief says the price does not
// matter — but this box is tall on purpose: the dialog grows and shrinks as
// its options are toggled, so the payment row sits at y≈756 at one moment
// and y≈892 at another. A box measured on a single frame covered the first
// and missed the second, and the card number was readable in the finished
// video. This spans every position the row takes, at the cost of blurring a
// couple of amounts beside it.
const VISA = { x: 1084, y: 612, w: 184, h: 340 };

// API-keys table with nothing on top of it: name, tracking id, secret
// fragment, creator user id and project all go.
const APIKEY_FULL = { x: 416, y: 274, w: 1052, h: 678 };

// The same table while a dialog covers its middle. See the note above.
const BAND_LEFT = { x: 416, y: 274, w: 186, h: 678 };
// Reaches further left than the dialog's right edge on purpose: at 1256 it
// stopped a few pixels short and the "Project" column of the rows behind —
// another project's name — stayed readable past the dialog.
const BAND_RIGHT = { x: 1230, y: 274, w: 240, h: 678 };
const BOTTOM_HIGH = { x: 416, y: 804, w: 1052, h: 148 };
// The "Create a new project" dialog is shorter, so the rows reappear higher
// underneath it and the bottom band has to start higher too.
const BOTTOM_LOW = { x: 416, y: 750, w: 1052, h: 202 };

// The open project dropdown, from the top of the list to just above its
// last entry.
const DROPDOWN = { x: 652, y: 202, w: 338, h: 394 };

// The generated secret key. Full cover, no reveal: unlike an id, there is
// no part of this that is safe to show.
const KEY_VALUE = { x: 626, y: 516, w: 486, h: 72 };

const BASE = [BOOKMARKS, AVATAR];
const PLATFORM = [...BASE, ORG];
const PROJECTS = [...PLATFORM, PROJ_TABLE];
const BILLING = [...PLATFORM, VISA];
const NEW_PROJECT = [...PLATFORM, BAND_LEFT, BOTTOM_LOW];
const KEYS_TABLE = [...PLATFORM, APIKEY_FULL];
const KEYS_DIALOG = [...PLATFORM, BAND_LEFT, BAND_RIGHT, BOTTOM_HIGH];
const KEYS_DROPDOWN = [...KEYS_DIALOG, DROPDOWN];
const KEYS_REVEALED = [...KEYS_DIALOG, KEY_VALUE];

const simpleSteps = [
  {
    // platform.openai.com and the account you log in with.
    file: "openaikey-step1-entrar-plataforma.gif",
    start: 2, end: 18, regions: BASE,
  },
  {
    // The Log in menu: API Platform, not ChatGPT.
    file: "openaikey-step2-api-platform.gif",
    start: 30, end: 41, regions: BASE,
  },
  {
    // What the platform looks like once inside.
    file: "openaikey-step3-vista-general.gif",
    start: 41, end: 47, regions: PROJECTS,
  },
  {
    // Billing: the balance that makes the assistant able to answer. No card
    // number is on screen until the auto-reload dialog opens at ~59s, so
    // this step does not carry the (deliberately large) card box.
    file: "openaikey-step4-saldo.gif",
    start: 47, end: 58, regions: PLATFORM,
  },
  {
    // Auto-reload and the monthly cap.
    file: "openaikey-step5-recarga-automatica.gif",
    start: 62, end: 80, regions: BILLING,
  },
  {
    // Creating the dedicated project.
    file: "openaikey-step6-crear-proyecto.gif",
    start: 99, end: 112, regions: NEW_PROJECT,
  },
  {
    // API keys -> Create new secret key -> Service account -> name. Starts
    // at 117 because that is when the dialog actually opens; before it, the
    // table is bare and needs the full cover instead of the bands.
    file: "openaikey-step7-crear-clave.gif",
    start: 117, end: 126, regions: KEYS_DIALOG,
  },
  {
    // Choosing the project the key belongs to.
    file: "openaikey-step8-elegir-proyecto.gif",
    start: 126.5, end: 134, regions: KEYS_DROPDOWN,
  },
  {
    // The key, shown once.
    file: "openaikey-step9-copiar-clave.gif",
    start: 137, end: 150, regions: KEYS_REVEALED,
  },
  {
    // The key now listed, with its value no longer retrievable.
    file: "openaikey-step10-clave-listada.gif",
    start: 151.5, end: 154, regions: KEYS_TABLE,
  },
];

fs.mkdirSync(OUT_DIR, { recursive: true });

for (const step of simpleSteps) {
  const filterComplex = buildPixelateFilterComplex({
    crop: CROP,
    regions: step.regions,
    fps: 10,
    outputWidth: 960,
  });
  const outPath = path.join(OUT_DIR, step.file);
  console.log(`-> ${step.file} (${step.start}s-${step.end}s, ${step.regions.length} region(s))`);
  encodeSegmentToGif({ sourcePath, outPath, start: step.start, end: step.end, filterComplex });
}

console.log(`\nDone. ${simpleSteps.length} GIFs written to ${OUT_DIR}`);
