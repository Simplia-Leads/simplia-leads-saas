// One-time editor: cuts the existing Microsoft 365/Outlook Loom recording
// (downloaded separately to scratch via yt-dlp) into baby-step GIFs, cropped
// to content-only (no browser/OS chrome) and with sensitive data PIXELATED
// (mosaic, not a solid block) — surgically, over only the actual sensitive
// text, never a whole UI panel.
//
// Governing rule (explicit user correction, applies everywhere below):
// never CUT a moment just because something sensitive is on screen — show
// it and censor the specific sensitive text instead. Within that: a value
// the tutorial explicitly asks the viewer to copy/use (Tenant ID, Client
// ID, Client Secret) gets a PARTIAL reveal (first ~8 chars visible, the
// rest pixelated) so the viewer can still tell which field is which; a
// value that's simply incidentally visible but never discussed (Object ID,
// Secret ID, personal emails/names in an account switcher or account
// picker) gets FULL pixelation, no reveal.
//
// Run once: node scripts/video/edit-outlook-loom-gifs.mjs <path-to-source.mp4>

import path from "node:path";
import { fileURLToPath } from "node:url";
import { encodeSegmentToGif } from "./lib/gif-encode.mjs";
import { buildMultiPartGif } from "./lib/multipart.mjs";
import { buildBufferedParts } from "./lib/scene-timeline.mjs";
import { buildPixelateFilterComplex } from "./lib/pixelate.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const OUT_DIR = path.join(REPO_ROOT, "docs", "onboarding-cliente", "guias-simples-integraciones", "assets");

const sourcePath = process.argv[2];
if (!sourcePath) {
  console.error("Usage: node edit-outlook-loom-gifs.mjs <path-to-downloaded-source.mp4>");
  process.exit(1);
}

// Measured once against the real 1920x1080 recording: the browser window
// never moves for the whole video, so one crop box applies to every
// segment. Height trimmed from 827 to 785 after finding a real leak:
// hovering a link makes the browser show a bottom status-bar URL preview
// that, on the Overview blade, spells out the Client ID and Object ID
// again in plain text below the old crop edge.
const CROP = { w: 1855, h: 785, x: 65, y: 183 };

// --- Regions shared across many steps, all CROP-relative --------------
const WIDGET_COVER = { x: 10, y: 95, w: 110, h: 200 }; // the Loom recorder's own floating control — not sensitive, just recording-tool chrome
const BADGE = { x: 1540, y: 0, w: 310, h: 40 }; // Azure's own top-right account/tenant badge, collapsed state

// Account-switcher dropdown (step3): three separate text blocks, measured
// individually so the redaction never touches "Sign out"/"View account"/
// "Switch directory"/"Sign in with a different account"/icons — the exact
// over-redaction the user flagged ("solo debería censurarse las cosas que
// son sensibles... no todo"). Verified live: with only these 3 boxes
// pixelated, those four UI strings and both avatar icons stay fully legible.
const NAME_EMAIL = { x: 1490, y: 144, w: 360, h: 66 }; // current account's bold name + email
const UDLA_ROW = { x: 1440, y: 334, w: 375, h: 48 }; // "Universidad de Las Américas" + its email
const JUSTIN_ROW = { x: 1440, y: 424, w: 375, h: 48 }; // "Justin Gomezcoello" + its email

// Overview blade, PRE-shift layout (the ~1.4s right after the blade loads,
// before its own "Got a second?" feedback banner auto-dismisses and the
// Essentials panel shifts up ~70px) — used only by step6.
const CLIENTID_PRESHIFT = { x: 530, y: 489, w: 295, h: 26 };
const OBJECTID_PRESHIFT = { x: 445, y: 553, w: 390, h: 25 }; // never discussed in the video — full cover, no reveal
const TENANTID_PRESHIFT = { x: 530, y: 618, w: 295, h: 28 };

// Overview blade, POST-shift layout (stable from ~t+1.4s onward, reused
// every time the viewer returns to this blade later in the recording).
const CLIENTID_POSTSHIFT = { x: 545, y: 490, w: 285, h: 22 }; // reveal = "20c76813-" (8 chars)
const OBJECTID_POSTSHIFT = { x: 455, y: 553, w: 365, h: 24 };
const TENANTID_POSTSHIFT = { x: 545, y: 619, w: 285, h: 24 }; // reveal = "e669ecd0-" (8 chars)

