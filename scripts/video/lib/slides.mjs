// Renders Brand V2 concept slides to PNG using Playwright as a rendering
// canvas — the exact same technique scripts/docs_generation/generate_email_wordmark.mjs
// already uses (load an HTML page, screenshot it), applied here to full
// 1920x1080 video frames instead of a small logo crop.
//
// These slides carry the "why" of a video (concept, benefit, checklist);
// scripts/video/lib/capture.mjs carries the "how" (real app footage). A
// video's shot list decides, per shot, which of the two to use.

import { chromium } from "playwright";
import { mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";

const BRAND = {
    background: "#F5F5F8",
    surface: "#FFFFFF",
    navy: "#071D4F",
    navyDeep: "#000B3A",
    violet: "#773AFB",
    violetSecondary: "#8F64F4",
    border: "#DFDDED",
    muted: "#5F6F8C",
};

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
 * Builds the HTML for a "title" slide: logo + big headline + optional
 * subheadline. Used for the opening/closing card of a video.
 */
const titleSlideHtml = ({ eyebrow, headline, subheadline }) => `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { margin:0; padding:0; box-sizing:border-box; }
  html,body { width:${SLIDE_WIDTH}px; height:${SLIDE_HEIGHT}px; background:${BRAND.background}; font-family: Arial, Helvetica, sans-serif; }
  .stage { width:100%; height:100%; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:40px;
    background: radial-gradient(circle at 20% 15%, ${BRAND.violetSecondary}22, transparent 45%),
                radial-gradient(circle at 85% 85%, ${BRAND.violet}22, transparent 45%),
                ${BRAND.background}; }
  .wordmark { font-size:64px; font-weight:800; letter-spacing:-1px; }
  .wordmark .simplia { color:${BRAND.navy}; }
  .wordmark .leads { color:${BRAND.violet}; }
  .eyebrow { font-size:28px; letter-spacing:4px; text-transform:uppercase; color:${BRAND.violet}; font-weight:700; }
  .headline { font-size:76px; font-weight:800; color:${BRAND.navy}; text-align:center; max-width:1500px; line-height:1.15; }
  .subheadline { font-size:34px; color:${BRAND.muted}; text-align:center; max-width:1300px; line-height:1.4; }
  .bar { width:140px; height:8px; border-radius:999px; background: linear-gradient(90deg, ${BRAND.violet}, ${BRAND.violetSecondary}); }
</style></head>
<body>
  <div class="stage">
    <div class="wordmark"><span class="simplia">Simplia</span><span class="leads">Leads</span></div>
    <div class="bar"></div>
    ${eyebrow ? `<div class="eyebrow">${escapeHtml(eyebrow)}</div>` : ""}
    <div class="headline">${escapeHtml(headline)}</div>
    ${subheadline ? `<div class="subheadline">${escapeHtml(subheadline)}</div>` : ""}
  </div>
</body></html>`;

/**
 * Builds the HTML for a "bullets" slide: a headline plus a short bullet
 * list, used for concept explanations that aren't a literal screen to record.
 */
const bulletsSlideHtml = ({ headline, bullets }) => `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { margin:0; padding:0; box-sizing:border-box; }
  html,body { width:${SLIDE_WIDTH}px; height:${SLIDE_HEIGHT}px; background:${BRAND.background}; font-family: Arial, Helvetica, sans-serif; }
  .stage { width:100%; height:100%; display:flex; flex-direction:column; padding:100px 160px; gap:56px; }
  .top { display:flex; align-items:center; gap:24px; }
  .wordmark-small { font-size:32px; font-weight:800; letter-spacing:-0.5px; }
  .wordmark-small .simplia { color:${BRAND.navy}; }
  .wordmark-small .leads { color:${BRAND.violet}; }
  .headline { font-size:58px; font-weight:800; color:${BRAND.navy}; line-height:1.2; max-width:1500px; }
  .bullets { display:flex; flex-direction:column; gap:36px; margin-top:20px; }
  .bullet { display:flex; align-items:flex-start; gap:28px; }
  .dot { flex:0 0 auto; width:20px; height:20px; margin-top:10px; border-radius:999px; background: linear-gradient(135deg, ${BRAND.violet}, ${BRAND.violetSecondary}); }
  .bullet-text { font-size:38px; color:${BRAND.navyDeep}; line-height:1.4; max-width:1400px; }
</style></head>
<body>
  <div class="stage">
    <div class="top"><div class="wordmark-small"><span class="simplia">Simplia</span><span class="leads">Leads</span></div></div>
    <div class="headline">${escapeHtml(headline)}</div>
    <div class="bullets">
      ${bullets.map((b) => `<div class="bullet"><div class="dot"></div><div class="bullet-text">${escapeHtml(b)}</div></div>`).join("\n      ")}
    </div>
  </div>
</body></html>`;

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
 * Renders one slide to PNG, cached by a hash of its full spec so re-running
 * the pipeline after an unrelated change doesn't re-render unchanged slides.
 *
 * @param {object} spec - { kind: 'title'|'bullets', ...kind-specific fields }
 * @param {string} cacheDir
 * @returns {Promise<{ path: string, cached: boolean }>}
 */
export const renderSlide = async (spec, cacheDir) => {
    await mkdir(cacheDir, { recursive: true });
    const key = hashOf(spec);
    const outPath = path.join(cacheDir, `${key}.png`);
    if (await fileExists(outPath)) return { path: outPath, cached: true };

    const html = spec.kind === "title" ? titleSlideHtml(spec) : bulletsSlideHtml(spec);

    const browser = await getBrowser();
    const page = await browser.newPage({ viewport: { width: SLIDE_WIDTH, height: SLIDE_HEIGHT } });
    try {
        await page.setContent(html, { waitUntil: "networkidle" });
        await page.screenshot({ path: outPath });
    } finally {
        await page.close();
    }
    return { path: outPath, cached: false };
};
