/**
 * Smoke test ampliado sobre la app DESPLEGADA — respaldo automatizado del
 * catálogo scripts/qa/war-room/testCatalog.mjs (los casos con automated:true
 * son justamente los que este script ejerce).
 *
 * Dos bloques:
 *  1) Público, sin credenciales — siempre corre.
 *  2) Autenticado — requiere TEST_EMAIL/TEST_PASSWORD (mismo patrón que
 *     ui-smoke-catalogo.mjs); si no están seteadas, se salta con un aviso
 *     claro en vez de fallar en falso o fingir que pasó.
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const APP = process.env.APP_URL || "https://simplia-leads-saas.gerencia-49f.workers.dev";
const USER = process.env.TEST_EMAIL;
const PASS = process.env.TEST_PASSWORD;
const SHOTS = process.env.SHOTS_DIR || "./shots";
mkdirSync(SHOTS, { recursive: true });

const results = [];
const check = (name, ok, extra = "") => {
    results.push({ name, ok, extra });
    console.log(`${ok ? "ok  " : "FAIL"} - ${name}${extra ? ` (${extra})` : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const consoleErrors = [];
page.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text()); });
page.on("pageerror", (error) => consoleErrors.push(String(error)));

console.log(`\n=== Bloque público (${APP}) ===`);

await page.goto(`${APP}/login`, { waitUntil: "networkidle", timeout: 30000 });
check("AUTH-01: /login carga el formulario", await page.locator('input[type="email"]').isVisible());
await page.screenshot({ path: `${SHOTS}/full-01-login.png` });

await page.goto(`${APP}/register`, { waitUntil: "networkidle", timeout: 30000 });
check("AUTH-03: /register carga el formulario de prueba gratuita", await page.locator("form").first().isVisible());

await page.goto(`${APP}/forgot-password`, { waitUntil: "networkidle", timeout: 30000 });
check("AUTH-04: /forgot-password carga", await page.locator('input[type="email"]').isVisible());

await page.goto(`${APP}/terminos`, { waitUntil: "networkidle", timeout: 30000 });
const terminosText = await page.locator("body").innerText();
check("legal: /terminos muestra el documento SL-LEGAL-001", terminosText.includes("Términos y Condiciones"));

// Todo lo anterior debe quedar limpio de errores de consola ANTES de forzar
// una ruta inexistente a propósito: NotFound.tsx hace su propio
// console.error() deliberado, que no es un bug — no debe contaminar el
// conteo de errores reales de las páginas anteriores.
check("sin errores de consola en el bloque público (antes de forzar un 404)", consoleErrors.length === 0, consoleErrors.slice(0, 5).join(" ~ "));

await page.goto(`${APP}/ruta-que-no-existe-12345`, { waitUntil: "networkidle", timeout: 30000 });
check("ruta desconocida no revienta (NotFound o redirect, nunca pantalla en blanco)", (await page.locator("body").innerText()).trim().length > 0);

console.log(`\n=== Bloque autenticado ===`);
if (!USER || !PASS) {
    console.log("  SALTADO: define TEST_EMAIL y TEST_PASSWORD para correr este bloque (mismo patrón que ui-smoke-catalogo.mjs).");
} else {
    consoleErrors.length = 0; // el 404 deliberado de arriba no debe contaminar este bloque
    await page.goto(`${APP}/login`, { waitUntil: "networkidle", timeout: 30000 });
    await page.fill('input[type="email"]', USER);
    await page.fill('input[type="password"]', PASS);
    await page.click('button[type="submit"]');
    await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 20000 }).catch(() => {});
    check("AUTH-01: login redirige fuera de /login", !page.url().includes("/login"));

    await page.goto(`${APP}/ajustes/actividad`, { waitUntil: "networkidle", timeout: 30000 });
    check("AJU-02: /ajustes/actividad carga la tabla de actividad", await page.getByText("Actividad de tu negocio").isVisible().catch(() => false));
    await page.screenshot({ path: `${SHOTS}/full-02-actividad.png` });

    await page.goto(`${APP}/ayuda`, { waitUntil: "networkidle", timeout: 30000 });
    check("AYU-01: /ayuda carga las pestañas del Centro de Ayuda", (await page.locator("body").innerText()).toLowerCase().includes("ayuda"));

    await page.goto(`${APP}/`, { waitUntil: "networkidle", timeout: 30000 });
    check("DASH-01: el Dashboard carga sin quedarse en blanco", (await page.locator("body").innerText()).trim().length > 200);
    await page.screenshot({ path: `${SHOTS}/full-03-dashboard.png`, fullPage: true });

    check("sin errores de consola en el bloque autenticado", consoleErrors.length === 0, consoleErrors.slice(0, 5).join(" ~ "));
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} comprobaciones OK`);
process.exit(failed.length ? 1 : 0);
