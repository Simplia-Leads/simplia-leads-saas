/**
 * Smoke visual y funcional del onboarding guiado v2.
 *
 * Es deliberadamente no destructivo: usa un negocio ficticio, modifica solo
 * borradores del contexto del navegador y nunca pulsa una acción que escriba
 * en Supabase, genere IA o conecte una integración.
 *
 *   node --env-file=.env.qa scripts/qa/ui-smoke-onboarding-v2.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { injectSupabaseSession, mintSessionForEmail } from "../video/lib/capture.mjs";

const APP = process.env.APP_URL || "http://localhost:8080";
const EMAIL = process.env.ONBOARDING_QA_EMAIL || "justingomezcoello1@outlook.es";
const PROJECT_ID = process.env.ONBOARDING_QA_PROJECT_ID || "b69323be-c4b2-4b23-86d8-027e96fef311";
const SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_ROLE_KEY;
const SUPABASE_URL = process.env.SUPABASE_URL
    || /VITE_SUPABASE_URL=(\S+)/.exec(readFileSync(new URL("../../.env.production", import.meta.url), "utf8"))?.[1];
const OUT = process.env.SHOTS_DIR || "./output/playwright/onboarding-v2";

if (!SERVICE_ROLE || !SUPABASE_URL) throw new Error("Falta SUPABASE_SERVICE_ROLE (.env.qa) o SUPABASE_URL.");
mkdirSync(OUT, { recursive: true });

const results = [];
const check = (name, ok, detail = "") => {
    results.push({ name, ok });
    console.log(`  ${ok ? "OK " : "MAL"} ${name}${detail ? ` - ${detail}` : ""}`);
};
const noise = (text) => /faro|grafana\.net|Failed to load resource: net::ERR_FAILED/i.test(text);
const route = (stepId) => `${APP}/configuracion-inicial/${PROJECT_ID}?paso=${encodeURIComponent(stepId)}`;

const session = await mintSessionForEmail(SUPABASE_URL, SERVICE_ROLE, EMAIL);
const browser = await chromium.launch();

const openPage = async (viewport, options = {}) => {
    const context = await browser.newContext({ viewport, ...options });
    await injectSupabaseSession(context, SUPABASE_URL, session);
    const page = await context.newPage();
    const errors = [];
    page.on("console", (message) => {
        if (message.type() === "error" && !noise(message.text())) errors.push(message.text());
    });
    page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
    return { context, page, errors };
};

const visit = async (page, stepId) => {
    await page.goto(route(stepId), { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
    await page.waitForFunction(() => document.body.innerText.includes("Tu negocio"), null, { timeout: 30000 });
    await page.waitForTimeout(400);
    return page.textContent("body");
};

try {
    console.log(`\n=== Flujo funcional 1440x900 — negocio ficticio ${EMAIL} ===`);
    const desktop = await openPage({ width: 1440, height: 900 });
    const { page } = desktop;

    let body = await visit(page, "business.website");
    check("abre el enlace estable business.website", page.url().includes("paso=business.website"), page.url().replace(APP, ""));
    check("muestra las tres etapas principales", ["Tu negocio", "Tu embudo de ventas", "Conecta y activa"].every((text) => body.includes(text)));
    check("la bienvenida no forma parte del progreso", !body.includes("Bienvenida · Paso"));
    check("la web es obligatoria y tiene label", await page.locator("#source-website").count() === 1 && await page.locator('label[for="source-website"]').count() === 1);

    const website = page.locator("#source-website");
    const originalWebsite = await website.inputValue();
    const draftWebsite = "https://borrador-smoke.invalid";
    await website.fill(draftWebsite);
    await page.waitForTimeout(450);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForTimeout(900);
    check("un borrador sobrevive a la recarga", await page.locator("#source-website").inputValue() === draftWebsite);
    await page.locator("#source-website").fill(originalWebsite);
    await page.waitForTimeout(450);

    await visit(page, "business.social");
    check("las redes son opcionales", /opcionales/i.test(await page.textContent("body")));
    const linkedInCard = page.getByText("LinkedIn", { exact: true }).locator("xpath=ancestor::div[contains(@class,'space-y-3')][1]");
    check("LinkedIn continúa como Próximamente", await page.getByText("Próximamente", { exact: true }).count() >= 1);
    check("LinkedIn no muestra un campo editable", await linkedInCard.locator("input").count() === 0);
    await page.goBack();
    await page.waitForTimeout(500);
    check("Atrás restaura el mini-paso anterior", page.url().includes("paso=business.website"));
    await page.goForward();
    await page.waitForTimeout(500);
    check("Adelante restaura el mini-paso siguiente", page.url().includes("paso=business.social"));

    body = await visit(page, "business.catalog");
    check("catálogo explica para qué sirve antes de editar", body.includes("¿Tus clientes preguntan qué ofreces, cuánto cuesta o qué incluye?"));
    check("catálogo muestra una vista simulada", body.includes("Así usaría esta información tu asistente") && body.includes("Vista simulada"));
    check("catálogo no muestra textos técnicos del preview", !body.includes("No se envía") && !body.includes("No usa IA"));
    check("catálogo no muestra el desplegable Ver un ejemplo", await page.getByRole("button", { name: "Ver un ejemplo" }).count() === 0);
    await page.screenshot({ path: `${OUT}/1440x900-business-catalog-intro.png`, fullPage: true });
    await page.getByRole("button", { name: /agregar lo que vendo|Revisar mis productos y servicios/ }).click();
    await page.getByRole("button", { name: "Agregar", exact: true }).waitFor();
    check("catálogo usa tarjetas compactas", (await page.textContent("body")).includes("Te recomendamos empezar por"));
    await page.getByRole("button", { name: "Agregar", exact: true }).click();
    await page.getByRole("dialog").waitFor();
    check("crear y editar ocurre en un diálogo", await page.getByRole("dialog").getByText("Agregar producto o servicio").count() === 1);
    await page.locator("#catalog-name").fill("Ficha temporal de smoke");
    await page.getByRole("button", { name: "Guardar ficha" }).click();
    await page.waitForTimeout(450);
    check("la ficha aparece en tarjeta y preview sin guardar en servidor", (await page.getByRole("log").textContent()).includes("Ficha temporal de smoke"));
    const catalogDraftStored = await page.evaluate((projectId) => Boolean(localStorage.getItem(`sl-onb-draft:${projectId}:catalog:main`)), PROJECT_ID);
    check("el catálogo se persiste como borrador local", catalogDraftStored);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByText("Ficha temporal de smoke", { exact: true }).waitFor({ timeout: 30000 }).catch(() => {});
    const recoveredCatalogCard = await page.getByText("Ficha temporal de smoke", { exact: true }).count();
    const recoveredCatalogPreview = (await page.getByRole("log").textContent()).includes("Ficha temporal de smoke");
    check("el borrador de catálogo se recupera en tarjeta y preview", recoveredCatalogCard === 1 && recoveredCatalogPreview, `${recoveredCatalogCard} tarjeta(s)`);
    await page.screenshot({ path: `${OUT}/1440x900-business-catalog.png`, fullPage: true });
    const catalogOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    check("catálogo sin overflow horizontal en 1440x900", !catalogOverflow);

    body = await visit(page, "funnel.qualifying");
    check("preguntas filtro empieza con una introducción", body.includes("¿Necesitas conocer algo del cliente antes de que avance?"));
    check("la introducción explica la recomendación", body.includes("Te recomendamos empezar con una pregunta sencilla"));
    check("la introducción tiene una vista simulada", body.includes("Vista simulada") && await page.getByRole("log").count() === 1);
    check("la guía empieza en 1 de 7", body.includes("Guía 1 de 7") && await page.getByRole("progressbar", { name: "Avance de la guía de preguntas filtro" }).count() === 1);
    const guideAnimation = await page.locator(".onboarding-guide-nudge").evaluate((element) => getComputedStyle(element).animationName);
    check("la señal de continuar tiene movimiento real", guideAnimation.includes("onboarding-guide-nudge"), guideAnimation);
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await page.getByText("¿Deseas hacer preguntas antes de pasar a la cita o reunión?", { exact: true }).waitFor();
    check("el segundo slide pide activar o continuar sin preguntas", (await page.textContent("body")).includes("¿Deseas hacer preguntas antes de pasar a la cita o reunión?"));
    check("el indicador avanza a 2 de 7", (await page.textContent("body")).includes("Guía 2 de 7"));
    await page.getByRole("radio", { name: /Sí, quiero hacer preguntas/ }).click();
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await page.getByText("Primero definirás qué preguntar y qué puede responder el cliente", { exact: true }).waitFor();
    body = await page.textContent("body");
    check("explica cómo construir una ruta antes de abrir el editor", ["Escribe la pregunta", "Agrega respuestas", "Conecta la ruta"].every((text) => body.includes(text)));
    check("el indicador avanza a 3 de 7", body.includes("Guía 3 de 7"));
    await page.getByRole("button", { name: /Conocer los destinos/ }).click();
    await page.getByText("Cada respuesta puede llevar a uno de estos destinos", { exact: true }).waitFor();
    body = await page.textContent("body");
    check("explica todos los destinos de una respuesta", ["Otra pregunta", "Puede continuar hacia la agenda", "Pasa al equipo humano", "No aplica"].every((text) => body.includes(text)));
    check("el indicador avanza a 4 de 7", body.includes("Guía 4 de 7"));
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await page.getByText("Para qué sirven estas preguntas", { exact: true }).waitFor();
    check("la quinta explicación separa filtro de datos", (await page.textContent("body")).includes("Guía 5 de 7"));
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await page.getByText("Cómo se numeran y conectan las preguntas", { exact: true }).waitFor();
    check("la sexta explicación aclara las conexiones", (await page.textContent("body")).includes("Guía 6 de 7"));
    await page.getByRole("button", { name: /Ver recomendación/ }).click();
    await page.getByText(/Recomendación:/).waitFor();
    body = await page.textContent("body");
    check("presenta la recomendación como guía 7 de 7", body.includes("Primera pregunta sugerida") && body.includes("Guía 7 de 7"));
    await page.getByRole("button", { name: /Usar esta recomendación/ }).click();
    await page.getByText("Así verá las preguntas tu cliente", { exact: true }).waitFor();
    body = await page.textContent("body");
    check("el editor conserva acceso para repetir la guía", body.includes("Guía completada") && await page.getByRole("button", { name: "Repetir guía" }).count() === 1);
    // Editor 2026-10-26: resumen «Preguntas y datos» + editor de pregunta en slides.
    check("el resumen muestra los datos generales junto a las preguntas", body.includes("Datos generales") && body.includes("Tus preguntas"));
    check("el resumen permite agregar otra pregunta desde una respuesta", await page.getByRole("button", { name: /Agregar otra pregunta/ }).count() === 1);
    check("el editor recupera Ver un ejemplo", await page.getByRole("button", { name: "Ver un ejemplo" }).count() === 1);
    check("elimina el simulador privado duplicado", !body.includes("Simulador privado de rutas"));
    check("la configuración mantiene la simulación de WhatsApp a la derecha", body.includes("Así verá las preguntas tu cliente") && await page.getByRole("log").count() === 1);
    check("el resultado de agenda explica la captura posterior", body.includes("Ahora te pediré los datos necesarios para reservar"));
    check("«¿Cuándo debe pedir este dato?» ya no aparece", !body.includes("¿Cuándo debe pedir este dato?"));
    await page.getByRole("button", { name: /^Editar$/ }).first().click();
    await page.getByRole("heading", { name: "¿Cuál es tu pregunta?" }).waitFor();
    await page.getByRole("button", { name: /Seguir/ }).click();
    await page.getByRole("heading", { name: "¿Cómo responde el cliente?" }).waitFor();
    await page.getByRole("button", { name: /Seguir/ }).click();
    await page.getByRole("heading", { name: "¿Qué pasa con cada respuesta?" }).waitFor();
    await page.getByRole("combobox").first().click();
    check("el destino ofrece «Crear nueva pregunta» aunque no exista otra", await page.getByRole("option", { name: /Crear nueva pregunta/ }).count() === 1);
    await page.getByRole("option", { name: /Crear nueva pregunta/ }).click();
    await page.getByRole("heading", { name: "¿Cuál es tu pregunta?" }).waitFor();
    check("la pregunta hija muestra de dónde viene", await page.getByRole("navigation", { name: "Dónde estás" }).count() === 1);
    await page.getByRole("button", { name: /Cancelar esta pregunta/ }).click();
    await page.getByRole("heading", { name: "¿Qué pasa con cada respuesta?" }).waitFor();
    check("cancelar la hija vuelve a la pregunta de origen", (await page.textContent("body")).includes("Pregunta 1"));
    await page.getByRole("button", { name: /Volver al resumen/ }).click();
    await page.getByRole("button", { name: /Ver mapa/ }).click();
    await page.getByRole("dialog").getByText("Mapa completo de preguntas y rutas", { exact: true }).waitFor();
    check("el mapa se abre en un diálogo amplio", await page.getByRole("dialog").count() === 1);
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${OUT}/1440x900-funnel-qualifying-map.png`, fullPage: false });
    await page.keyboard.press("Escape");
    await page.screenshot({ path: `${OUT}/1440x900-funnel-qualifying.png`, fullPage: true });

    body = await visit(page, "funnel.lead-data");
    check("datos del lead empieza por Nombre completo", body.includes("Dato 1 de 6") && body.includes("¿Quieres pedir este dato?"));
    check("muestra una sola ficha estándar por mini-paso", await page.getByRole("heading", { name: "Nombre completo", exact: true }).count() === 1 && await page.getByRole("heading", { name: "Número Celular", exact: true }).count() === 0);
    check("datos del lead mantiene la vista de chat a la derecha", body.includes("Así los pedirá tu asistente") && await page.getByRole("log").count() === 1);
    check("explica correctamente los datos opcionales", body.includes("Los datos opcionales también se solicitarán al cliente") && body.includes("el flujo continuará normalmente"));
    await page.getByRole("button", { name: /Siguiente dato/ }).click();
    await page.getByRole("heading", { name: "Número Celular", exact: true }).waitFor();
    check("Siguiente dato avanza una ficha a la vez", (await page.textContent("body")).includes("Dato 2 de 6"));
    await page.screenshot({ path: `${OUT}/1440x900-funnel-lead-data.png`, fullPage: true });

    body = await visit(page, "funnel.summary");
    check("el resumen deriva el embudo de los datos actuales", ["Qué vendes", "Qué pregunta antes", "Qué quieres lograr", "Datos que pedirá", "Tono"].every((text) => body.includes(text)));
    check("el resumen no expone detalles técnicos", !/matcher|webhook|prompt técnico/i.test(body));
    check("el negocio ve un solo paso final de creación", body.includes("Crear asistente") && !body.includes("Revisión técnica"));
    if (body.includes("Reuniones online")) check("reuniones no muestra el paso Tus sedes", !body.includes("Tus sedes"));

    body = await visit(page, "activate.google");
    const forcedOpenAiGate = body.includes("Paso obligatorio para continuar");
    const activationAccessible = page.url().includes("paso=activate.");
    if (!activationAccessible) {
        check("una conexión bloqueada vuelve al prerrequisito real", page.url().includes("paso=funnel."), page.url().replace(APP, ""));
    } else if (forcedOpenAiGate) {
        check("la conversión conserva y fuerza activate.openai", page.url().includes("paso=activate.openai"), page.url().replace(APP, ""));
        check("OpenAI ocupa la pantalla completa", await page.locator("div.fixed.inset-0").count() === 1);
        check("el gate explica la clave temporal de la demo", body.includes("Durante la demo Simplia cubrió temporalmente"));
        check("el gate incluye guía, campo seguro y Ayuda", await page.getByRole("button", { name: "Ver guía paso a paso" }).count() === 1
            && await page.locator("#openai-bot-key").count() === 1
            && await page.getByRole("link", { name: "Necesito ayuda" }).count() === 1);
        await page.screenshot({ path: `${OUT}/1440x900-openai-conversion-gate.png`, fullPage: false });
    } else if (!page.url().includes("paso=activate.waiting")) {
        check("conexiones muestra correo, Telegram, sitio web, avisos y activación", ["Correo", "Telegram", "Sitio web", "Correos de avisos", "Activación"].every((text) => body.includes(text)));
        check("Meta Ads y Meta CAPI ya no aparecen en onboarding", !body.includes("Meta Ads") && !body.includes("Meta CAPI"));
        check("la primera pantalla explica correo y objetivo", body.includes("confirmaciones") && (body.includes("citas presenciales") || body.includes("Google Calendar")));
        check("la primera pantalla no mezcla la API key", !body.includes("Cómo obtenerla"));

        body = await visit(page, "activate.telegram");
        check("Telegram muestra su manual en el onboarding", body.includes("Ver manual paso a paso"));
        body = await visit(page, "activate.website");
        check("sitio web muestra su manual en el onboarding", body.includes("Ver manual de instalación"));
        await page.getByRole("button", { name: "Ver manual de instalación" }).click();
        const websiteManual = page.getByRole("dialog");
        await websiteManual.getByText("Manual para activar el chat en tu sitio web", { exact: true }).waitFor();
        const websiteManualText = await websiteManual.textContent();
        check("el manual explica preparación, código y prueba", ["Registra tu página", "Copia el código de instalación", "Haz una prueba"].every((text) => websiteManualText.includes(text)));
        await page.screenshot({ path: `${OUT}/1440x900-activate-website-manual.png`, fullPage: false });
        await page.keyboard.press("Escape");
    } else {
        check("una activación ya solicitada restaura la espera", body.includes("Todo listo de tu parte") || body.includes("dashboard está activo"));
    }

    body = await visit(page, "business.website");
    await page.keyboard.press("Tab");
    const focusVisible = await page.evaluate(() => {
        const active = document.activeElement;
        return active instanceof HTMLElement && active !== document.body && active.getBoundingClientRect().width > 0;
    });
    check("la navegación por teclado produce foco visible", focusVisible);
    const progress = await page.evaluate((projectId) => {
        const raw = localStorage.getItem(`sl-onb-progress:v2:${projectId}`);
        return raw ? JSON.parse(raw) : null;
    }, PROJECT_ID);
    check("el progreso local solo guarda metadatos no secretos", progress && Object.keys(progress).sort().join(",") === "stepId,updatedAt,v");

    await page.screenshot({ path: `${OUT}/1440x900-business-website.png`, fullPage: true });
    const overflowDesktop = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    check("sin overflow horizontal en 1440x900", !overflowDesktop);
    check("consola limpia en el flujo funcional", desktop.errors.length === 0, desktop.errors.slice(0, 3).join(" | "));
    await desktop.context.close();

    console.log("\n=== Redirect legado ===");
    const legacy = await openPage({ width: 1366, height: 768 });
    await legacy.page.goto(`${APP}/onboarding-bre/${PROJECT_ID}?paso=business.website&qa=1#smoke`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await legacy.page.waitForTimeout(1000);
    check("la ruta legacy redirige a la canónica", legacy.page.url().includes(`/configuracion-inicial/${PROJECT_ID}`));
    check("el redirect conserva query y hash", legacy.page.url().includes("qa=1") && legacy.page.url().endsWith("#smoke"));
    await legacy.context.close();

    console.log("\n=== QA responsive y movimiento reducido ===");
    for (const viewport of [
        { width: 1366, height: 768 },
        { width: 1920, height: 1080 },
        { width: 1024, height: 768 },
        { width: 390, height: 844 },
    ]) {
        const current = await openPage(viewport, { reducedMotion: "reduce" });
        await visit(current.page, "business.website");
        const overflow = await current.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
        const reduced = await current.page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
        check(`sin overflow horizontal en ${viewport.width}x${viewport.height}`, !overflow);
        check(`respeta reduced motion en ${viewport.width}x${viewport.height}`, reduced);
        check(`consola limpia en ${viewport.width}x${viewport.height}`, current.errors.length === 0, current.errors.slice(0, 2).join(" | "));
        await current.page.screenshot({ path: `${OUT}/${viewport.width}x${viewport.height}-business-website.png`, fullPage: true });
        if (viewport.width === 390) {
            await visit(current.page, "business.catalog");
            const catalogMobileOverflow = await current.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
            check("catálogo sin overflow horizontal en 390x844", !catalogMobileOverflow);
            await current.page.screenshot({ path: `${OUT}/390x844-business-catalog-intro.png`, fullPage: true });
        }
        await current.context.close();
    }
} catch (error) {
    check("el smoke termina sin excepciones", false, String(error).slice(0, 500));
} finally {
    await browser.close();
}

const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} OK — capturas en ${OUT}`);
process.exit(failed.length ? 1 : 0);
