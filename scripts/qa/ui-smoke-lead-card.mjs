/**
 * Prueba de UI real sobre la app desplegada: «Leads para atender», «Dónde se quedan los leads» y la ficha del
 * lead en la ventana de conversación. Entra con una sesión generada por el Admin API, sin contraseña ni correo,
 * y no cambia ningún dato: solo mira.
 *
 *   SUPABASE_SERVICE_ROLE=... TEST_EMAIL=... [CONVERSATION=96] [SHOTS_DIR=./shots] node scripts/qa/ui-smoke-lead-card.mjs
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { injectSupabaseSession, mintSessionForEmail } from "../video/lib/capture.mjs";

const APP = process.env.APP_URL || "https://simplialeads.com";
const SUPABASE_URL = "https://imfgvtcqisknzuyzhsur.supabase.co";
const EMAIL = process.env.TEST_EMAIL;
const KEY = process.env.SUPABASE_SERVICE_ROLE;
const SHOTS = process.env.SHOTS_DIR || "./shots";
if (!EMAIL || !KEY) throw new Error("Faltan TEST_EMAIL o SUPABASE_SERVICE_ROLE");
mkdirSync(SHOTS, { recursive: true });

let failures = 0;
const check = (name, ok, detail = "") => {
    if (!ok) failures += 1;
    console.log(`  ${ok ? "OK " : "MAL"} ${name}${detail ? ` - ${detail}` : ""}`);
};

const session = await mintSessionForEmail(SUPABASE_URL, KEY, EMAIL);
const browser = await chromium.launch();
const open = async (viewport, path) => {
    const context = await browser.newContext({ viewport });
    await injectSupabaseSession(context, SUPABASE_URL, session);
    const page = await context.newPage();
    const errors = [];
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
    await page.goto(`${APP}${path}`, { waitUntil: "domcontentloaded", timeout: 90000 });
    return { page, errors, context };
};
// Conocido y sin corregir a propósito: «Marcar SQL» llama a qualification-runtime-api, que no responde a CORS, así
// que ese botón nunca aparece. Activarlo pone en manos del cliente un botón que factura: lo decide el negocio.
const realErrors = (errors) => errors.filter((text) => !/favicon|ResizeObserver|Failed to load resource|qualification-runtime-api.*CORS/.test(text));

try {
    console.log("=== Seguimiento, escritorio ===");
    const desktop = await open({ width: 1440, height: 900 }, "/?tab=followup");
    // Sin `exact`: el título lleva al lado la cantidad de leads.
    const title = desktop.page.getByText("Leads para atender").first();
    await title.waitFor({ timeout: 90000 }).catch(async (error) => {
        await desktop.page.screenshot({ path: `${SHOTS}/00-sin-lista.png` });
        throw error;
    });
    check("la lista aparece", await title.isVisible());
    const buttons = desktop.page.getByRole("button", { name: "Ver ficha" });
    await buttons.first().waitFor({ timeout: 60000 }).catch(() => {});
    const count = await buttons.count();
    check("la lista tiene leads", count > 0, `${count} visibles`);
    await title.scrollIntoViewIfNeeded();
    await desktop.page.screenshot({ path: `${SHOTS}/01-leads-para-atender.png` });

    const dropoff = desktop.page.getByText("Dónde se quedan los leads", { exact: true });
    check("el dueño ve dónde se quedan", await dropoff.count() > 0);
    if (await dropoff.count()) {
        await dropoff.scrollIntoViewIfNeeded();
        await desktop.page.screenshot({ path: `${SHOTS}/02-donde-se-quedan.png` });
    }

    if (count > 0) {
        await buttons.first().scrollIntoViewIfNeeded();
        await buttons.first().click();
        const card = desktop.page.getByText("Ficha del lead", { exact: true });
        await card.waitFor({ timeout: 30000 });
        check("Ver ficha abre la ficha", await card.isVisible());
        await desktop.page.waitForTimeout(800);
        await desktop.page.screenshot({ path: `${SHOTS}/03-ficha-desde-la-lista.png` });
        const trail = desktop.page.getByRole("button", { name: /Recorrido/ });
        check("hay recorrido", await trail.count() > 0);
        if (await trail.count()) {
            await trail.click();
            await desktop.page.waitForTimeout(400);
            await desktop.page.screenshot({ path: `${SHOTS}/04-recorrido.png` });
        }
    }
    check("sin errores en la consola", realErrors(desktop.errors).length === 0, realErrors(desktop.errors).slice(0, 3).join(" | ").slice(0, 300));
    await desktop.context.close();

    if (process.env.CONVERSATION) {
        console.log("=== Enlace de los correos ===");
        const link = await open({ width: 1440, height: 900 }, `/?tab=chats&conversation=${process.env.CONVERSATION}`);
        const card = link.page.getByText("Ficha del lead", { exact: true });
        await card.waitFor({ timeout: 90000 }).catch(() => {});
        check("«Ver datos del lead» abre la ficha", await card.count() > 0);
        await link.page.waitForTimeout(800);
        await link.page.screenshot({ path: `${SHOTS}/05-enlace-del-correo.png` });
        check("sin errores en la consola", realErrors(link.errors).length === 0, realErrors(link.errors).slice(0, 3).join(" | ").slice(0, 300));
        await link.context.close();
    }

    console.log("=== Seguimiento, teléfono ===");
    const mobile = await open({ width: 390, height: 844 }, "/?tab=followup");
    const mobileTitle = mobile.page.getByText("Leads para atender").first();
    await mobileTitle.waitFor({ timeout: 90000 });
    await mobileTitle.scrollIntoViewIfNeeded();
    await mobile.page.waitForTimeout(500);
    const overflow = await mobile.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check("sin scroll horizontal en teléfono", overflow <= 1, `${overflow}px`);
    await mobile.page.screenshot({ path: `${SHOTS}/06-telefono.png` });
    await mobile.context.close();
} finally {
    await browser.close();
}
console.log(failures ? `${failures} FALLA(S)` : "TODO BIEN");
process.exitCode = failures ? 1 : 0;
