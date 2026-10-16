#!/usr/bin/env node
/**
 * Records the onboarding's "cómo hacerlo" clips by walking the REAL wizard
 * with the two fictitious demo businesses (demo-businesses.mjs), filling
 * every step for real (doc docs/onboarding-cliente/REDISENO_ONBOARDING_UI_UX.md §8).
 *
 * Runs against the local dev server (the redesign is not deployed yet) with
 * a session minted for the business owner — no password involved. Each clip
 * is its own browser context; local drafts travel between clips through
 * scripts/onboarding-demo/out/state-<business>.json, so a step filled across
 * several sub-module clips (Tus números de venta) is saved once, at the end.
 *
 * Spends OpenAI (Simplia's global key) only where the real onboarding does:
 * the website analysis (save of "Tu web y redes") and "Crear mi asistente".
 * Approved 2026-10-15 for up to USD 1.40 for both businesses.
 *
 *   node --env-file=.env.qa scripts/onboarding-demo/record-onboarding-clips.mjs \
 *     --business clinica-buena-vida [--only before_start/main,sources/main]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { recordClip, encodeClip } from "./lib/clip-recorder.mjs";
import { mintSessionForEmail } from "../video/lib/capture.mjs";
import { DEMO_BUSINESSES, demoSiteUrl } from "./demo-businesses.mjs";
import { clipsFor } from "./onboarding-clip-scripts.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, "out");
const ENCODED = path.join(OUT, "onboarding-clips");
const SUPABASE_URL = process.env.SUPABASE_URL || "https://imfgvtcqisknzuyzhsur.supabase.co";
const SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_ROLE_KEY;
const APP_URL = process.env.APP_URL || "http://localhost:8080";

/** Owner e-mails of the demo trials (registered by hand through /register, 2026-10-15). */
export const DEMO_OWNERS = {
    "clinica-buena-vida": "justingomezcoello1@outlook.es",
    "estudio-contable-horizonte": "justingomezcoello@yahoo.com",
};

const args = process.argv.slice(2);
const argValue = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : null;
};
const slug = argValue("--business") || "clinica-buena-vida";
const rerecord = args.includes("--rerecord");
// Re-run only the unrecorded "after" of the selected clips (e.g. a save that failed after a good take).
const afterOnly = args.includes("--after-only");
const only = (argValue("--only") || "").split(",").map((s) => s.trim()).filter(Boolean);
const found = DEMO_BUSINESSES.find((b) => b.slug === slug);
if (!found) throw new Error(`Unknown business ${slug}`);
// The filled catalog template comes from build_demo_catalogs.py (same out/ folder).
const business = { ...found, catalogFile: path.join(OUT, found.catalogFileName) };
if (!fs.existsSync(business.catalogFile)) throw new Error(`Run python scripts/onboarding-demo/build_demo_catalogs.py first (${business.catalogFileName}).`);
if (!SERVICE_ROLE) throw new Error("Missing SUPABASE_SERVICE_ROLE (run with --env-file=.env.qa).");

const statePath = path.join(OUT, `state-${slug}.json`);
const loadState = () => (fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, "utf8")) : {});
const saveState = (state) => {
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
};

const siteUrl = demoSiteUrl(business);
// Never let the R2 address or the real owner e-mail reach the footage.
const replacements = [
    [siteUrl, `https://${business.displayUrl}`],
    [siteUrl.replace(/index\.html$/, ""), `https://${business.displayUrl}/`],
    [DEMO_OWNERS[slug], business.email],
];
const hideSelectors = ["button[aria-haspopup='dialog'].fixed"];

const route = (projectId, stage, sub) => {
    const params = new URLSearchParams({ paso: stage });
    if (sub) params.set("sub", sub);
    return `/configuracion-inicial/${projectId}?${params.toString()}`;
};