// Google Translate tab: the presenter pastes IDs here mid-tutorial (to
// read/verify them) — same partial-reveal rule as the Overview blade,
// since it's the exact same already-discussed values. Box pair per line
// (source box on the left, translated box on the right); the right box's
// x-offset from the left is a constant +902px, verified identical for
// every line tested.
const CLIENTID_TRANSLATE_L = { x: 160, y: 293, w: 410, h: 42 };
const CLIENTID_TRANSLATE_R = { x: 1062, y: 293, w: 410, h: 42 };
const TENANTID_TRANSLATE_L = { x: 160, y: 424, w: 410, h: 44 };
const TENANTID_TRANSLATE_R = { x: 1062, y: 424, w: 410, h: 44 };
const SECRET_TRANSLATE_L = { x: 160, y: 511, w: 500, h: 32 };
const SECRET_TRANSLATE_R = { x: 1062, y: 511, w: 500, h: 32 };

// Certificates & secrets page: the one-time Client Secret VALUE reveal.
// The Value column is explicitly what the tutorial has the viewer copy
// (partial reveal); the adjacent Secret ID column is never mentioned
// (full cover), exactly like Object ID on the Overview blade.
const SECRETVALUE_PARTIAL = { x: 1100, y: 675, w: 230, h: 26 }; // reveal = "zwI8Q~LO" (8 chars)
const SECRETID_FULL = { x: 1395, y: 673, w: 350, h: 26 };

// SimpliaLeads "Configuración inicial" form (step10's own fields, reused
// by the two restored detours that show this same page before/after step10).
const TENANTID_SIMPLIALEADS = { x: 639, y: 293, w: 276, h: 28 };
const CLIENTID_SIMPLIALEADS = { x: 639, y: 393, w: 276, h: 26 };

// Microsoft's "Pick an account" chooser: never discussed in the video at
// all (the presenter just clicks their own row) — full cover on each of
// the 3 rows' name+email text, leaving icons/"…" menus/"Use another
// account" untouched, same surgical scoping as the dropdown above.
const PICK_ROW1_FULL = { x: 748, y: 215, w: 420, h: 62 };
const PICK_ROW2_FULL = { x: 748, y: 328, w: 420, h: 62 };
const PICK_ROW3_FULL = { x: 748, y: 440, w: 420, h: 85 }; // taller: this row's name wraps to 2 lines

// Microsoft consent screen: "signed in as <email>" line at the very top,
// visible for ~1.5s before the page auto-scrolls it out of view. Not
// narrated, so full cover (same treatment as the dropdown's own identity
// line) rather than a partial reveal.
const CONSENT_EMAIL_FULL = { x: 648, y: 113, w: 505, h: 34 };

