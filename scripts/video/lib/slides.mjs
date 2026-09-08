// Renders Brand V2 concept slides as short ANIMATED video clips (not static
// stills) using Playwright's own screen recording — the page runs real CSS
// keyframe animations (drifting background blobs, staggered fade/slide-in
// reveals timed across the shot's narration) and Playwright records it live,
// producing a .webm clip exactly as long as the shot needs.
//
// Why motion instead of a held frame: a static image for 15-20s while the
// narration plays reads as dead air — the first version of this pipeline did
// exactly that and it was rejected in review for feeling flat. Real product
// intro/explainer videos keep *something* moving even on a "slide" beat.
//
// Bullets carry real icon graphics (lib/icons.mjs) and reveal at the EXACT
// second their anchor word is spoken (build-video.mjs resolves that from
// Edge TTS's word-boundary timing, lib/edge-narration.mjs) — not an even
// guess across the shot's duration. A right-side panel of dimmed icon cards
// mirrors each left-side bullet and "lights up" at that same instant, both
// filling the empty space a text-only slide left and reinforcing the sync
// visually. Rejected in review once already for both of these gaps.
//
// These slides carry the "why" of a video (concept, benefit, checklist);
// scripts/video/lib/app-capture.mjs carries the "how" (real app footage,
// with a spotlight and cursor over it). A video's shot list decides, per
// shot, which of the two to use.
//
// Each slide picks a THEME (lib/themes.mjs) — one identity, several looks, so
// a 26-video catalog doesn't render as one endless video. The layout (title /
// bullets / chapter) is chosen per shot and is independent of the theme.

import { chromium } from "playwright";
import { mkdir, stat, rename, rm } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { iconSvg } from "./icons.mjs";
import { BRAND, ENTRANCE_KEYFRAMES, getTheme } from "./themes.mjs";

export const SLIDE_WIDTH = 1920;
export const SLIDE_HEIGHT = 1080;

const hashOf = (payload) => createHash("sha256").update(JSON.stringify(payload)).digest("hex").slice(0, 24);

const fileExists = async (filePath) => {
    try {
        await stat(filePath);
        return true;
    } catch {
        return false;
    }
};

const escapeHtml = (text) =>
    String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Ambient motion + entrance keyframes for a slide's theme. The ambient layer
 * never stops for the whole shot — a frame that finishes animating and then
 * sits still while narration continues reads as dead air, which is what got
 * the first version of this pipeline rejected in review.
 */
const motionCssFor = (theme) => `${theme.ambient.css}\n${ENTRANCE_KEYFRAMES}`;

/**
 * Builds the HTML for a "title" slide: animated wordmark + headline +
 * optional subheadline over drifting brand-color blobs, plus a handful of
 * large low-opacity icons floating in the empty margins so the frame never
 * reads as bare even with just a few lines of text on it.
 */
