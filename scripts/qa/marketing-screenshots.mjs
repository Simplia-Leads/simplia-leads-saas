// Recorrido real con Playwright del módulo Marketing en producción, con
// login + 2FA real de punta a punta, para las capturas de la guía
// (docs/campaigns/GUIA_MARKETING_SIMPLIALEADS_v1.0.md/.docx) y como última
// comprobación de que la UI nueva RENDERIZA de verdad en un navegador —
// `npm run check` prueba tipos y lógica, nunca que un componente pinte algo
// sensato en pantalla.
//
// Mismo patrón de login que scripts/qa/ui-smoke-catalogo.mjs, con el paso
// que ese script nunca necesitó: la cuenta es platform_admin, así que
// después de la contraseña hay que superar el 2FA obligatorio de
// MfaGate.tsx. La cuenta se crea aquí mismo con un TOTP real (mismo cálculo
// RFC 6238 que scripts/qa/marketing-e2e-verification.mjs) y se borra al
// final — nunca se toca la cuenta real del usuario ni su 2FA.
//
// Uso:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... SUPABASE_ANON_KEY=... \
//   node scripts/qa/marketing-screenshots.mjs
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, writeFileSync } from "node:fs";
import crypto from "node:crypto";

const APP = process.env.APP_URL || "https://leads.simpliaconsulting.com";
const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON_KEY = process.env.SUPABASE_ANON_KEY;
const SHOTS = process.env.SHOTS_DIR || "./docs/campaigns/evidencia_guia_marketing_2026-09-02";
mkdirSync(SHOTS, { recursive: true });

if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !ANON_KEY) {
    console.error("Faltan SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY.");
    process.exit(1);
}

function base32Decode(input) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    const clean = input.toUpperCase().replace(/=+$/, "");
    let bits = "";
    for (const char of clean) {
        const value = alphabet.indexOf(char);
        if (value === -1) continue;
        bits += value.toString(2).padStart(5, "0");
    }
    const bytes = [];
    for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
    return Buffer.from(bytes);
}
function computeTotp(base32Secret, timestamp = Date.now()) {
    const key = base32Decode(base32Secret);
    const counter = Math.floor(timestamp / 1000 / 30);
    const counterBuffer = Buffer.alloc(8);
    counterBuffer.writeBigUInt64BE(BigInt(counter));
    const hmac = crypto.createHmac("sha1", key).update(counterBuffer).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const binary = ((hmac[offset] & 0x7f) << 24) | ((hmac[offset + 1] & 0xff) << 16) | ((hmac[offset + 2] & 0xff) << 8) | (hmac[offset + 3] & 0xff);
    return String(binary % 1e6).padStart(6, "0");
}
async function freshTotpWindow() {
    const msIntoWindow = Date.now() % 30000;
    if (msIntoWindow > 25000) await new Promise((r) => setTimeout(r, 30000 - msIntoWindow + 500));
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const email = `qa.marketing.screens.${Date.now()}@simpliaconsulting.com`;
const password = `Qa!${crypto.randomBytes(9).toString("hex")}`;
let userId;
let totpSecret;

async function setup() {
    const token = crypto.randomUUID();
    await admin.from("platform_admin_bootstrap_tokens").insert({ token });
    const { data: userData, error } = await admin.auth.admin.createUser({
        email, password, email_confirm: true,
        user_metadata: { platform_admin_bootstrap_token: token, full_name: "QA Marketing Capturas (desechable)" },
    });
    if (error) throw new Error(`createUser: ${error.message}`);
    userId = userData.user.id;
    await admin.from("internal_role_assignments").insert({ user_id: userId, role_code: "platform_owner" });

    // Enrolar TOTP ANTES de abrir el navegador: MfaGate mostrará el reto
    // (no el QR de enrolamiento) porque el factor ya existe verificado.
    const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    if (linkError) throw new Error(linkError.message);
    const anon = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } });
    const { data: verified, error: verifyError } = await anon.auth.verifyOtp({ type: "magiclink", token_hash: linkData.properties.hashed_token });
    if (verifyError) throw new Error(verifyError.message);
    const { data: enrolled, error: enrollError } = await anon.auth.mfa.enroll({ factorType: "totp" });
    if (enrollError) throw new Error(enrollError.message);
    totpSecret = enrolled.totp.secret;
    await freshTotpWindow();
    const code = computeTotp(totpSecret);
    const { error: mfaVerifyError } = await anon.auth.mfa.challengeAndVerify({ factorId: enrolled.id, code });
    if (mfaVerifyError) throw new Error(mfaVerifyError.message);
    console.log(`Cuenta de capturas lista: ${email}`);
}

async function cleanup() {
    if (!userId) return;
    await admin.from("internal_role_assignments").delete().eq("user_id", userId);
    // audit_events.actor_user_id no tiene NINGUNA regla de borrado hacia
    // auth.users (ni CASCADE ni SET NULL) — la importación real de contactos
    // que hace este script (bulk_import_contacts) escribe una fila ahí, y
    // sin borrarla deleteUser falla con un 500 real ("Database error
    // deleting user"). Encontrado en vivo: la primera versión de este
    // script tragaba ese error con `.catch(() => {})` y el log decía
    // "borrada" con la cuenta todavía viva en producción.
    await admin.from("audit_events").delete().eq("actor_user_id", userId);
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error) {
        console.error(`[FALLO] No se pudo borrar la cuenta de capturas (${email}): ${error.message}`);
        process.exitCode = 1;
        return;
    }
    console.log("Cuenta de capturas borrada.");
}

