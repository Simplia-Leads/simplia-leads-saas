// One-time editor: cuts the existing Google Calendar/Gmail (Google Cloud
// Console OAuth setup) Loom recording into baby-step GIFs, cropped to
// content-only and with sensitive data PIXELATED (mosaic, surgically, over
// only the actual sensitive text) — same technique and same governing rule
// as scripts/video/edit-outlook-loom-gifs.mjs, applied fresh to a new video:
// never cut a moment just because something sensitive is on screen; a value
// the tutorial has the viewer copy/use (the OAuth Client ID) gets a partial
// reveal; a value that's merely incidentally visible but never discussed
// (personal account names/emails in a hover tooltip, an account picker, or
// a warning screen) gets full pixelation, no reveal.
//
// Run once: node scripts/video/edit-gmail-loom-gifs.mjs <path-to-source.mp4>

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
  console.error("Usage: node edit-gmail-loom-gifs.mjs <path-to-downloaded-source.mp4>");
  process.exit(1);
}

// Same recording setup as the Outlook video (same browser window, same
// monitor) — the identical crop box applies directly, verified live before
// trusting it.
const CROP = { w: 1855, h: 785, x: 65, y: 183 };

// The Loom recorder's own floating widget appears at a DIFFERENT position
// in nearly every scene of this recording (unlike the Outlook video, where
// it stayed pinned to one corner) — it isn't draggable-and-forgotten here,
// it visibly relocates between pages. Chasing it per-scene would be a large
// time cost for a purely cosmetic concern (it is recording-tool chrome, not
// sensitive data — the same category as the Outlook video's WIDGET_COVER).
// Deliberate decision: leave it unredacted in this video.

// --- Regions, all CROP-relative, measured with real pixel/crop checks ---

// Google Cloud's account-switcher hover tooltip (top-right avatar) — the
// Google Cloud Console equivalent of Azure's badge/dropdown: shows the
// real signed-in name + email. Never discussed in the video (the presenter
// just hovers briefly to show "you're logged in"), so full cover, no
// reveal — same treatment as the Outlook dropdown's own identity line.
const ACCOUNT_TOOLTIP_FULL = { x: 1420, y: 78, w: 405, h: 50 };

// OAuth consent screen's "Información de contacto" field — an ACTIVE form
// field the tutorial has the viewer fill in, but the specific email typed
// here isn't a reference value anyone needs to read partially (unlike the
// Client ID below) — it's the presenter's own personal work email,
// incidental to the demonstration. Full cover.
const CONTACT_EMAIL_FULL = { x: 425, y: 460, w: 410, h: 35 };

// The OAuth Client ID — explicitly copied into SimpliaLeads later in this
// same video, so it gets the partial-reveal treatment everywhere it
// appears: the natural token boundary is the dash after the 12-digit
// numeric prefix ("392362385292-"), which this reveal width lands on
// exactly in every one of the four places the ID shows up below.
// "Se creó el cliente de OAuth" modal: ID wraps across 3 lines; the first
// line (the numeric prefix) is left unredacted by simply not covering it.
const OAUTH_MODAL_L2_PIXELATE = { x: 875, y: 421, w: 335, h: 21 };
const OAUTH_MODAL_L3_PIXELATE = { x: 875, y: 448, w: 335, h: 18 };
// Client detail page ("ID de cliente para Aplicación web"): the SAME ID
// appears twice — once in the breadcrumb (single line) and once in the
// "Additional information" panel (wrapped across 3 lines again).
const DETAIL_BREADCRUMB_PIXELATE = { x: 538, y: 84, w: 550, h: 20 };
const DETAIL_PANEL_L2_PIXELATE = { x: 1425, y: 319, w: 360, h: 21 };
const DETAIL_PANEL_L3_PIXELATE = { x: 1425, y: 346, w: 360, h: 20 };
// "Clientes" list page: the ID column is already truncated by the table's
// own layout to "392362385292-ve02..." — pixelating past the dash covers
// the remainder (including the "...") with no extra width needed.
const LIST_ID_PIXELATE = { x: 1474, y: 312, w: 100, h: 20 };
// SimpliaLeads' own "Google Calendar y Gmail" integration form. Real
// serious bug found verifying this: this field's row REFLOWS partway
// through the window the field is on screen (confirmed by direct pixel
// measurement — the value row sits at crop-relative y:555-565 early on
// and y:441-451 later, a ~110px shift, likely because an early leftover
// value from a previous session gets replaced by the real pasted ID and
// something above it collapses) — a narrow, fixed-position partial-reveal
// box measured only against the early layout left the real ID fully
// exposed, unredacted, once the page reflowed; caught only by inspecting
// the GIF's own tail frame directly, not by the periodic spot-checks that
// had sampled only the early, not-yet-reflowed state. There is also a
// SECOND, different real Client ID value visible in this same field early
// in the window (apparent leftover data being replaced) — this box covers
// either value indiscriminately. Switched from a narrow partial-reveal box
// to one generous full-cover box spanning the field's entire possible
// vertical range in both layout states, with margin; it also incidentally
// covers part of the (non-sensitive) OAuth Redirect URL field above in the
// early state and the (already self-masked) Client Secret field below in
// the late state — both harmless over-coverage, not a privacy concern.
const SIMPLIALEADS_CLIENTID_FULL = { x: 560, y: 425, w: 715, h: 155 };