const titleSlideHtml = ({ eyebrow, headline, subheadline, decorativeIcons = [], theme: themeKey }) => {
    const theme = getTheme(themeKey);
    const positions = [
        { top: "10%", left: "8%", size: 120, dur: "13s" },
        { top: "68%", left: "12%", size: 90, dur: "10s" },
        { top: "16%", left: "84%", size: 100, dur: "11s" },
        { top: "72%", left: "82%", size: 130, dur: "14s" },
    ];
    const floaters = decorativeIcons
        .slice(0, positions.length)
        .map((icon, i) => {
            const p = positions[i];
            return `<div class="floater" style="top:${p.top};left:${p.left};animation-duration:${p.dur};animation-delay:${(i * 0.6).toFixed(1)}s;">${iconSvg(icon, { size: p.size, color: theme.accent })}</div>`;
        })
        .join("\n      ");
    return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { margin:0; padding:0; box-sizing:border-box; }
  html,body { width:${SLIDE_WIDTH}px; height:${SLIDE_HEIGHT}px; background:${theme.bg}; font-family: Arial, Helvetica, sans-serif; overflow:hidden; }
  .stage { position:relative; width:100%; height:100%; display:flex; align-items:center; justify-content:center; }
  ${motionCssFor(theme)}
  .floater { position:absolute; opacity:.14; animation-name: floatIconSlow; animation-timing-function: ease-in-out; animation-iteration-count: infinite; animation-direction: alternate; z-index:0; }
  .content { position:relative; z-index:1; display:flex; flex-direction:column; align-items:center; gap:36px; }
  .wordmark { font-size:64px; font-weight:800; letter-spacing:-1px; opacity:0; animation: fadeInDown .7s ease-out .1s forwards; }
  .wordmark .simplia { color:${theme.wordmarkInk}; }
  .wordmark .leads {
    background: linear-gradient(90deg, ${BRAND.violet}, ${BRAND.violetSecondary}, ${BRAND.violet});
    background-size: 200% auto; -webkit-background-clip:text; background-clip:text; -webkit-text-fill-color:transparent;
    animation: fadeInDown .7s ease-out .1s forwards, shine 3s linear 1.2s infinite;
  }
  .bar { width:0; height:8px; border-radius:999px; background: linear-gradient(90deg, ${BRAND.violet}, ${BRAND.violetSecondary}); animation: drawBar .6s ease-out .6s forwards; }
  .eyebrow { font-size:28px; letter-spacing:4px; text-transform:uppercase; color:${theme.accent}; font-weight:700; opacity:0; animation: fadeInUp .6s ease-out 1s forwards; }
  .headline { font-size:76px; font-weight:800; color:${theme.ink}; text-align:center; max-width:1500px; line-height:1.15; opacity:0; animation: fadeInUp .7s ease-out 1.3s forwards; }
  .subheadline { font-size:34px; color:${theme.inkSoft}; text-align:center; max-width:1300px; line-height:1.4; opacity:0; animation: fadeInUp .7s ease-out 1.7s forwards; }
</style></head>
<body>
  <div class="stage">
    ${theme.ambient.html}
    ${floaters}
    <div class="content">
      <div class="wordmark"><span class="simplia">Simplia</span><span class="leads">Leads</span></div>
      <div class="bar"></div>
      ${eyebrow ? `<div class="eyebrow">${escapeHtml(eyebrow)}</div>` : ""}
      <div class="headline">${escapeHtml(headline)}</div>
      ${subheadline ? `<div class="subheadline">${escapeHtml(subheadline)}</div>` : ""}
    </div>
  </div>
</body></html>`;
};

/**
 * Builds the HTML for a "bullets" slide: headline + bullet list on the left
 * (each with an icon badge), mirrored by a right-side stack of dimmed icon
 * cards that light up in sync — both sides reveal at the exact second their
 * `revealAtSeconds` says the anchor word is spoken.
 */
const bulletsSlideHtml = ({ headline, bullets, theme: themeKey }) => {
    const theme = getTheme(themeKey);
    const leftItemsHtml = bullets
        .map(({ text, icon, revealAtSeconds }) => `<div class="bullet" style="animation-delay:${revealAtSeconds.toFixed(2)}s">`
            + `<div class="badge">${iconSvg(icon, { size: 22, color: "#FFFFFF" })}</div>`
            + `<div class="bullet-text">${escapeHtml(text)}</div>`
            + `</div>`)
        .join("\n      ");
    const rightCardsHtml = bullets
        .map(({ icon, revealAtSeconds }) => `<div class="card" style="animation-delay:${revealAtSeconds.toFixed(2)}s">`
            + `<div class="card-icon">${iconSvg(icon, { size: 44, color: "#FFFFFF" })}</div>`
            + `</div>`)
        .join("\n      ");
    return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { margin:0; padding:0; box-sizing:border-box; }
  html,body { width:${SLIDE_WIDTH}px; height:${SLIDE_HEIGHT}px; background:${theme.bg}; font-family: Arial, Helvetica, sans-serif; overflow:hidden; }
  .stage { position:relative; width:100%; height:100%; display:flex; padding:90px 120px; gap:70px; }
  ${motionCssFor(theme)}
  .left { position:relative; z-index:1; flex:1 1 56%; display:flex; flex-direction:column; gap:44px; }
  .top { display:flex; align-items:center; gap:24px; opacity:0; animation: fadeInDown .5s ease-out forwards; }
  .wordmark-small { font-size:32px; font-weight:800; letter-spacing:-0.5px; }
  .wordmark-small .simplia { color:${theme.wordmarkInk}; }
  .wordmark-small .leads { color:${theme.accent}; }
  .headline { font-size:56px; font-weight:800; color:${theme.ink}; line-height:1.2; max-width:1100px; opacity:0; animation: fadeInUp .6s ease-out .3s forwards; }
  .bullets { display:flex; flex-direction:column; gap:32px; margin-top:8px; }
  .bullet { display:flex; align-items:center; gap:24px; opacity:0; animation: slideInLeft .5s ease-out forwards; }
  .badge { flex:0 0 auto; width:52px; height:52px; border-radius:16px; display:flex; align-items:center; justify-content:center; background: ${theme.cardBg}; box-shadow: 0 8px 20px rgba(119,58,251,.35); animation: pulse .5s ease-out; }
  .bullet-text { font-size:36px; color:${theme.inkStrong}; line-height:1.35; max-width:900px; }
  .right { position:relative; z-index:1; flex:1 1 34%; display:flex; flex-direction:column; justify-content:center; gap:26px; }
  .card { display:flex; align-items:center; justify-content:center; height:110px; border-radius:22px; background: ${theme.cardBg}; box-shadow: 0 14px 30px rgba(7,29,79,.18); opacity:.32; filter:grayscale(1); transform: translateX(24px) scale(.86); animation: cardLightUp .6s ease-out forwards; }
</style></head>
<body>
  <div class="stage">
    ${theme.ambient.html}
    <div class="left">
      <div class="top"><div class="wordmark-small"><span class="simplia">Simplia</span><span class="leads">Leads</span></div></div>
      <div class="headline">${escapeHtml(headline)}</div>
      <div class="bullets">
        ${leftItemsHtml}
      </div>
    </div>
    <div class="right">
      ${rightCardsHtml}
    </div>
  </div>
</body></html>`;
};

