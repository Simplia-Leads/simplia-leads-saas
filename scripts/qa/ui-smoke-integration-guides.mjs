/**
 * Visual smoke test of the in-app integration guides (Integraciones and the
 * shared Google/Microsoft/Meta cards). Read-only: it opens guides and moves
 * through slides, never saves anything — safe against the Test 3 business.
 *
 * Checks what no unit test can: the guide opens, a step clip really plays,
 * nothing from the media host is downloaded before a guide is opened, it
 * works at phone width, and the console stays clean.
 *
 *   node --env-file=.env.qa scripts/qa/ui-smoke-integration-guides.mjs
 *   APP_URL (default http://localhost:8080), CAPTURE_EMAIL (Test 3 admin),
 *   SUPABASE_SERVICE_ROLE (from .env.qa), SHOTS_DIR
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { injectSupabaseSession, mintSessionForEmail } from "../video/lib/capture.mjs";

const APP = process.env.APP_URL || "http://localhost:8080";
const EMAIL = process.env.CAPTURE_EMAIL || "justin.gomezcoello@simpliaconsulting.com";
const SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_ROLE_KEY;
const SUPABASE_URL = process.env.SUPABASE_URL
    || /VITE_SUPABASE_URL=(\S+)/.exec(readFileSync(new URL("../../.env.production", import.meta.url), "utf8"))?.[1];
const SHOTS = process.env.SHOTS_DIR || "./shots/integration-guides";
mkdirSync(SHOTS, { recursive: true });
if (!SERVICE_ROLE || !SUPABASE_URL) throw new Error("Falta SUPABASE_SERVICE_ROLE (.env.qa) o SUPABASE_URL.");

const results = [];
const check = (name, ok, detail = "") => {
    results.push({ name, ok });
    console.log(`  ${ok ? "OK " : "MAL"} ${name}${detail ? ` - ${detail}` : ""}`);
};

const session = await mintSessionForEmail(SUPABASE_URL, SERVICE_ROLE, EMAIL);
const browser = await chromium.launch();

const openPage = async (viewport) => {
    const context = await browser.newContext({ viewport });
    await injectSupabaseSession(context, SUPABASE_URL, session);
    const page = await context.newPage();
    const errors = [];
    const mediaRequests = [];
    // Grafana Faro only accepts the production origin: from localhost its
    // collector is blocked by CORS, which is environment noise, not a bug.
    const noise = (text) => /faro|grafana.net|Failed to load resource: net::ERR_FAILED/i.test(text);
    page.on("console", (m) => { if (m.type() === "error" && !noise(m.text())) errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    page.on("request", (r) => { if (r.url().includes("videos.simpliaconsulting.com/guias/")) mediaRequests.push(r.url()); });
    return { context, page, errors, mediaRequests };
};

// An already-connected Google/Microsoft card collapses behind "Cambiar
// credenciales"; open it so the card (and its guide button) is visible.
const revealConnectedCards = async (page) => {
    const toggles = page.getByRole("button", { name: /Cambiar credenciales/ });
    for (let i = 0; i < await toggles.count(); i += 1) await toggles.nth(i).click().catch(() => {});
    await page.waitForTimeout(500);
};

const openGuide = async (page, nth = 0) => {
    await revealConnectedCards(page);
    await page.getByRole("button", { name: /Ver guía paso a paso/ }).nth(nth).click();
    await page.getByRole("dialog").waitFor({ timeout: 20000 });
    await page.getByRole("button", { name: /Siguiente/ }).waitFor({ timeout: 20000 });
};

const goToFirstStep = async (page) => {
    for (let i = 0; i < 6; i += 1) {
        if (await page.getByText(/^Paso 1 de \d+$/).count()) return true;
        await page.getByRole("button", { name: /Siguiente/ }).click();
        await page.waitForTimeout(400);
    }
    return (await page.getByText(/^Paso 1 de \d+$/).count()) > 0;
};

try {
    console.log(`\n=== Escritorio 1440 — ${APP}/integraciones como ${EMAIL} ===`);
    const desk = await openPage({ width: 1440, height: 900 });
    await desk.page.goto(`${APP}/integraciones`, { waitUntil: "networkidle", timeout: 60000 });
    await desk.page.waitForTimeout(2500);
    await desk.page.screenshot({ path: `${SHOTS}/01-canales.png`, fullPage: true });
    const buttons = await desk.page.getByRole("button", { name: /Ver guía paso a paso/ }).count();
    // Channel cards only render when Chatwoot answers; an outage of the
    // business's own Chatwoot is not a failure of the guides. In that case the
    // guide flow is exercised from the Correo tab, which never needs Chatwoot.
    const chatwootDown = buttons === 0 && (await desk.page.getByText(/Chatwoot no responde/).count()) > 0;
    if (chatwootDown) {
        console.log("  --  Chatwoot de este negocio no responde: se omiten las tarjetas de canales");
        await desk.page.goto(`${APP}/integraciones?tab=correo`, { waitUntil: "networkidle", timeout: 60000 });
        await desk.page.waitForTimeout(2000);
        await desk.page.screenshot({ path: `${SHOTS}/01b-correo.png`, fullPage: true });
    } else {
        check("las tarjetas de canales muestran 'Ver guía paso a paso'", buttons >= 5, `${buttons} botones`);
    }
    check("no se descarga ningún medio antes de abrir una guía", desk.mediaRequests.length === 0, `${desk.mediaRequests.length} pedidos`);

    await openGuide(desk.page, 0);
    await desk.page.waitForTimeout(1500);
    const coverLoaded = await desk.page.locator("[role=dialog] img").first().evaluate((img) => img.complete && img.naturalWidth > 0).catch(() => false);
    check("la imagen de portada carga", coverLoaded);
    await desk.page.screenshot({ path: `${SHOTS}/02-guia-portada.png` });
    check("la guía abre en la portada", (await desk.page.getByText(/^1 \/ \d+$/).count()) > 0);
    check("al abrir solo se pide la portada", desk.mediaRequests.length <= 2, `${desk.mediaRequests.length} pedidos`);

    check("se llega al paso 1", await goToFirstStep(desk.page));
    await desk.page.waitForTimeout(3500);
    const playing = await desk.page.locator("[role=dialog] video").first().evaluate((v) => !v.paused && v.currentTime > 0).catch(() => false);
    check("el clip del paso se reproduce", playing);
    await desk.page.screenshot({ path: `${SHOTS}/03-guia-paso1.png` });

    await desk.page.getByRole("button", { name: /Pausar animación/ }).click();
    const paused = await desk.page.locator("[role=dialog] video").first().evaluate((v) => v.paused);
    check("el botón Pausar detiene el clip", paused);

    await desk.page.keyboard.press("ArrowRight");
    await desk.page.waitForTimeout(500);
    check("la flecha del teclado avanza", (await desk.page.getByText(/^Paso 2 de \d+$/).count()) > 0);
    await desk.page.keyboard.press("Escape");

    for (const [tab, label] of [["correo", "Gmail / Outlook"], ["meta", "Meta Ads / CAPI"]]) {
        await desk.page.goto(`${APP}/integraciones?tab=${tab}`, { waitUntil: "networkidle", timeout: 60000 });
        await desk.page.waitForTimeout(2000);
        await revealConnectedCards(desk.page);
        const count = await desk.page.getByRole("button", { name: /Ver guía paso a paso/ }).count();
        check(`pestaña ${label}: tiene guía`, count >= 1, `${count} botones`);
        if (count) {
            await openGuide(desk.page, 0);
            await goToFirstStep(desk.page);
            await desk.page.waitForTimeout(2500);
            await desk.page.screenshot({ path: `${SHOTS}/04-guia-${tab}.png` });
            await desk.page.keyboard.press("Escape");
        }
    }
    check("consola sin errores (escritorio)", desk.errors.length === 0, desk.errors.slice(0, 3).join(" | "));
    await desk.context.close();

    console.log("\n=== Móvil 390 ===");
    const phone = await openPage({ width: 390, height: 844 });
    await phone.page.goto(`${APP}/integraciones?tab=correo`, { waitUntil: "networkidle", timeout: 60000 });
    await phone.page.waitForTimeout(2500);
    await openGuide(phone.page, 0);
    await goToFirstStep(phone.page);
    await phone.page.waitForTimeout(2500);
    await phone.page.screenshot({ path: `${SHOTS}/05-movil-paso1.png` });
    const overflow = await phone.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    check("sin scroll horizontal en móvil", !overflow);
    check("consola sin errores (móvil)", phone.errors.length === 0, phone.errors.slice(0, 3).join(" | "));
    await phone.context.close();
} finally {
    await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} OK — capturas en ${SHOTS}`);
process.exit(failed.length ? 1 : 0);
