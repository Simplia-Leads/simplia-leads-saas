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
          #sl-caption { position:fixed; right:var(--clip-right, 24px); top:var(--clip-top, 88px); transform:translateY(-8px); opacity:0;
            background:${brand.navy}; color:#fff; font:600 17px/1.35 Inter, Arial, sans-serif; padding:10px 18px;
            border-radius:12px; box-shadow:0 10px 26px rgba(7,29,79,.35); max-width:460px; text-align:right; white-space:nowrap;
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
            // Park the drawn cursor at the field's right edge so it never hides the text being typed.
            const box = await locator.boundingBox();
            if (box) await page.evaluate(([px, py]) => window.__clip?.cursor(px, py), [box.x + box.width - 18, box.y + Math.min(box.height / 2, 22)]);
            if (clear) {
                await locator.fill("");
            }
            await locator.pressSequentially(String(text), { delay });
            await page.waitForTimeout(after);
        },
        /** Clicks a button that opens the OS file picker and answers it (no dialog in headless). */
        async uploadVia(buttonLocator, filePath, { after = 1500 } = {}) {
            const { x, y } = await point(buttonLocator);
            await page.evaluate(([px, py]) => window.__clip?.ping(px, py), [x, y]);
            const [chooser] = await Promise.all([page.waitForEvent("filechooser", { timeout: 8000 }), buttonLocator.click()]);
            await chooser.setFiles(filePath);
            await page.waitForTimeout(after);
        },
        /** Picks an option of a shadcn/Radix Select. */
        async select(triggerLocator, optionName, { after = 500 } = {}) {
            const { x, y } = await point(triggerLocator);
            await page.evaluate(([px, py]) => window.__clip?.ping(px, py), [x, y]);
            await triggerLocator.click();
            await page.waitForTimeout(400);
            await page.getByRole("option", { name: optionName, exact: true }).click();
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
        /** Scrolls so the element's top sits right under the app's sticky top bar. */
        async alignTop(locator, { after = 500 } = {}) {
            await locator.evaluate((el) => {
                const sticky = document.querySelector("header.sticky");
                const offset = (sticky?.getBoundingClientRect().height ?? 0) + 12;
                window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - offset, behavior: "smooth" });
            });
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
    // Local drafts (localStorage) carried from the previous clip: a step
    // like "Tus números de venta" is filled across four clips and saved only
    // in the last one, and each clip is its own browser context.
    storageState,
    // false = run the same session without filming (create the project, do
    // the real website save after the clip showed the display URL…).
    record = true,
    // Runs in the filmed context but BEFORE t0, so it lands in the trimmed
    // pre-roll: get the screen into its starting state off-camera.
    prepare,
    // true = keep the whole viewport width (clips that open a wide dialog,
    // like the integration guides, would be cut by the step-frame crop).
    fullWidth = false,
    script,
}) => {
    const recordDir = record ? `${rawPath}__rec` : null;
    if (record) {
        await mkdir(path.dirname(rawPath), { recursive: true });
        await mkdir(recordDir, { recursive: true });
    }
    const context = await browser.newContext({
        viewport: CLIP_VIEWPORT,
        ...(record ? { recordVideo: { dir: recordDir, size: CLIP_VIEWPORT } } : {}),
        ...(storageState ? { storageState } : {}),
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

        if (prepare) {
            await prepare(makeDirector(page));
            await page.waitForTimeout(500);
        }
        if (!record) {
            await script(makeDirector(page));
            await page.waitForTimeout(600);
            const nextState = await context.storageState();
            await context.close();
            return { storageState: nextState };
        }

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
        const crop = fullWidth
            ? { x: 0, y: 0, w: even(CLIP_VIEWPORT.width), h: even(CLIP_VIEWPORT.height) }
            : { x: even(x), y: 0, w: even(right - x), h: even(CLIP_VIEWPORT.height) };
        // Captions sit inside the app's top bar, on its empty right side:
        // bottom-left covered the field being filled, beside the title
        // covered long titles.
        await page.evaluate(({ right, top }) => {
            document.documentElement.style.setProperty("--clip-right", `${right}px`);
            document.documentElement.style.setProperty("--clip-top", `${top}px`);
        }, { right: Math.max(8, CLIP_VIEWPORT.width - (crop.x + crop.w) + 16), top: Math.max(8, Math.round(((await page.locator("header.sticky").first().boundingBox().catch(() => null))?.height ?? 64) / 2) - 20) });

        const t0 = Date.now();
        await script(makeDirector(page));
        await page.waitForTimeout(900);
        const durationSeconds = (Date.now() - t0) / 1000;

        const nextState = await context.storageState();
        const video = page.video();
        await context.close();
        await rename(await video.path(), rawPath);
        await rm(recordDir, { recursive: true, force: true }).catch(() => {});
        return { raw: rawPath, preRollSeconds: (t0 - startedAt) / 1000, durationSeconds, crop, storageState: nextState };
    } catch (error) {
        await context.close().catch(() => {});
        if (recordDir) await rm(recordDir, { recursive: true, force: true }).catch(() => {});
        throw error;
    }
};

const size = async (file) => (await stat(file)).size;

/**
 * Poster = the most detailed of 8 frames from the second half of the clip.
 * The last frame often shows the blurred "Guardando…" overlay of a save; a
 * blurred frame compresses to very little, so the largest WebP is the one
 * with the filled-in form on screen.
 */
export const pickPoster = async (mp4, durationSeconds, poster) => {
    const candidates = [];
    for (let i = 0; i < 8; i += 1) {
        const at = Math.max(0, durationSeconds * (0.45 + (0.53 * i) / 7) - 0.05);
        const file = `${poster}.cand${i}.webp`;
        await run(["-ss", at.toFixed(2), "-i", mp4, "-frames:v", "1", "-c:v", "libwebp", "-quality", "80", file]).catch(() => null);
        const bytes = await size(file).catch(() => 0);
        if (bytes) candidates.push({ file, bytes });
    }
    if (!candidates.length) throw new Error(`No poster frame could be read from ${mp4}`);
    candidates.sort((x, y) => y.bytes - x.bytes);
    await rename(candidates[0].file, poster);
    await Promise.all(candidates.slice(1).map((c) => rm(c.file, { force: true })));
};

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
    await pickPoster(mp4, durationSeconds, poster);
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
