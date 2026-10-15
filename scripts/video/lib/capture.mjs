// Captures real screenshots of the live app for a video's "how" shots,
// authenticated without ever touching a password or sending an email — same
// magiclink-mint pattern as scripts/regenerate_bot_version.mjs, applied to a
// browser context instead of a fetch call.
//
// Deliberately screenshots, not scripted cursor-driven screen recordings:
// video_guia.mp4 (the reference video) measures at 359 kbps video bitrate
// for 1080p30 — that bitrate is only achievable with long mostly-static
// frames, not continuous motion. scripts/video/build-video.mjs animates each
// screenshot with a slow ffmpeg zoompan (Ken Burns) instead, which matches
// that style and is far more robust than choreographing live clicks against
// a production app that can change under us between runs.

import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";
import { mkdir } from "node:fs/promises";
import path from "node:path";

/**
 * Mints a real Supabase session for `email` via the Admin API's magiclink
 * flow, redeemed server-side — no email is ever sent, no password is read
 * or changed. Requires SUPABASE_SERVICE_ROLE_KEY (never exposed to the
 * browser; used only here, server-side in this Node process).
 */
export const mintSessionForEmail = async (supabaseUrl, serviceRoleKey, email) => {
    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
    const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    if (linkError) throw new Error(`generateLink falló para ${email}: ${linkError.message}`);
    const hashedToken = linkData.properties?.hashed_token;
    if (!hashedToken) throw new Error(`generateLink no devolvió hashed_token para ${email}.`);
    const { data: verifyData, error: verifyError } = await admin.auth.verifyOtp({
        type: "magiclink",
        token_hash: hashedToken,
    });
    if (verifyError) throw new Error(`verifyOtp falló para ${email}: ${verifyError.message}`);
    if (!verifyData.session) throw new Error(`verifyOtp no devolvió sesión para ${email}.`);
    return verifyData.session;
};

/** Extracts the Supabase project ref from its URL — used to build the exact localStorage key supabase-js reads on boot. */
const projectRefFrom = (supabaseUrl) => new URL(supabaseUrl).hostname.split(".")[0];

/**
 * Registers an init script so the app's own Supabase client finds a valid
 * session the instant it boots — no login form, no `page.fill`, so a UI
 * redesign of the login screen can never break capture.
 *
 * Since 2026-09-30 the app keeps auth in **sessionStorage** under a per-tab
 * key `sb-<tab-id>-auth-token`, the tab id itself cached in sessionStorage as
 * `sl-tab-id` (src/lib/supabase.ts, docs/operacion/SESION_POR_PESTANA.md).
 * Injecting only the old localStorage `sb-<project-ref>-auth-token` key —
 * what this helper did until 2026-10-15 — silently left every capture on the
 * login screen. Both are written: the legacy key is harmless.
 */
export const injectSupabaseSession = async (context, supabaseUrl, session) => {
    const legacyKey = `sb-${projectRefFrom(supabaseUrl)}-auth-token`;
    const serialized = JSON.stringify(session);
    await context.addInitScript(
        ({ legacy, value }) => {
            const tabId = "capture-tab";
            window.sessionStorage.setItem("sl-tab-id", tabId);
            window.sessionStorage.setItem(`sb-${tabId}-auth-token`, value);
            window.localStorage.setItem(legacy, value);
        },
        { legacy: legacyKey, value: serialized },
    );
};

/**
 * Opens a fresh authenticated context, navigates to `appUrl + routePath`,
 * waits for network to settle, and screenshots it.
 *
 * @returns {Promise<string>} the screenshot path
 */
export const captureAppScreenshot = async ({
    browser,
    appUrl,
    supabaseUrl,
    session,
    routePath,
    outPath,
    viewport = { width: 1920, height: 1080 },
    waitForSelector = null,
    postNavigateDelayMs = 1200,
}) => {
    await mkdir(path.dirname(outPath), { recursive: true });
    const context = await browser.newContext({ viewport });
    await injectSupabaseSession(context, supabaseUrl, session);
    const page = await context.newPage();
    try {
        await page.goto(new URL(routePath, appUrl).toString(), { waitUntil: "networkidle", timeout: 45000 });
        if (waitForSelector) await page.waitForSelector(waitForSelector, { timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(postNavigateDelayMs);
        await page.screenshot({ path: outPath });
    } finally {
        await context.close();
    }
    return outPath;
};