const simpleSteps = [
  { file: "azure-step1-buscar-portal.gif", start: 0, end: 16, redactions: [WIDGET_COVER] },
  { file: "azure-step2-pantalla-inicio.gif", start: 16, end: 40, redactions: [WIDGET_COVER] },
  {
    file: "azure-step4-buscar-app-registrations.gif",
    start: 56, end: 64,
    redactions: [WIDGET_COVER, BADGE],
  },
  {
    // Verified live: the Redirect URI is entered INSIDE this same "Register
    // an application" form (not a separate Authentication step afterward).
    file: "azure-step5-registrar-aplicacion.gif",
    start: 64, end: 97,
    redactions: [WIDGET_COVER, BADGE],
  },
  {
    // Shortened to the confirmed-stable pre-reflow window only — the
    // Overview blade's own "Essentials" section auto-collapses the feedback
    // banner ~1.4s in, shifting every field up ~70px (handled by step6b
    // below, which uses the post-shift coordinates for everything after).
    file: "azure-step6-copiar-ids.gif",
    start: 100, end: 101.3,
    redactions: [WIDGET_COVER, BADGE, CLIENTID_PRESHIFT, OBJECTID_PRESHIFT, TENANTID_PRESHIFT],
  },
  {
    // Real bug found verifying this pipeline: this step's own end boundary
    // (131) runs PAST the point where the source video already shows the
    // secret created, revealed and copied ("Update application
    // credentials" toast, Value/Secret ID populated) — the previously
    // published version of this GIF had the real secret value and Secret
    // ID fully exposed, unredacted, in its last ~1s, because step7's own
    // region list never anticipated that content appearing here. For most
    // of this clip "Client secrets (0)" — no row exists yet — so these two
    // boxes land on blank table space and cost nothing; only the tail
    // needs them. The reveal itself, shown start-to-finish, is step7b.
    file: "azure-step7-crear-client-secret.gif",
    start: 120, end: 131,
    redactions: [WIDGET_COVER, BADGE, SECRETVALUE_PARTIAL, SECRETID_FULL],
  },
  { file: "azure-step8-permisos-api.gif", start: 146, end: 184, redactions: [WIDGET_COVER, BADGE] },
  { file: "azure-step9-otorgar-consentimiento.gif", start: 192, end: 208, redactions: [WIDGET_COVER, BADGE] },
  {
    file: "azure-step10-pegar-credenciales.gif",
    start: 236, end: 248,
    redactions: [WIDGET_COVER, TENANTID_SIMPLIALEADS, CLIENTID_SIMPLIALEADS],
  },
  {
    // Starts once the post-reflow settle is confirmed frame-by-frame — the
    // page auto-scrolls between roughly t=258.9 and t=260.6 (the email line
    // scrolling out of view is covered by step10b below), and a redaction
    // box can't reliably track a transition that fast.
    file: "azure-step11-autorizar-microsoft.gif",
    start: 260.6, end: 269,
    redactions: [WIDGET_COVER],
  },
  { file: "azure-step12-conexion-exitosa.gif", start: 270, end: 280, redactions: [WIDGET_COVER] },
];

// --- Multi-part steps: scenes change mid-clip, so each needs its own ---
// --- region set per sub-window (see lib/multipart.mjs) -----------------

// Region sets reused by the change-point lists below.
const OVERVIEW_POSTSHIFT_REGIONS = [WIDGET_COVER, BADGE, CLIENTID_POSTSHIFT, OBJECTID_POSTSHIFT, TENANTID_POSTSHIFT];
const TRANSLATE_CLIENTID_REGIONS = [WIDGET_COVER, CLIENTID_TRANSLATE_L, CLIENTID_TRANSLATE_R];
const TRANSLATE_BOTH_IDS_REGIONS = [
  WIDGET_COVER,
  CLIENTID_TRANSLATE_L, CLIENTID_TRANSLATE_R,
  TENANTID_TRANSLATE_L, TENANTID_TRANSLATE_R,
];
const TRANSLATE_ALL_3_REGIONS = [
  WIDGET_COVER,
  CLIENTID_TRANSLATE_L, CLIENTID_TRANSLATE_R,
  TENANTID_TRANSLATE_L, TENANTID_TRANSLATE_R,
  SECRET_TRANSLATE_L, SECRET_TRANSLATE_R,
];
const CERTS_SECRET_REGIONS = [WIDGET_COVER, BADGE, SECRETVALUE_PARTIAL, SECRETID_FULL];
const SIMPLIALEADS_REGIONS = [WIDGET_COVER, TENANTID_SIMPLIALEADS, CLIENTID_SIMPLIALEADS];

// Buffer half-width for every scene-change boundary below. Real bug found
// verifying a first pass of this pipeline: a hand-measured transition
// (109.9s) was actually ~0.3s later than the real cut, so for that sliver
// of video the OUTGOING scene's region set was still active over the
// INCOMING scene's real content, leaving Tenant/Client/Object ID fully
// exposed in the published GIF. buildBufferedParts() straddles every
// change point with a window where BOTH scenes' regions are pixelated
// together, so the exact transition frame no longer has to be known —
// pixelating extra blank/irrelevant space during the buffer costs nothing.
const TRANSITION_BUFFER = 0.5;