/**
 * Builds the HTML for a "chapter" slide: an oversized ghost numeral, a
 * left-aligned headline that unmasks left-to-right, and optional chips
 * previewing what the video covers. Deliberately asymmetric and typographic,
 * where "title" is centered and symmetric — the two read as different videos
 * even though they share the wordmark, palette and type.
 */
const chapterSlideHtml = ({ index, eyebrow, headline, subheadline, chips = [], theme: themeKey }) => {
    const theme = getTheme(themeKey);
    const chipsHtml = chips
        .map((chip, i) => `<div class="chip" style="animation-delay:${(2 + i * 0.22).toFixed(2)}s">${escapeHtml(chip)}</div>`)
        .join("\n        ");
    return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { margin:0; padding:0; box-sizing:border-box; }
  html,body { width:${SLIDE_WIDTH}px; height:${SLIDE_HEIGHT}px; background:${theme.bg}; font-family: Arial, Helvetica, sans-serif; overflow:hidden; }
  .stage { position:relative; width:100%; height:100%; display:flex; flex-direction:column; justify-content:center; padding:0 150px; }
  ${motionCssFor(theme)}
  .ghost {
    position:absolute; right:96px; top:50%; transform:translateY(-50%); z-index:0;
    font-size:520px; font-weight:800; letter-spacing:-14px; line-height:1;
    color:transparent; -webkit-text-stroke:3px ${theme.accent}4D;
    opacity:0; animation: fadeInUp 1.1s ease-out .2s forwards;
  }
  .content { position:relative; z-index:1; display:flex; flex-direction:column; gap:30px; max-width:1250px; }
  .wordmark { font-size:34px; font-weight:800; letter-spacing:-0.5px; opacity:0; animation: fadeInDown .6s ease-out .1s forwards; }
  .wordmark .simplia { color:${theme.wordmarkInk}; }
  .wordmark .leads { color:${theme.accent}; }
  .eyebrow { font-size:27px; letter-spacing:5px; text-transform:uppercase; color:${theme.accent}; font-weight:700; opacity:0; animation: fadeInUp .6s ease-out .7s forwards; }
  .headline { font-size:96px; font-weight:800; color:${theme.ink}; line-height:1.08; opacity:0; animation: unmaskRight .9s cubic-bezier(.2,.7,.3,1) 1s forwards; }
  .rule { width:0; height:8px; border-radius:999px; background: linear-gradient(90deg, ${BRAND.violet}, ${BRAND.violetSecondary}); animation: drawBar .6s ease-out 1.6s forwards; }
  .sub { font-size:36px; color:${theme.inkSoft}; line-height:1.4; max-width:1150px; opacity:0; animation: fadeInUp .7s ease-out 1.75s forwards; }
  .chips { display:flex; gap:18px; flex-wrap:wrap; margin-top:10px; }
  .chip {
    font-size:26px; font-weight:700; color:${theme.ink}; padding:14px 26px; border-radius:999px;
    border:2px solid ${theme.accent}66; background:${theme.accent}1A;
    opacity:0; animation: popIn .5s ease-out forwards;
  }
</style></head>
<body>
  <div class="stage">
    ${theme.ambient.html}
    ${index ? `<div class="ghost">${escapeHtml(index)}</div>` : ""}
    <div class="content">
      <div class="wordmark"><span class="simplia">Simplia</span><span class="leads">Leads</span></div>
      ${eyebrow ? `<div class="eyebrow">${escapeHtml(eyebrow)}</div>` : ""}
      <div class="headline">${escapeHtml(headline)}</div>
      <div class="rule"></div>
      ${subheadline ? `<div class="sub">${escapeHtml(subheadline)}</div>` : ""}
      ${chips.length ? `<div class="chips">\n        ${chipsHtml}\n      </div>` : ""}
    </div>
  </div>
</body></html>`;
};

const LAYOUTS = {
    title: titleSlideHtml,
    bullets: bulletsSlideHtml,
    chapter: chapterSlideHtml,
};

export const SLIDE_KINDS = Object.keys(LAYOUTS);

let sharedBrowser = null;
export const closeSlideBrowser = async () => {
    if (sharedBrowser) {
        await sharedBrowser.close();
        sharedBrowser = null;
    }
};

const getBrowser = async () => {
    if (!sharedBrowser) sharedBrowser = await chromium.launch({ headless: true });
    return sharedBrowser;
};

/**
 * Renders one slide as an animated .webm clip held for `durationSeconds`,
 * cached by a hash of its spec + duration so re-running the pipeline after
 * an unrelated change doesn't re-record unchanged slides.
 *
 * @param {object} spec - For "title": { kind, eyebrow?, headline, subheadline?, decorativeIcons? }.
 *                        For "bullets": { kind, headline, bullets: [{text, icon, revealAtSeconds}] } —
 *                        revealAtSeconds is resolved by build-video.mjs from real word-boundary timing.
 * @param {number} durationSeconds - how long the clip must run (audio-driven — see build-video.mjs)
 * @param {string} cacheDir
 * @returns {Promise<{ path: string, cached: boolean }>}
 */
export const renderAnimatedSlide = async (spec, durationSeconds, cacheDir) => {
    await mkdir(cacheDir, { recursive: true });
    // Round to the nearest quarter-second so trivial float jitter in measured
    // audio duration doesn't bust the cache for an identical-looking clip.
    const roundedDuration = Math.ceil(durationSeconds * 4) / 4;
    const key = hashOf({ spec, roundedDuration });
    const outPath = path.join(cacheDir, `${key}.webm`);
    if (await fileExists(outPath)) return { path: outPath, cached: true };

    const layout = LAYOUTS[spec.kind];
    if (!layout) throw new Error(`slides.mjs: layout desconocido "${spec.kind}". Disponibles: ${SLIDE_KINDS.join(", ")}`);
    const html = layout(spec);

    const recordDir = path.join(cacheDir, `_recording_${key}`);
    await mkdir(recordDir, { recursive: true });

    const browser = await getBrowser();
    const context = await browser.newContext({
        viewport: { width: SLIDE_WIDTH, height: SLIDE_HEIGHT },
        recordVideo: { dir: recordDir, size: { width: SLIDE_WIDTH, height: SLIDE_HEIGHT } },
    });
    const page = await context.newPage();
    await page.setContent(html, { waitUntil: "load" });
    // Small buffer past the target so the later ffmpeg mux (which trims to
    // the audio's exact length) never runs short of video frames.
    await page.waitForTimeout(Math.ceil(roundedDuration * 1000) + 500);
    const video = page.video();
    await context.close(); // recording only flushes to disk once the context closes
    const recordedPath = await video.path();
    await rename(recordedPath, outPath);
    await rm(recordDir, { recursive: true, force: true }).catch(() => {});

    return { path: outPath, cached: false };
};