async function run() {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const consoleErrors = [];
    page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
    page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));

    let n = 1;
    const shot = async (name, opts = {}) => {
        await page.screenshot({ path: `${SHOTS}/${String(n).padStart(2, "0")}_${name}.png`, ...opts });
        n += 1;
    };

    // ---- Login + 2FA real ----
    await page.goto(`${APP}/login`, { waitUntil: "networkidle", timeout: 60000 });
    await page.fill('input[type="email"]', email);
    await page.fill('input[type="password"]', password);
    await page.click('button[type="submit"]');
    await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 90000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await shot("pantalla_2fa");

    // MfaGate: 6 casillas del código de autenticador. El componente input-otp
    // expone un único <input> real; se hace foco ahí y se escribe el código.
    const otpInput = page.locator("input").first();
    await otpInput.click();
    const code = computeTotp(totpSecret);
    await page.keyboard.type(code, { delay: 60 });
    await page.waitForTimeout(2000);
    await page.goto(`${APP}/admin`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForTimeout(1500);
    await shot("admin_tras_2fa");

    // ---- Marketing: overview con la lista de "para empezar" ----
    const marketingTab = page.getByRole("tab", { name: "Marketing" });
    await marketingTab.click();
    await page.waitForTimeout(1500);
    await shot("marketing_overview");

    // ---- Bases (vacío, invita a importar) ----
    await page.getByRole("tab", { name: "Bases" }).click();
    await page.waitForTimeout(800);
    await shot("bases_vacio");

    // ---- Importar: los 4 pasos del asistente con un archivo real de 2 filas ----
    const csvContent = "Correo,Nombre,Empresa\nguia1@ejemplo-simplialeads.com,Guía Uno,Empresa Demo\nguia2@ejemplo-simplialeads.com,Guía Dos,Empresa Demo\n";
    const tmpCsvPath = `${SHOTS}/_temporal_guia.csv`;
    writeFileSync(tmpCsvPath, csvContent, "utf8");

    await page.getByRole("button", { name: "Importar" }).click();
    await page.waitForTimeout(500);
    await shot("importar_paso1_archivo");

    // El input de archivo queda deshabilitado (disabled={!sourceId}) hasta
    // elegir una Fuente — un usuario real ni siquiera puede abrir el
    // selector de archivos antes de esto. Sin este paso, setInputFiles
    // igual "funciona" a nivel de CDP (bypassa el disabled del DOM), pero
    // el backend rechaza sourceId vacío y el asistente se queda pegado en
    // "vista previa" para siempre sin ningún error visible en pantalla.
    await page.getByRole("combobox").click();
    await page.getByRole("option", { name: "Importación manual" }).click();
    await page.waitForTimeout(300);

    await page.locator("#contact-import-file").setInputFiles(tmpCsvPath);
    await page.waitForTimeout(1200);
    await shot("importar_paso2_columnas");

    await page.getByRole("button", { name: "Siguiente" }).click();
    await page.waitForTimeout(800);
    await shot("importar_paso3_vista_previa");

    await page.getByRole("button", { name: /Importar \d+ contacto/ }).click();
    await page.waitForTimeout(2500);
    await shot("importar_paso4_resultado");
    await page.getByRole("button", { name: "Cerrar" }).click({ timeout: 10000 });
    await page.waitForTimeout(800);
    await shot("bases_con_contactos");

    // ---- Segmentos ----
    await page.getByRole("tab", { name: "Segmentos" }).click();
    await page.waitForTimeout(800);
    await shot("segmentos_lista");

    // ---- Plantillas: abrir el editor con variables ----
    await page.getByRole("tab", { name: "Plantillas" }).click();
    await page.waitForTimeout(800);
    await shot("plantillas_lista");
    const firstEditButton = page.getByRole("button", { name: "Editar" }).first();
    if (await firstEditButton.count()) {
        await firstEditButton.click();
        await page.waitForTimeout(800);
        await shot("plantilla_editor_variables");
        await page.getByRole("tab", { name: "Previsualizar" }).click();
        await page.waitForTimeout(600);
        await shot("plantilla_editor_previsualizacion");
        await page.keyboard.press("Escape");
        await page.waitForTimeout(400);
    }

    // ---- Remitentes ----
    const sendersTab = page.getByRole("tab", { name: "Remitentes" });
    if (await sendersTab.count()) {
        await sendersTab.click();
        await page.waitForTimeout(800);
        await shot("remitentes_lista");
    }

    // ---- Campañas: abrir una para ver el aviso de masiva ----
    await page.getByRole("tab", { name: "Campañas" }).click();
    await page.waitForTimeout(800);
    await shot("campanas_lista");
    const firstCampaignRow = page.locator("table tbody tr").first();
    if (await firstCampaignRow.count()) {
        await firstCampaignRow.click();
        await page.waitForTimeout(1000);
        await shot("campana_detalle");
    }

    console.log(consoleErrors.length ? `Errores de consola detectados:\n${consoleErrors.join("\n")}` : "Sin errores de consola en todo el recorrido.");
    await browser.close();
    return consoleErrors;
}

try {
    await setup();
    const errors = await run();
    if (errors.length) process.exitCode = 1;
} catch (error) {
    console.error("[FALLO]", error);
    process.exitCode = 1;
} finally {
    await cleanup();
}