const multiPartSteps = [
  {
    // Account-switcher dropdown: shown closed, opening, fully open (3
    // identity blocks pixelated), then closing again — restored per the
    // "censor, don't cut" correction instead of skipping the open window.
    file: "azure-step3-sesion-iniciada.gif",
    parts: buildBufferedParts(
      [
        { time: 40, regions: [WIDGET_COVER, BADGE] },
        { time: 44.4, regions: [WIDGET_COVER, BADGE, NAME_EMAIL, UDLA_ROW, JUSTIN_ROW] },
        { time: 48.8, regions: [WIDGET_COVER, BADGE], end: 53 },
      ],
      TRANSITION_BUFFER
    ),
  },
  {
    // Restores the previously-entirely-cut 101.3-120s window: the
    // presenter re-checks the Overview blade, opens Google Translate twice
    // to read the Client ID and then the Tenant ID, and lands on
    // Certificates & secrets.
    file: "azure-step6b-revisando-ids-traductor.gif",
    parts: buildBufferedParts(
      [
        { time: 101.3, regions: OVERVIEW_POSTSHIFT_REGIONS },
        { time: 107.6, regions: TRANSLATE_CLIENTID_REGIONS },
        { time: 109.9, regions: OVERVIEW_POSTSHIFT_REGIONS },
        { time: 114.6, regions: TRANSLATE_BOTH_IDS_REGIONS },
        { time: 115.7, regions: OVERVIEW_POSTSHIFT_REGIONS },
        { time: 117.6, regions: [WIDGET_COVER, BADGE], end: 120 },
      ],
      TRANSITION_BUFFER
    ),
  },
  {
    // Restores the previously-entirely-cut 131-139s window: creating the
    // client secret, its one-time value reveal, and copying it (plus the
    // Tenant/Client IDs again) via Google Translate.
    file: "azure-step7b-revelar-secreto.gif",
    parts: buildBufferedParts(
      [
        { time: 131, regions: CERTS_SECRET_REGIONS },
        { time: 133, regions: TRANSLATE_ALL_3_REGIONS },
        { time: 134.9, regions: CERTS_SECRET_REGIONS, end: 139 },
      ],
      TRANSITION_BUFFER
    ),
  },
  {
    // Restores the previously-entirely-cut 215-236s window: the presenter
    // switches back to SimpliaLeads (empty form, nothing sensitive yet),
    // re-opens the same Translate tab (still holding all 3 secrets) to
    // copy from, then returns to SimpliaLeads to paste them in.
    file: "azure-step9b-copiando-credenciales-traductor.gif",
    parts: buildBufferedParts(
      [
        { time: 215, regions: [WIDGET_COVER] },
        { time: 218.8, regions: TRANSLATE_ALL_3_REGIONS },
        { time: 230.2, regions: SIMPLIALEADS_REGIONS, end: 236 },
      ],
      TRANSITION_BUFFER
    ),
  },
  {
    // Restores the previously-entirely-cut 248-260.6s window: SimpliaLeads
    // confirms the credentials saved, the browser navigates to
    // login.microsoftonline.com, Microsoft's account picker lists the 3
    // signed-in accounts, and the consent screen begins loading.
    file: "azure-step10b-redireccion-autorizacion.gif",
    parts: buildBufferedParts(
      [
        { time: 248, regions: SIMPLIALEADS_REGIONS },
        { time: 252.3, regions: [WIDGET_COVER] },
        { time: 254.3, regions: [WIDGET_COVER, PICK_ROW1_FULL, PICK_ROW2_FULL, PICK_ROW3_FULL] },
        { time: 257.8, regions: [WIDGET_COVER] },
        { time: 258.9, regions: [WIDGET_COVER, CONSENT_EMAIL_FULL], end: 260.6 },
      ],
      TRANSITION_BUFFER
    ),
  },
];

const GIF_FPS = 10;
const GIF_WIDTH = 960;

for (const seg of simpleSteps) {
  const outPath = path.join(OUT_DIR, seg.file);
  const filterComplex = buildPixelateFilterComplex({
    crop: CROP,
    regions: seg.redactions,
    fps: GIF_FPS,
    outputWidth: GIF_WIDTH,
  });
  console.log(`-> ${seg.file} (${seg.start}s-${seg.end}s, ${seg.redactions.length} redaction box(es), pixelated)`);
  encodeSegmentToGif({ sourcePath, outPath, start: seg.start, end: seg.end, filterComplex, fps: GIF_FPS, width: GIF_WIDTH });
}

for (const seg of multiPartSteps) {
  const outPath = path.join(OUT_DIR, seg.file);
  console.log(`-> ${seg.file} (${seg.parts.length} part(s), pixelated)`);
  buildMultiPartGif({ sourcePath, outPath, crop: CROP, parts: seg.parts });
}

console.log(`Done. ${simpleSteps.length + multiPartSteps.length} GIFs written to ${OUT_DIR}`);