// Google's "Selecciona una cuenta" account picker, reached when the
// presenter clicks "Conectar con Google" — far more accounts than the
// Outlook equivalent (8 real personal Gmail accounts, several belonging to
// other real people, visible at once). None of this is discussed in the
// video (the presenter just picks one), so full cover — one tall region
// spanning every row's name+email column, deliberately NOT reaching into
// the icons on the left or the "Sesión cerrada" labels on the right, which
// stay fully legible (same "surgical, not panel-wide" rule as the Outlook
// dropdown fix).
// Real bug found verifying this region against a scrolled frame: the list
// of 12 accounts is TALLER than the dialog's viewport, so it scrolls — the
// y:160 starting point (measured only against the unscrolled, top-of-list
// view) left rows that scroll UP above that point completely exposed
// (confirmed live: "PAOLO BERTINI" / bertinipaolo8@gmail.com and a second
// appearance of "Justin Gomezcoello" were both visible, unredacted, in a
// scrolled frame). Extended to the full crop height — the "Iniciar sesión
// con Google" / "Selecciona una cuenta" header text sits well left of
// x:980, so this never touches it even when nothing is scrolled. The same
// scrolled frame also showed an email ("justin.gomezcoello@
// simpliaconsulting.com") extending to x:1327 — past the old width's
// x:1260 right edge — so the width grew too, comfortably short of the
// "Sesión cerrada" labels, which start at x:1435.
const PICK_ACCOUNT_FULL = { x: 980, y: 0, w: 440, h: 785 };

// "Google no ha verificado esta aplicación" warning screen: the OAuth
// consent screen's own contact email (same value as CONTACT_EMAIL_FULL
// above, flowing through from that earlier step) appears twice as a
// clickable mailto link. Same treatment: full cover, not discussed.
const UNVERIFIED_EMAIL_1 = { x: 546, y: 343, w: 386, h: 22 };
const UNVERIFIED_EMAIL_2 = { x: 546, y: 565, w: 386, h: 22 };

// Final permissions-selection screen: the Google account actually used to
// authorize (a different, disposable test account from the picker list,
// not the presenter's own) shown top-left, plus the same developer-contact
// email repeated inside the orange warning banner.
const ACCOUNT_IDENTITY_FULL = { x: 322, y: 366, w: 220, h: 20 };
const DEV_EMAIL_ORANGE_FULL = { x: 1005, y: 287, w: 385, h: 22 };

const OAUTH_ID_REGIONS = [OAUTH_MODAL_L2_PIXELATE, OAUTH_MODAL_L3_PIXELATE];
const DETAIL_ID_REGIONS = [DETAIL_BREADCRUMB_PIXELATE, DETAIL_PANEL_L2_PIXELATE, DETAIL_PANEL_L3_PIXELATE];
const LIST_ID_REGIONS = [LIST_ID_PIXELATE];

// Same buffer technique as the Outlook pipeline (see scene-timeline.mjs for
// the full rationale and the real under-redaction bug it was built to
// prevent): every multi-scene step below straddles its scene changes with
// a window that pixelates the union of both scenes' regions, so the exact
// transition frame never has to be known precisely.
const TRANSITION_BUFFER = 0.5;

