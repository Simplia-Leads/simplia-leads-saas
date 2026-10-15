// Records one short, muted "cómo hacerlo" clip of a REAL onboarding screen,
// filled in for real by a fictitious test business (doc
// docs/onboarding-cliente/REDISENO_ONBOARDING_UI_UX.md §8).
//
// Why not scripts/video/lib/app-capture.mjs: that recorder is built for
// narrated tutorials — 1920x1080, beats timed to the voice, CSS-only
// selectors resolved inside the page. These clips have no voice, must show
// real typing, and are shown inside the step column at ~700 px, so here:
//   - the choreography is plain async Playwright code (any locator works);
//   - a drawn cursor glides to each element before it is clicked or typed in
//     (Playwright renders no pointer into recordings);
//   - the output is cropped to the step's own frame (the section labelled by
//     #onboarding-step-title), so it reads at 1:1 inside "Ver un ejemplo";
//   - text replacements run continuously (MutationObserver) so an internal
//     URL or address never reaches the footage.
//
// The recording starts with the browser context, so app boot is filmed; the
// pre-roll is measured and trimmed with ffmpeg -ss, same as app-capture.

import { spawn } from "node:child_process";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";
import { injectSupabaseSession } from "../../video/lib/capture.mjs";

export const CLIP_VIEWPORT = { width: 1100, height: 720 };
const CROP_MARGIN = 20;

const BRAND = { violet: "#773AFB", violetSoft: "#8F64F4", navy: "#071D4F" };

/** Runs in the page before any app code. */
const pageInit = ({ replacements, hideSelectors, brand }) => {
    const swap = (text) => replacements.reduce((acc, [from, to]) => acc.split(from).join(to), text);
    const scrub = (root) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const next = swap(node.nodeValue ?? "");
            if (next !== node.nodeValue) node.nodeValue = next;
        }
    };
    const install = () => {
        if (document.getElementById("sl-clip")) return;
        const style = document.createElement("style");
        style.textContent = `
          ${hideSelectors.join(",")} { visibility:hidden !important; }
          #sl-clip { position:fixed; inset:0; pointer-events:none; z-index:2147483000; }
          #sl-cursor { position:fixed; width:22px; height:22px; margin:-11px 0 0 -11px; border-radius:50%;
            background:${brand.violetSoft}; border:3px solid #fff; box-shadow:0 6px 16px rgba(7,29,79,.45);
            opacity:0; transition:left .55s cubic-bezier(.34,.8,.3,1), top .55s cubic-bezier(.34,.8,.3,1), opacity .25s; }
          #sl-cursor.on { opacity:1; }
          #sl-ping { position:fixed; width:22px; height:22px; margin:-11px 0 0 -11px; border-radius:50%;
            border:3px solid ${brand.violet}; opacity:0; }
          @keyframes slPing { 0% { transform:scale(1); opacity:.9 } 100% { transform:scale(3); opacity:0 } }
          #sl-caption { position:fixed; left:var(--clip-left, 24px); bottom:22px; transform:translateY(10px); opacity:0;
            background:${brand.navy}; color:#fff; font:600 17px/1.35 Inter, Arial, sans-serif; padding:10px 18px;
            border-radius:12px; box-shadow:0 10px 26px rgba(7,29,79,.35); max-width:440px; text-align:left;
            transition:opacity .3s, transform .3s; }
          #sl-caption.on { opacity:1; transform:translateY(0); }`;
        document.documentElement.appendChild(style);
        const root = document.createElement("div");
        root.id = "sl-clip";
        root.innerHTML = `<div id="sl-ping"></div><div id="sl-cursor"></div><div id="sl-caption"></div>`;
        document.documentElement.appendChild(root);
        scrub(document.body);
        new MutationObserver((mutations) => {
            for (const m of mutations) {
                if (m.type === "characterData" && m.target.nodeType === Node.TEXT_NODE) {
                    const next = swap(m.target.nodeValue ?? "");
                    if (next !== m.target.nodeValue) m.target.nodeValue = next;
                }
                m.addedNodes.forEach((n) => {
                    if (n.nodeType === Node.TEXT_NODE) {
                        const next = swap(n.nodeValue ?? "");
                        if (next !== n.nodeValue) n.nodeValue = next;
                    } else if (n.nodeType === Node.ELEMENT_NODE) scrub(n);
                });
            }
        }).observe(document.body, { childList: true, subtree: true, characterData: true });
        window.__clip = {
            cursor(x, y) {
                const c = document.getElementById("sl-cursor");
                c.style.left = `${x}px`;
                c.style.top = `${y}px`;
                c.classList.add("on");
            },
            ping(x, y) {
                const p = document.getElementById("sl-ping");
                p.style.left = `${x}px`;
                p.style.top = `${y}px`;
                p.style.animation = "none";
                void p.offsetWidth;
                p.style.animation = "slPing .65s ease-out";
            },
            caption(text) {
                const el = document.getElementById("sl-caption");
                if (!text) return el.classList.remove("on");
                el.textContent = text;
                el.classList.add("on");
            },
        };
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install);
    else install();
};