const main = async () => {
    const session = await mintSessionForEmail(SUPABASE_URL, SERVICE_ROLE, DEMO_OWNERS[slug]);
    const browser = await chromium.launch();
    const base = { browser, appUrl: APP_URL, supabaseUrl: SUPABASE_URL, session };
    let state = loadState();
    try {
        if (!state.projectId) {
            // Create the project through the real UI, then read its id from the URL.
            let projectId = null;
            await recordClip({
                ...base,
                route: "/configuracion-inicial", record: false, waitFor: "#projectName",
                rawPath: path.join(OUT, "raw", "setup.webm"),
                script: async (d) => {
                    await d.page.locator("#projectName").fill(business.name);
                    await d.page.locator("form button[type='submit']").click();
                    await d.page.waitForURL(/configuracion-inicial\/[0-9a-f-]{36}/, { timeout: 60000 });
                    projectId = d.page.url().match(/configuracion-inicial\/([0-9a-f-]{36})/)?.[1] ?? null;
                },
            });
            if (!projectId) throw new Error("No project id after creating the project.");
            state = { ...state, projectId };
            saveState(state);
            console.log(`proyecto creado: ${projectId}`);
        }

        const clips = clipsFor(business, { siteUrl });
        const manifest = state.manifest || {};
        for (const clip of clips) {
            if (only.length && !only.includes(clip.key)) continue;
            const fileBase = `${slug}--${clip.key.replace(/[/@]/g, "--")}`;
            // Shared screen filmed by the other business: run it unrecorded
            // (its own setup routine, or the clip script) plus its saves.
            if (clip.setupOnly) {
                if (afterOnly) continue;
                console.log(`preparando (sin grabar) ${clip.key}…`);
                for (const hook of [clip.setupScript ?? clip.script, clip.setupScript ? null : clip.after]) {
                    if (!hook) continue;
                    const done = await recordClip({
                        ...base, route: route(state.projectId, clip.stage, clip.sub), record: false,
                        rawPath: path.join(OUT, "raw", "setup.webm"), storageState: state.storageState, script: hook,
                    });
                    state.storageState = done.storageState;
                    saveState(state);
                }
                continue;
            }
            if (afterOnly) {
                if (!clip.after) continue;
                console.log(`solo after: ${clip.key}`);
                const done = await recordClip({
                    ...base, route: route(state.projectId, clip.stage, clip.sub), record: false,
                    rawPath: path.join(OUT, "raw", "after.webm"), storageState: state.storageState, script: clip.after,
                });
                state.storageState = done.storageState;
                saveState(state);
                continue;
            }
            console.log(`grabando ${clip.key}…`);
            const beforeHook = rerecord ? clip.rerecordBefore ?? clip.before : clip.before;
            const afterHook = rerecord ? clip.rerecordAfter : clip.after;
            if (beforeHook) {
                const prepared = await recordClip({
                    ...base, route: route(state.projectId, clip.stage, clip.sub), record: false,
                    rawPath: path.join(OUT, "raw", "before.webm"), storageState: state.storageState, script: beforeHook,
                });
                state.storageState = prepared.storageState;
                saveState(state);
            }
            const rec = await recordClip({
                ...base,
                route: route(state.projectId, clip.stage, clip.sub),
                rawPath: path.join(OUT, "raw", `${fileBase}.webm`),
                replacements, hideSelectors,
                storageState: state.storageState,
                prepare: rerecord ? clip.rerecordPrepare ?? clip.prepare : clip.prepare,
                fullWidth: Boolean(clip.fullWidth),
                script: clip.script,
            });
            state.storageState = rec.storageState;
            saveState(state);
            // Encode first: a failing save hook must never cost a good take.
            const item = await encodeClip(rec, ENCODED, fileBase);
            manifest[clip.key] = { ...item, business: slug };
            state.manifest = manifest;
            saveState(state);
            console.log(`  ${item.duration}s, ${Math.round(item.bytes.webm / 1024)} KB webm`);
            if (afterHook) {
                const done = await recordClip({
                    ...base, route: route(state.projectId, clip.stage, clip.sub), record: false,
                    rawPath: path.join(OUT, "raw", "after.webm"), storageState: state.storageState, script: afterHook,
                });
                state.storageState = done.storageState;
                saveState(state);
            }
        }
    } finally {
        await browser.close();
    }
};

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