const simpleSteps = [
  { file: "gcal-step1-buscar-google-cloud.gif", start: 0, end: 16, redactions: [] },
  { file: "gcal-step3-crear-proyecto.gif", start: 28, end: 54, redactions: [] },
  {
    // Real exposure bug found verifying this step's own TAIL frame: the
    // "Se creó el cliente de OAuth" modal (full Client ID) actually
    // appears around t=137, a good 3s before the assumed 140s boundary —
    // this step's own last ~3s had been showing it completely unredacted,
    // since this step defines zero redaction boxes. Moved the boundary
    // back to the verified-safe t=136.5 (confirmed clean one second
    // earlier, at t=136).
    file: "gcal-step5-crear-cliente-oauth.gif", start: 99, end: 136.5, redactions: [],
  },
  { file: "gcal-step7-habilitar-gmail-api.gif", start: 164, end: 190, redactions: [] },
  {
    // Real exposure bug found TWICE verifying this step's own TAIL frame.
    // First pass: assumed 210s, but the SimpliaLeads form (real Client ID)
    // was already exposed there. Moved to 209.4 (a direct source.mp4 scan
    // at that timestamp showed only a blank loading page) — but the
    // REGENERATED GIF's own actual last frame at 209.4 STILL showed the
    // fully-loaded, fully-exposed form, meaning the two-pass GIF encode's
    // effective cut point doesn't line up with a plain source.mp4 frame
    // grab at the same nominal timestamp (never fully explained; direct
    // scans at 209.6/209.8 showed blank/loaded while the GIF's own 209.4
    // tail disagreed). Rather than keep chasing the exact frame, moved
    // the shared boundary well earlier, to 207.0 — solidly inside the
    // confirmed-clean tab-switch blip that runs ~206.5-209.5, verified via
    // direct frame grabs at 206.0/206.5/207.0/207.5/208.0/208.5/209.0/209.2
    // (all clean blip, no sensitive content). Costs ~2.4s of step9's
    // full-cover redaction box appearing slightly before the real form
    // does — harmless, since there's nothing to see under it either way.
    file: "gcal-step8-habilitar-calendar-api.gif", start: 190, end: 207, redactions: [],
  },
  {
    // Real exposure bug found verifying this step's own TAIL frame (full
    // frame-by-frame decode, not a spot sample): the account-picker screen
    // (step10's real content) was already fully rendered by relative
    // frame ~156/160 (~absolute 222.5s), before this file's assumed 223s
    // end. First fix (moved end to 222.0) then uncovered a SECOND, worse
    // bug: step10's own first ~1s+ (verified across several frames, not a
    // single-frame flash) still shows this SAME SimpliaLeads form, but
    // re-rendered with a THIRD, previously-unseen, fully exposed Client ID
    // ("392362385292-ve026te67s68s36qcrb8l5j5ibtd00p6...") that this
    // step's own redaction (just SIMPLIALEADS_CLIENTID_FULL) doesn't miss,
    // but step10's (just PICK_ACCOUNT_FULL/email regions) does. The
    // boundary between "form" and "account picker" isn't a clean instant
    // cut here — same defensive-union fix as the step10/step11 pair below:
    // BOTH region sets applied to BOTH files' entire duration, since
    // neither set obscures anything real on the other page (verified
    // above: PICK_ACCOUNT_FULL/email regions sit to the right/below of the
    // form's actual fields; SIMPLIALEADS_CLIENTID_FULL sits to the left of
    // the account list's real text).
    file: "gcal-step9-pegar-credenciales.gif",
    start: 207, end: 222,
    redactions: [SIMPLIALEADS_CLIENTID_FULL, PICK_ACCOUNT_FULL, UNVERIFIED_EMAIL_1, UNVERIFIED_EMAIL_2],
  },
  {
    // 8 real personal Google accounts, listed at once — verified the list
    // doesn't scroll (beyond the vertical scroll already handled by
    // PICK_ACCOUNT_FULL's height) across this whole window.
    // Real boundary bug found verifying this step's own TAIL frame: the
    // "Google no ha verificado esta aplicación" warning screen actually
    // starts around t=236.7, a good second before this file's assumed
    // 238s end — its own email mentions were left completely unredacted
    // in this file's last ~1.3s. Rather than chase the exact transition
    // frame (fast, hard to pin precisely), both region sets are applied to
    // BOTH this file and step11's for their entire duration: neither set
    // overlaps anything real on the OTHER page (PICK_ACCOUNT_FULL sits at
    // x:980+, right of all text on the warning page; the warning page's
    // own email regions sit at x:546-932, left of the account list) — so
    // covering both unconditionally is a safe no-op wherever a region
    // doesn't apply, with no need to know exactly when the real page
    // changes underneath it. Start also moved earlier (223 -> 222, see
    // step9's comment above) to absorb the real step9/step10 transition,
    // and SIMPLIALEADS_CLIENTID_FULL added to this file too — see step9's
    // comment above for the second real bug that forced it.
    file: "gcal-step10-elegir-cuenta.gif",
    start: 222, end: 238,
    redactions: [PICK_ACCOUNT_FULL, UNVERIFIED_EMAIL_1, UNVERIFIED_EMAIL_2, SIMPLIALEADS_CLIENTID_FULL],
  },
  {
    // See gcal-step10's comment above — same fix, same reasoning, applied
    // in the other direction in case this file's own start lands a little
    // early relative to the real transition.
    file: "gcal-step11-advertencia-no-verificada.gif",
    start: 238, end: 248,
    redactions: [UNVERIFIED_EMAIL_1, UNVERIFIED_EMAIL_2, PICK_ACCOUNT_FULL],
  },
];