const run = (args) => new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, ["-hide_banner", "-y", ...args], { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (d) => { stderr += d; });
    child.on("close", (code) => (code === 0 ? resolve(stderr) : reject(new Error(stderr.slice(-1200)))));
});

const even = (n) => Math.max(2, Math.floor(n / 2) * 2);

/**
 * The director every clip script receives. All helpers take Playwright
 * locators, scroll the element into view, and move the drawn cursor first.
 */
const makeDirector = (page) => {
    const center = async (locator) => {
        await locator.scrollIntoViewIfNeeded({ timeout: 8000 });
        const box = await locator.boundingBox();
        if (!box) throw new Error("element without a box");
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    const point = async (locator) => {
        const { x, y } = await center(locator);
        await page.evaluate(([px, py]) => window.__clip?.cursor(px, py), [x, y]);
        await page.waitForTimeout(600);
        return { x, y };
    };
    return {
        page,
        pause: (ms = 700) => page.waitForTimeout(ms),
        point,
        async click(locator, { after = 700 } = {}) {
            const { x, y } = await point(locator);
            await page.evaluate(([px, py]) => window.__clip?.ping(px, py), [x, y]);
            await locator.click({ timeout: 8000 });
            await page.waitForTimeout(after);
        },
        /** Types like a person (visible keystrokes); clears the field first. */
        async type(locator, text, { delay = 55, clear = true, after = 500 } = {}) {
            const { x, y } = await point(locator);
            await page.evaluate(([px, py]) => window.__clip?.ping(px, py), [x, y]);
            await locator.click({ timeout: 8000 });
            if (clear) {
                await locator.fill("");
            }
            await locator.pressSequentially(String(text), { delay });
            await page.waitForTimeout(after);
        },
        async upload(inputLocator, filePath, { after = 1200 } = {}) {
            await inputLocator.setInputFiles(filePath);
            await page.waitForTimeout(after);
        },
        async caption(text, { hold = 0 } = {}) {
            await page.evaluate((t) => window.__clip?.caption(t), text ?? "");
            if (hold) await page.waitForTimeout(hold);
        },
        async scrollTo(locator, { after = 600 } = {}) {
            await locator.evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "center" }));
            await page.waitForTimeout(after);
        },
        async scrollTop({ after = 500 } = {}) {
            await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
            await page.waitForTimeout(after);
        },
    };
};

/**
 * @returns {Promise<{ raw: string, preRollSeconds: number, durationSeconds: number, crop: {x:number,y:number,w:number,h:number} }>}
 */
