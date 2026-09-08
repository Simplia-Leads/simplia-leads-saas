// Records the REAL app as video, with on-screen guidance drawn over it:
// a spotlight that dims everything except the element being talked about, a
// synthetic cursor that glides to it, label chips, and check notes — every
// beat fired at the exact second its word is spoken (build-video.mjs resolves
// those times from Edge TTS word boundaries, same mechanism the slides use).
//
// Why this exists even though lib/capture.mjs argued against screen recording:
// that argument was about matching a reference video's bitrate with Ken Burns
// stills, and it is simply wrong for a video whose whole job is teaching WHERE
// things are. A still of a sidebar cannot show a user that clicking
// "Integraciones" takes them somewhere; footage can. Stills remain the right
// tool for shots that merely illustrate a concept — both live here, chosen
// per shot.
//
// Playwright renders no mouse pointer into its recordings, so a real click
// would be invisible: the cursor here is a drawn element we move ourselves,
// which is also why it can be brand-colored and leave a click pulse.
//
// The recording necessarily includes app boot/settle time before the
// choreography can start. Rather than trying to start the recorder late
// (impossible — it starts with the context), we measure that pre-roll and
// return it, and build-video.mjs trims it off with ffmpeg's -ss.

import { mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { BRAND } from "./themes.mjs";
import { injectSupabaseSession } from "./capture.mjs";

export const CAPTURE_WIDTH = 1920;
export const CAPTURE_HEIGHT = 1080;

/** Extra seconds recorded past the narration so the mux never runs short of frames. */
const TAIL_SECONDS = 0.6;

/**
 * Installed into the page once, after the app has settled. Everything it
 * creates is appended to <html> (outside React's root) so a re-render can
 * never wipe the guidance layer mid-shot.
 */
const installOverlay = (palette) => {
    const style = document.createElement("style");
    style.textContent = `
    #sl-guide { position:fixed; inset:0; z-index:2147483000; pointer-events:none; font-family: Arial, Helvetica, sans-serif; }
    #sl-spot {
      position:fixed; border-radius:14px; opacity:0;
      border:3px solid ${palette.accent};
      box-shadow: 0 0 0 9999px rgba(0,11,58,.60), 0 0 34px 6px ${palette.accent}99;
      transition: left .55s cubic-bezier(.4,0,.2,1), top .55s cubic-bezier(.4,0,.2,1),
                  width .55s cubic-bezier(.4,0,.2,1), height .55s cubic-bezier(.4,0,.2,1), opacity .35s ease;
    }
    #sl-spot.on { opacity:1; }
    #sl-label {
      position:fixed; opacity:0; transform: translateY(8px);
      background: linear-gradient(135deg, ${palette.violet}, ${palette.violetSecondary});
      color:#fff; font-size:26px; font-weight:700; padding:14px 22px; border-radius:14px;
      box-shadow: 0 14px 34px rgba(0,11,58,.45); white-space:nowrap;
      transition: opacity .3s ease, transform .3s ease, left .55s cubic-bezier(.4,0,.2,1), top .55s cubic-bezier(.4,0,.2,1);
    }
    #sl-label.on { opacity:1; transform: translateY(0); }
    #sl-cursor {
      position:fixed; width:26px; height:26px; margin:-13px 0 0 -13px; border-radius:50%;
      background: ${palette.accent}; border:3px solid #fff; opacity:0;
      box-shadow: 0 6px 18px rgba(0,11,58,.5);
      transition: left .62s cubic-bezier(.34,.8,.3,1), top .62s cubic-bezier(.34,.8,.3,1), opacity .3s ease;
    }
    #sl-cursor.on { opacity:1; }
    #sl-ping {
      position:fixed; width:26px; height:26px; margin:-13px 0 0 -13px; border-radius:50%;
      border:3px solid ${palette.accent}; opacity:0;
    }
    @keyframes slPing { 0% { transform:scale(1); opacity:.9; } 100% { transform:scale(3.4); opacity:0; } }
    #sl-notes { position:fixed; left:56px; bottom:56px; display:flex; flex-direction:column; gap:16px; }
    .sl-note {
      display:flex; align-items:center; gap:14px; opacity:0; transform: translateX(-26px);
      background:#fff; color:${palette.navyDeep}; font-size:27px; font-weight:600;
      padding:16px 26px; border-radius:16px; box-shadow: 0 16px 38px rgba(0,11,58,.28);
      transition: opacity .4s ease, transform .4s ease;
    }
    .sl-note.on { opacity:1; transform: translateX(0); }
    .sl-note i { width:14px; height:14px; border-radius:50%; background:${palette.accent}; display:block; }
    #sl-outro {
      position:fixed; inset:0; opacity:0; background:${palette.navyDeep};
      display:flex; flex-direction:column; align-items:center; justify-content:center; gap:26px;
      transition: opacity .7s ease;
    }
    #sl-outro.on { opacity:1; }
    #sl-outro .wm { font-size:62px; font-weight:800; letter-spacing:-1px; color:#fff; }
    #sl-outro .wm span { color:${palette.violetSecondary}; }
    #sl-outro .msg { font-size:34px; color:#A9B6D4; text-align:center; max-width:1200px; line-height:1.4; }
  `;
    document.documentElement.appendChild(style);

    const root = document.createElement("div");
    root.id = "sl-guide";
    root.innerHTML = `
    <div id="sl-spot"></div>
    <div id="sl-label"></div>
    <div id="sl-ping"></div>
    <div id="sl-cursor"></div>
    <div id="sl-notes"></div>
    <div id="sl-outro"><div class="wm">Simplia<span>Leads</span></div><div class="msg"></div></div>
  `;
    document.documentElement.appendChild(root);

    const $ = (id) => document.getElementById(id);

    // The setup clicks that put the app into the right state (choosing a date
    // range, opening a tab) leave a focus ring behind, which reads on camera as
    // a stray selection the narration never explains.
    document.activeElement?.blur?.();

    // Scrolls an element to the vertical center of the viewport before any
    // geometry read. Without this, a field below the fold (most of them, on
    // long settings pages) gets a spotlight box computed from its off-screen
    // position — invisible on camera. "instant" (not "smooth") because a
    // smooth scroll is still animating when the very next line reads
    // getBoundingClientRect(); browsers flush layout synchronously on that
    // read, so an instant scroll's new position is reliably in place by then.
    const scrollIntoViewIfNeeded = (el) => {
        const r = el.getBoundingClientRect();
        const margin = 24;
        const inView = r.top >= margin && r.bottom <= window.innerHeight - margin;
        if (!inView) el.scrollIntoView({ behavior: "instant", block: "center", inline: "nearest" });
    };

    // `nth` (0-based) picks the Nth match of `selector` via querySelectorAll,
    // for when the target isn't uniquely selectable by CSS alone (e.g. "the
    // second .grid on this tab") — native CSS has no ":nth-of-class", and
    // :nth-of-type counts ALL same-tag siblings, not just class-matching ones,
    // so it silently picks the wrong element instead of failing loudly.
    const resolve = (selector, nth) => {
        if (!nth) return document.querySelector(selector);
        return document.querySelectorAll(selector)[nth] ?? null;
    };

    window.__sl = {
        spotlight(selector, label, pad, pos, nth) {
            const el = resolve(selector, nth);
            if (!el) return false;
            scrollIntoViewIfNeeded(el);
            const r = el.getBoundingClientRect();
            const p = pad ?? 10;
            const spot = $("sl-spot");
            spot.style.left = `${r.left - p}px`;
            spot.style.top = `${r.top - p}px`;
            spot.style.width = `${r.width + p * 2}px`;
            spot.style.height = `${r.height + p * 2}px`;
            spot.classList.add("on");

            const chip = $("sl-label");
            if (label) {
                chip.textContent = label;
                const chipW = Math.min(560, label.length * 15 + 44);
                if (pos === "below" || pos === "above") {
                    // For an element sitting in a row of siblings (a tab bar), a chip
                    // placed beside it covers the very neighbours being explained.
                    chip.style.left = `${Math.min(Math.max(24, r.left - p), window.innerWidth - chipW - 24)}px`;
                    chip.style.top = pos === "below" ? `${r.bottom + p + 16}px` : `${Math.max(18, r.top - p - 76)}px`;
                } else {
                    // Prefer the right side; fall back to the left when it would clip.
                    const right = r.right + p + 22;
                    const fitsRight = right + chipW < window.innerWidth - 24;
                    chip.style.left = fitsRight ? `${right}px` : `${Math.max(24, r.left - p - 22 - chipW)}px`;
                    chip.style.top = `${Math.max(18, r.top + r.height / 2 - 30)}px`;
                }
                chip.classList.add("on");
            } else {
                chip.classList.remove("on");
            }
            return true;
        },
        cursorTo(selector, nth) {
            const el = resolve(selector, nth);
            if (!el) return false;
            scrollIntoViewIfNeeded(el);
            const r = el.getBoundingClientRect();
            const c = $("sl-cursor");
            c.style.left = `${r.left + r.width / 2}px`;
            c.style.top = `${r.top + r.height / 2}px`;
            c.classList.add("on");
            return true;
        },
        ping(selector, nth) {
            const el = resolve(selector, nth);
            if (!el) return false;
            const r = el.getBoundingClientRect();
            const ping = $("sl-ping");
            ping.style.left = `${r.left + r.width / 2}px`;
            ping.style.top = `${r.top + r.height / 2}px`;
            ping.style.animation = "none";
            void ping.offsetWidth; // restart the animation
            ping.style.animation = "slPing .7s ease-out";
            return true;
        },
        note(text) {
            const wrap = $("sl-notes");
            const item = document.createElement("div");
            item.className = "sl-note";
            item.innerHTML = `<i></i><span></span>`;
            item.querySelector("span").textContent = text;
            wrap.appendChild(item);
            requestAnimationFrame(() => item.classList.add("on"));
        },
        clear() {
            $("sl-spot").classList.remove("on");
            $("sl-label").classList.remove("on");
            $("sl-cursor").classList.remove("on");
        },
        clearNotes() {
            $("sl-notes").innerHTML = "";
        },
        outro(message) {
            const o = $("sl-outro");
            o.querySelector(".msg").textContent = message ?? "";
            o.classList.add("on");
        },
        /** Replaces on-screen text so an internal test account never ships in a customer-facing video. */
        redact(pairs) {
            for (const { selector, text } of pairs) {
                document.querySelectorAll(selector).forEach((el) => {
                    el.textContent = text;
                });
            }
        },
        /** Hides internal-only chrome (operational warnings, debug banners) that would confuse a customer. */
        hide(selectors) {
            for (const selector of selectors) {
                document.querySelectorAll(selector).forEach((el) => {
                    el.style.display = "none";
                });
            }
        },
    };
    return true;
};

const waitUntilOffset = async (t0, offsetSeconds) => {
    const remaining = t0 + offsetSeconds * 1000 - Date.now();
    if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
};

/**
 * Records one shot of the live app.
 *
 * @param {object} opts
 * @param {import('playwright').Browser} opts.browser
 * @param {string} opts.appUrl        - e.g. https://leads.simpliaconsulting.com
 * @param {string} opts.supabaseUrl
 * @param {object} opts.session       - a real session from capture.mjs's mintSessionForEmail
 * @param {string} opts.route         - path to open, e.g. "/" or "/ayuda"
 * @param {number} opts.durationSeconds - the narration's real length; the clip must cover it
 * @param {Array<object>} opts.steps  - choreography, each { atSeconds, action, ... }
 * @param {string} opts.outPath
 * @param {Array<{selector:string,text:string}>} [opts.redactions]
 * @param {string[]} [opts.hides]     - selectors to hide before filming (internal-only chrome)
 * @param {Array<object>} [opts.setup] - actions run BEFORE t0 (so they land in the trimmed
 *                                       pre-roll and never appear on camera): getting the app
 *                                       into the state the shot needs — a date range that
 *                                       actually has data, a tab already open. Playwright-only
 *                                       selector syntax (text=, >>) IS allowed here, unlike in
 *                                       `steps`, because nothing resolves these in-page.
 * @param {number} [opts.preSettleMs] - wait before running setup
 * @param {number} [opts.settleMs]    - wait after setup, before t0
 * @param {string} [opts.waitForSelector]
 * @returns {Promise<{path: string, preRollSeconds: number, warnings: string[]}>}
 */
export const recordAppShot = async ({
    browser,
    appUrl,
    supabaseUrl,
    session,
    route,
    durationSeconds,
    steps = [],
    outPath,
    redactions = [],
    hides = [],
    setup = [],
    preSettleMs = 6000,
    settleMs = 9000,
    waitForSelector = null,
}) => {
    await mkdir(path.dirname(outPath), { recursive: true });
    const recordDir = `${outPath}__rec`;
    await mkdir(recordDir, { recursive: true });

    const warnings = [];
    const context = await browser.newContext({
        viewport: { width: CAPTURE_WIDTH, height: CAPTURE_HEIGHT },
        recordVideo: { dir: recordDir, size: { width: CAPTURE_WIDTH, height: CAPTURE_HEIGHT } },
        deviceScaleFactor: 1,
    });
    const startedAt = Date.now();

    try {
        await injectSupabaseSession(context, supabaseUrl, session);
        const page = await context.newPage();
        await page.goto(new URL(route, appUrl).toString(), { waitUntil: "domcontentloaded", timeout: 60000 });
        if (waitForSelector) {
            await page.waitForSelector(waitForSelector, { timeout: 20000 }).catch(() => {
                warnings.push(`no apareció "${waitForSelector}" en ${route}`);
            });
        }
        await page.waitForTimeout(preSettleMs);

        for (const action of setup) {
            try {
                if (action.action === "click") await page.click(action.selector, { timeout: 10000 });
                else if (action.action === "key") await page.keyboard.press(action.key);
                else if (action.action === "wait") await page.waitForTimeout(action.ms ?? 500);
                else warnings.push(`acción de setup desconocida: ${action.action}`);
                await page.waitForTimeout(action.thenWaitMs ?? 450);
            } catch (error) {
                // A failed setup step is loud on purpose: it usually means the shot
                // filmed the wrong app state (e.g. an empty date range), which is
                // invisible in the build log but obvious — and expensive — on camera.
                warnings.push(`setup ${action.action} (${action.selector ?? action.key ?? ""}) falló: ${error.message.split("\n")[0]}`);
            }
        }

        await page.waitForTimeout(settleMs);

        await page.evaluate(installOverlay, {
            accent: BRAND.violetSecondary,
            violet: BRAND.violet,
            violetSecondary: BRAND.violetSecondary,
            navyDeep: BRAND.navyDeep,
        });
        if (redactions.length) await page.evaluate((pairs) => window.__sl.redact(pairs), redactions);
        if (hides.length) await page.evaluate((sels) => window.__sl.hide(sels), hides);

        const t0 = Date.now();
        const preRollSeconds = (t0 - startedAt) / 1000;

        for (const step of steps) {
            await waitUntilOffset(t0, step.atSeconds);
            try {
                switch (step.action) {
                    case "highlight": {
                        const ok = await page.evaluate(
                            ({ selector, label, pad, pos, nth }) => window.__sl.spotlight(selector, label, pad, pos, nth),
                            { selector: step.selector, label: step.label ?? null, pad: step.pad, pos: step.labelPos ?? null, nth: step.nth ?? 0 },
                        );
                        if (!ok) warnings.push(`selector no encontrado: ${step.selector}${step.nth ? ` [nth=${step.nth}]` : ""}`);
                        else await page.evaluate(({ s, nth }) => window.__sl.cursorTo(s, nth), { s: step.selector, nth: step.nth ?? 0 });
                        break;
                    }
                    case "click": {
                        const ok = await page.evaluate(
                            ({ selector, label, pad, pos, nth }) => window.__sl.spotlight(selector, label, pad, pos, nth),
                            { selector: step.selector, label: step.label ?? null, pad: step.pad, pos: step.labelPos ?? null, nth: step.nth ?? 0 },
                        );
                        if (!ok) {
                            warnings.push(`selector no encontrado: ${step.selector}${step.nth ? ` [nth=${step.nth}]` : ""}`);
                            break;
                        }
                        await page.evaluate(({ s, nth }) => window.__sl.cursorTo(s, nth), { s: step.selector, nth: step.nth ?? 0 });
                        // Let the cursor visibly travel before the click lands.
                        await page.waitForTimeout(620);
                        await page.evaluate(({ s, nth }) => window.__sl.ping(s, nth), { s: step.selector, nth: step.nth ?? 0 });
                        const clickTarget = step.nth ? page.locator(step.selector).nth(step.nth) : page.locator(step.selector).first();
                        await clickTarget.click({ timeout: 8000 }).catch((error) => {
                            warnings.push(`click falló en ${step.selector}: ${error.message.split("\n")[0]}`);
                        });
                        break;
                    }
                    case "note":
                        await page.evaluate((text) => window.__sl.note(text), step.text);
                        break;
                    case "clearNotes":
                        await page.evaluate(() => window.__sl.clearNotes());
                        break;
                    case "clear":
                        await page.evaluate(() => window.__sl.clear());
                        break;
                    case "outro":
                        await page.evaluate((message) => window.__sl.outro(message), step.message ?? null);
                        break;
                    default:
                        warnings.push(`acción desconocida: ${step.action}`);
                }
            } catch (error) {
                warnings.push(`paso ${step.action} (${step.selector ?? ""}) falló: ${error.message.split("\n")[0]}`);
            }
        }

        await waitUntilOffset(t0, durationSeconds + TAIL_SECONDS);
        const video = page.video();
        await context.close(); // the recording only flushes to disk once the context closes
        const recordedPath = await video.path();
        await rename(recordedPath, outPath);
        await rm(recordDir, { recursive: true, force: true }).catch(() => {});
        return { path: outPath, preRollSeconds, warnings };
    } catch (error) {
        await context.close().catch(() => {});
        await rm(recordDir, { recursive: true, force: true }).catch(() => {});
        throw error;
    }
};