const multiPartSteps = [
  {
    // "Te damos la bienvenida" (Google Cloud welcome) through the
    // presenter hovering the account avatar to confirm identity, then back
    // to the plain welcome screen — shown, not cut, with the tooltip
    // itself pixelated for the ~6s it's actually on screen.
    file: "gcal-step2-confirmar-cuenta.gif",
    parts: buildBufferedParts(
      [
        { time: 16, regions: [] },
        { time: 19.3, regions: [ACCOUNT_TOOLTIP_FULL] },
        { time: 25.5, regions: [], end: 28 },
      ],
      TRANSITION_BUFFER
    ),
  },
  {
    // OAuth consent screen setup ("Información de la app" → "Público" →
    // "Información de contacto") — only the contact-email field itself
    // needs covering; everything before it is generic checklist UI.
    file: "gcal-step4-configurar-consentimiento.gif",
    parts: buildBufferedParts(
      [
        { time: 54, regions: [] },
        { time: 96, regions: [CONTACT_EMAIL_FULL], end: 99 },
      ],
      TRANSITION_BUFFER
    ),
  },
  {
    // Restores the full "here's your Client ID" sequence instead of
    // showing just one screen of it: the creation modal (3-line wrapped
    // ID), the "Clientes" list page (ID truncated in a table column, shown
    // TWICE — the presenter bounces back to it), the client detail page
    // (the same ID in both the breadcrumb and a second 3-line panel, also
    // shown twice, with a ~2.3s browser-tab glitch in the source footage
    // in between that needs no redaction of its own — just bookmark
    // tiles, nothing sensitive). Real sequencing bug caught here during
    // verification: a first pass assumed a simple modal→detail→list order
    // and got it backwards (list actually comes first, detail later, and
    // both recur) — confirmed only by sampling every second of this
    // window directly against the source, not by estimating from a
    // coarse 5-second-interval survey. Start moved from an assumed 140 to
    // the verified-real 136.5 (see gcal-step5's comment — the modal
    // actually appears ~3s earlier than first assumed).
    file: "gcal-step6-copiar-client-id.gif",
    parts: buildBufferedParts(
      [
        { time: 136.5, regions: OAUTH_ID_REGIONS },
        { time: 145, regions: [] },
        { time: 147, regions: LIST_ID_REGIONS },
        { time: 153, regions: DETAIL_ID_REGIONS },
        { time: 156, regions: [] },
        { time: 158.5, regions: DETAIL_ID_REGIONS },
        { time: 161.3, regions: LIST_ID_REGIONS, end: 164 },
      ],
      TRANSITION_BUFFER
    ),
  },
  {
    // The final permission-selection/consent screen, then the redirect
    // back to SimpliaLeads and its success confirmation.
    file: "gcal-step12-autorizar-acceso.gif",
    parts: buildBufferedParts(
      [
        { time: 248, regions: [ACCOUNT_IDENTITY_FULL, DEV_EMAIL_ORANGE_FULL] },
        { time: 254, regions: [], end: 266 },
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
