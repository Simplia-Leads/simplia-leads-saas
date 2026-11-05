/**
 * Prueba de UI real sobre la app desplegada: el aviso «El asistente no pudo responder» y los dos motivos nuevos de
 * «Leads para atender». Crea incidentes de prueba en un negocio de PRUEBA, mira la app como su dueño y los borra al
 * final, aunque algo falle. No llama a ningún modelo. Nunca se corre contra un negocio real.
 *
 *   SUPABASE_SERVICE_ROLE=... TEST_EMAIL=... ORGANIZATION_ID=... CONVERSATIONS=83,96 [TRIAL_EMAIL=... TRIAL_ORGANIZATION_ID=...] \
 *     [SHOTS_DIR=./shots] node scripts/qa/ui-smoke-assistant-incident.mjs
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { injectSupabaseSession, mintSessionForEmail } from "../video/lib/capture.mjs";

const APP = process.env.APP_URL || "https://simplialeads.com";
const SUPABASE_URL = "https://imfgvtcqisknzuyzhsur.supabase.co";
const KEY = process.env.SUPABASE_SERVICE_ROLE;
const EMAIL = process.env.TEST_EMAIL;
const ORGANIZATION = process.env.ORGANIZATION_ID;
const [FAILED_CONVERSATION, HOURS_CONVERSATION] = (process.env.CONVERSATIONS || "").split(",");
const TRIAL_EMAIL = process.env.TRIAL_EMAIL;
const TRIAL_ORGANIZATION = process.env.TRIAL_ORGANIZATION_ID;
const SHOTS = process.env.SHOTS_DIR || "./shots";
const TAG = "qa-ui-aviso";
if (!KEY || !EMAIL || !ORGANIZATION || !HOURS_CONVERSATION) throw new Error("Faltan SUPABASE_SERVICE_ROLE, TEST_EMAIL, ORGANIZATION_ID o CONVERSATIONS");
mkdirSync(SHOTS, { recursive: true });

let failures = 0;
const check = (name, ok, detail = "") => {
    if (!ok) failures += 1;
    console.log(`  ${ok ? "OK " : "MAL"} ${name}${detail ? ` - ${detail}` : ""}`);
};
const rest = async (method, query, body) => {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/assistant_incidents${query}`, {
        method,
        headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", Prefer: "return=minimal" },
        body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) throw new Error(`${method} assistant_incidents: ${response.status} ${await response.text()}`);
};
const cleanup = () => rest("DELETE", `?detail=like.*${TAG}*`);

// Conocido y sin corregir a propósito: «Marcar SQL» llama a qualification-runtime-api, que no responde a CORS.
const realErrors = (errors) => errors.filter((text) => !/favicon|ResizeObserver|Failed to load resource|qualification-runtime-api.*CORS/.test(text));

const browser = await chromium.launch();
const open = async (email, viewport) => {
    const session = await mintSessionForEmail(SUPABASE_URL, KEY, email);
    const context = await browser.newContext({ viewport });
    await injectSupabaseSession(context, SUPABASE_URL, session);
    const page = await context.newPage();
    const errors = [];
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
    await page.goto(`${APP}/?tab=followup`, { waitUntil: "domcontentloaded", timeout: 90000 });
    return { page, errors, context };
};
const banner = (page) => page.getByRole("alert").filter({ hasText: "El asistente no pudo responder" });

await cleanup();
try {
    await rest("POST", "", [
        { organization_id: ORGANIZATION, conversation_id: FAILED_CONVERSATION, kind: "model_failed", detail: `You exceeded your current quota ${TAG}` },
        { organization_id: ORGANIZATION, conversation_id: FAILED_CONVERSATION, kind: "model_failed", detail: `You exceeded your current quota ${TAG}` },
        { organization_id: ORGANIZATION, conversation_id: HOURS_CONVERSATION, kind: "out_of_hours", detail: `mañana a las 09:00 ${TAG}` },
    ]);

    console.log("=== Dueño del negocio, escritorio ===");
    const desktop = await open(EMAIL, { width: 1440, height: 900 });
    await banner(desktop.page).first().waitFor({ timeout: 90000 }).catch(() => {});
    const text = await banner(desktop.page).first().textContent().catch(() => "");
    check("el aviso aparece", /El asistente no pudo responder 2 mensajes en las últimas 24 horas/.test(text || ""), text || "(no apareció)");
    check("dice qué hacer", /Tu cuenta de OpenAI se quedó sin saldo: recárgala/.test(text || ""));
    await desktop.page.screenshot({ path: `${SHOTS}/01-aviso-escritorio.png` });

    const title = desktop.page.getByText("Leads para atender").first();
    await title.waitFor({ timeout: 60000 });
    await title.scrollIntoViewIfNeeded();
    const failed = desktop.page.getByText("El asistente no pudo responder", { exact: true }).first();
    const hours = desktop.page.getByText("Escribió fuera de horario", { exact: true }).first();
    await failed.waitFor({ timeout: 60000 }).catch(() => {});
    check("la lista muestra el motivo del fallo", await failed.isVisible().catch(() => false));
    // La lista enseña 8 filas y fuera de horario va después de lo más urgente: puede quedar tras «Ver los N».
    const seeAll = desktop.page.getByRole("button", { name: /^Ver los \d+$/ });
    if (await seeAll.count()) await seeAll.click();
    await hours.scrollIntoViewIfNeeded().catch(() => {});
    check("la lista muestra fuera de horario", await hours.isVisible().catch(() => false));
    await desktop.page.screenshot({ path: `${SHOTS}/02-lista-motivos.png` });

    const link = desktop.page.getByRole("link", { name: "Ver esos clientes" });
    check("el botón lleva a Seguimiento", (await link.getAttribute("href")) === "/?tab=followup");
    check("sin errores en la consola", realErrors(desktop.errors).length === 0, realErrors(desktop.errors).join(" | ").slice(0, 300));
    await desktop.context.close();

    console.log("=== Dueño del negocio, teléfono ===");
    const phone = await open(EMAIL, { width: 390, height: 844 });
    await banner(phone.page).first().waitFor({ timeout: 90000 }).catch(() => {});
    check("el aviso aparece en el teléfono", await banner(phone.page).first().isVisible().catch(() => false));
    const overflow = await phone.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check("sin desplazamiento horizontal", overflow <= 0, `${overflow}px`);
    await phone.page.screenshot({ path: `${SHOTS}/03-aviso-telefono.png` });
    await phone.context.close();

    if (TRIAL_EMAIL && TRIAL_ORGANIZATION) {
        console.log("=== Prueba gratuita: la clave es de Simplia, no se le pide nada ===");
        await rest("POST", "", [{ organization_id: TRIAL_ORGANIZATION, conversation_id: "qa-ui-aviso-trial", kind: "model_failed", detail: `You exceeded your current quota ${TAG}` }]);
        const trial = await open(TRIAL_EMAIL, { width: 1440, height: 900 });
        await trial.page.waitForLoadState("networkidle", { timeout: 60000 }).catch(() => {});
        await trial.page.waitForTimeout(4000);
        check("sin aviso en prueba gratuita", await banner(trial.page).count() === 0);
        await trial.context.close();
    }
} finally {
    await cleanup();
    await browser.close();
}
console.log(failures ? `\n${failures} comprobaciones fallaron` : "\nTodo bien");
process.exitCode = failures ? 1 : 0;
