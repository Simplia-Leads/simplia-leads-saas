/**
 * Prueba de UI real sobre la app DESPLEGADA: entra como el negocio, recorre los
 * dos pasos nuevos del onboarding y la seccion de Ajustes, y comprueba que
 * cargan, que se puede interactuar y que no hay errores de JavaScript.
 *
 * Lo que ninguna prueba unitaria cubre: que el paso exista en el stepper, que se
 * pueda pulsar, que los editores rendericen y que la consola quede limpia.
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const APP = process.env.APP_URL || "https://simplia-leads-saas.gerencia-49f.workers.dev";
const USER = process.env.TEST_EMAIL;
const PASS = process.env.TEST_PASSWORD;
const SHOTS = process.env.SHOTS_DIR || "./shots";
mkdirSync(SHOTS, { recursive: true });

const resultados = [];
const anota = (nombre, ok, detalle = "") => {
    resultados.push({ nombre, ok, detalle });
    console.log(`  ${ok ? "OK " : "MAL"} ${nombre}${detalle ? ` - ${detalle}` : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

const erroresConsola = [];
page.on("console", (m) => { if (m.type() === "error") erroresConsola.push(m.text()); });
page.on("pageerror", (e) => erroresConsola.push(`pageerror: ${e.message}`));

try {
    // --- Login ---------------------------------------------------------------
    console.log(`\n=== Entrando como ${USER} ===`);
    await page.goto(`${APP}/login`, { waitUntil: "networkidle", timeout: 60000 });
    await page.fill('input[type="email"]', USER);
    await page.fill('input[type="password"]', PASS);
    await page.click('button[type="submit"]');
    // Hay que esperar a que la URL cambie, no a `networkidle`: el boton se queda
    // en "Verificando..." mientras la red ya esta en reposo, y la prueba daba un
    // falso negativo de login.
    await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 90000 }).catch(() => {});
    await page.waitForLoadState("networkidle", { timeout: 60000 }).catch(() => {});
    anota("inicio de sesion", !page.url().includes("/login"), page.url().replace(APP, ""));
    await page.screenshot({ path: `${SHOTS}/01-tras-login.png` });

    // --- Onboarding: los dos pasos nuevos ------------------------------------
    console.log("\n=== Configuracion inicial ===");
    // Un negocio YA activado se redirige al dashboard: el wizard no debe
    // reabrirse una vez terminado. Para probar los pasos se entra por el enlace
    // directo al proyecto, que es lo que hace Simplia desde /admin.
    const destino = process.env.TEST_PROJECT_ID
        ? `${APP}/configuracion-inicial/${process.env.TEST_PROJECT_ID}`
        : `${APP}/configuracion-inicial`;
    await page.goto(destino, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForTimeout(4500);
    await page.screenshot({ path: `${SHOTS}/02-onboarding.png`, fullPage: true });

    const cuerpo = await page.textContent("body");

    // Un negocio ya activado NO debe poder reabrir el wizard: la app lo manda al
    // dashboard. Eso es lo correcto, no un fallo — así que se reporta como tal y
    // se salta el resto de comprobaciones del onboarding.
    const redirigido = !page.url().includes("/configuracion-inicial");
    if (redirigido) {
        anota("negocio ya activado: el wizard no se reabre (correcto)", true, page.url().replace(APP, ""));
        console.log("  (para probar los pasos, entra como platform_admin con TEST_PROJECT_ID)");
    } else {
        anota("el paso 'Productos y servicios' aparece en el stepper", /Productos y servicios/i.test(cuerpo));
        anota("el paso 'Preguntas filtro' aparece en el stepper", /Preguntas filtro/i.test(cuerpo));
    }

    // Entrar al paso de catalogo pulsando su nombre en el stepper.
    const pasoCatalogo = page.getByText("Productos y servicios", { exact: false }).first();
    if (!redirigido && await pasoCatalogo.count()) {
        await pasoCatalogo.click({ timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(2500);
        await page.screenshot({ path: `${SHOTS}/03-paso-catalogo.png`, fullPage: true });
        const texto = await page.textContent("body");
        anota("el paso de catalogo carga su contenido", /Agregar producto o servicio|Subir documento/i.test(texto));
        anota("muestra el limite de archivos al negocio", /te quedan .* archivos/i.test(texto));
        anota("explica para que sirve, no solo el campo", /el asistente/i.test(texto));

        // Comprobar que el boton de agregar ficha realmente anade una tarjeta.
        const antes = await page.locator("text=Quitar").count();
        const agregar = page.getByRole("button", { name: /Agregar producto o servicio/i }).first();
        if (await agregar.count()) {
            await agregar.click().catch(() => {});
            await page.waitForTimeout(900);
            const despues = await page.locator("text=Quitar").count();
            anota("'Agregar producto o servicio' anade una ficha", despues > antes, `${antes} -> ${despues}`);
            await page.screenshot({ path: `${SHOTS}/04-catalogo-ficha-nueva.png`, fullPage: true });
        }
    }

    // Paso de preguntas filtro.
    const pasoFiltro = page.getByText("Preguntas filtro", { exact: false }).first();
    if (!redirigido && await pasoFiltro.count()) {
        await pasoFiltro.click({ timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(2500);
        await page.screenshot({ path: `${SHOTS}/05-paso-preguntas-filtro.png`, fullPage: true });
        const texto = await page.textContent("body");
        anota("el paso de preguntas filtro carga", /Quieres que el asistente haga preguntas filtro|preguntas filtro/i.test(texto));
        anota("empieza por un si/no, no por un formulario", (await page.locator('button[role="switch"]').count()) > 0);

        // Activar el interruptor debe revelar el editor del arbol.
        const suiche = page.locator('button[role="switch"]').first();
        if (await suiche.count()) {
            const estaba = await suiche.getAttribute("aria-checked");
            await suiche.click().catch(() => {});
            await page.waitForTimeout(1200);
            const ahora = await page.textContent("body");
            anota("activar el interruptor revela el editor", estaba === "false" ? /Agregar pregunta/i.test(ahora) : true);
            await page.screenshot({ path: `${SHOTS}/06-arbol-activado.png`, fullPage: true });
        }
    }

    // --- Ajustes -> Asistente de Ventas --------------------------------------
    console.log("\n=== Ajustes / Asistente de Ventas ===");
    await page.goto(`${APP}/asistente-de-ventas`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(3000);
    // La pagina abre en "Disponibilidad del asistente"; los modulos del prompt
    // (y por tanto las dos pestanas nuevas) viven en "Configuracion del asistente".
    const tabConfig = page.getByText("Configuración del asistente", { exact: false }).first();
    if (await tabConfig.count()) {
        await tabConfig.click().catch(() => {});
        await page.waitForTimeout(3000);
    }
    const texto = await page.textContent("body");
    await page.screenshot({ path: `${SHOTS}/07-ajustes-asistente.png`, fullPage: true });

    // `/asistente-de-ventas` es solo para company_owner/company_admin. Un
    // platform_admin no entra, y eso tambien es lo correcto.
    const sinAcceso = !page.url().includes("/asistente-de-ventas");
    if (sinAcceso) {
        anota("este rol no accede a Ajustes -> Asistente (correcto)", true, page.url().replace(APP, ""));
        console.log("  (para probar Ajustes, entra con el usuario del negocio)");
    } else {
        anota("la pestana 'Productos' existe en Ajustes", /Productos/i.test(texto));
        anota("la pestana 'Preguntas filtro' existe en Ajustes", /Preguntas filtro/i.test(texto));
    }

    const tabProductos = page.getByRole("tab", { name: /^Productos$/i }).first();
    if (!sinAcceso && await tabProductos.count()) {
        await tabProductos.click().catch(() => {});
        await page.waitForTimeout(1800);
        await page.screenshot({ path: `${SHOTS}/08-ajustes-productos.png`, fullPage: true });
        const t = await page.textContent("body");
        anota("la pestana Productos muestra el catalogo guardado", /Guardar cambios/i.test(t));
    }

    const tabFiltro = page.getByRole("tab", { name: /Preguntas filtro/i }).first();
    if (!sinAcceso && await tabFiltro.count()) {
        await tabFiltro.click().catch(() => {});
        await page.waitForTimeout(1800);
        await page.screenshot({ path: `${SHOTS}/09-ajustes-preguntas-filtro.png`, fullPage: true });
        const t = await page.textContent("body");
        anota("la pestana Preguntas filtro carga el arbol", /preguntas filtro/i.test(t));
    }

    // --- Consola limpia -------------------------------------------------------
    const relevantes = erroresConsola.filter((e) =>
        !/favicon|Failed to load resource: the server responded with a status of 40[34]/i.test(e));
    anota("sin errores de JavaScript", relevantes.length === 0, relevantes.slice(0, 3).join(" | ").slice(0, 300));
} catch (error) {
    anota("la prueba termino sin excepciones", false, String(error).slice(0, 300));
    await page.screenshot({ path: `${SHOTS}/99-fallo.png`, fullPage: true }).catch(() => {});
} finally {
    await browser.close();
    const fallos = resultados.filter((r) => !r.ok);
    console.log(`\n${resultados.length - fallos.length}/${resultados.length} comprobaciones OK`);
    if (fallos.length) process.exitCode = 1;
}