export const recordClip = async ({
    browser,
    appUrl,
    supabaseUrl,
    session,
    route,
    rawPath,
    replacements = [],
    hideSelectors = [],
    settleMs = 3500,
    waitFor = "#onboarding-step-title",
    script,
}) => {
    await mkdir(path.dirname(rawPath), { recursive: true });
    const recordDir = `${rawPath}__rec`;
    await mkdir(recordDir, { recursive: true });
    const context = await browser.newContext({
        viewport: CLIP_VIEWPORT,
        recordVideo: { dir: recordDir, size: CLIP_VIEWPORT },
        deviceScaleFactor: 1,
        locale: "es-EC",
        timezoneId: "America/Guayaquil",
    });
    const startedAt = Date.now();
    try {
        await injectSupabaseSession(context, supabaseUrl, session);
        await context.addInitScript(pageInit, { replacements, hideSelectors, brand: BRAND });
        const page = await context.newPage();
        await page.goto(new URL(route, appUrl).toString(), { waitUntil: "domcontentloaded", timeout: 60000 });
        await page.waitForSelector(waitFor, { timeout: 45000 });
        await page.waitForTimeout(settleMs);
        await page.evaluate(() => document.activeElement?.blur?.());

        const frame = page.locator("section[aria-labelledby='onboarding-step-title']").first();
        // Start with the step title at the top: the parts header above it is
        // wider than the frame (it would be cut at the edges) and redundant,
        // since the clip plays inside this very step.
        await frame.evaluate((el) => {
            const sticky = document.querySelector("header.sticky, [data-sticky-header]");
            const offset = (sticky?.getBoundingClientRect().height ?? 0) + 12;
            window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - offset, behavior: "instant" });
        });
        await page.waitForTimeout(300);
        const box = await frame.boundingBox();
        const x = Math.max(0, Math.floor((box?.x ?? 0) - CROP_MARGIN));
        const right = Math.min(CLIP_VIEWPORT.width, Math.ceil((box ? box.x + box.width : CLIP_VIEWPORT.width) + CROP_MARGIN));
        const crop = { x: even(x), y: 0, w: even(right - x), h: even(CLIP_VIEWPORT.height) };
        // Captions sit bottom-left inside the crop: the step's main button is bottom-right.
        await page.evaluate((left) => document.documentElement.style.setProperty("--clip-left", `${left}px`), crop.x + 20);

        const t0 = Date.now();
        await script(makeDirector(page));
        await page.waitForTimeout(900);
        const durationSeconds = (Date.now() - t0) / 1000;

        const video = page.video();
        await context.close();
        await rename(await video.path(), rawPath);
        await rm(recordDir, { recursive: true, force: true }).catch(() => {});
        return { raw: rawPath, preRollSeconds: (t0 - startedAt) / 1000, durationSeconds, crop };
    } catch (error) {
        await context.close().catch(() => {});
        await rm(recordDir, { recursive: true, force: true }).catch(() => {});
        throw error;
    }
};

const size = async (file) => (await stat(file)).size;

/**
 * Trims the pre-roll, crops to the step frame and encodes the same three
 * files the integration guides use (muted VP9 WebM + H.264 MP4 + WebP poster
 * of the LAST frame — the finished step reads better than an empty one).
 */
export const encodeClip = async ({ raw, preRollSeconds, durationSeconds, crop }, outDir, base) => {
    await mkdir(outDir, { recursive: true });
    const webm = path.join(outDir, `${base}.webm`);
    const mp4 = path.join(outDir, `${base}.mp4`);
    const poster = path.join(outDir, `${base}.poster.webp`);
    const trim = ["-ss", preRollSeconds.toFixed(2), "-t", durationSeconds.toFixed(2), "-i", raw];
    const vf = `crop=${crop.w}:${crop.h}:${crop.x}:${crop.y},fps=24`;
    await run([...trim, "-vf", vf, "-an", "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "38",
        "-row-mt", "1", "-deadline", "good", "-cpu-used", "2", "-pix_fmt", "yuv420p", webm]);
    await run([...trim, "-vf", vf, "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "27",
        "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4]);
    await run(["-sseof", "-0.4", "-i", mp4, "-frames:v", "1", "-c:v", "libwebp", "-quality", "80", poster]);
    return {
        kind: "clip",
        webm: path.basename(webm),
        mp4: path.basename(mp4),
        poster: path.basename(poster),
        width: crop.w,
        height: crop.h,
        duration: Math.round(durationSeconds * 10) / 10,
        bytes: { source: await size(raw), webm: await size(webm), mp4: await size(mp4), poster: await size(poster) },
    };
};
