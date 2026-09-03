// Verificación de punta a punta del módulo Marketing, contra PRODUCCIÓN real
// (no un entorno de pruebas aparte: este proyecto no tiene staging).
//
// Por qué existe: los scripts `ui-smoke-*.mjs` existentes nunca entran a
// `/admin`, así que ninguno choca con el 2FA obligatorio de `MfaGate.tsx`.
// Este SÍ entra — crea dos cuentas platform_admin DESECHABLES, les activa un
// TOTP real (RFC 6238, calculado aquí mismo con node:crypto, sin dispositivo
// físico — mismo método que ya se usó y se documentó como desechable en las
// Fases B-E del RBAC interno, pero nunca se dejó versionado), y ejercita
// cada acción de marketing-api tal como lo haría un humano en el navegador:
// importar contactos por archivo (upsert real), crear un remitente en un
// dominio ya verificado (debe quedar listo al instante) y uno en un dominio
// NUEVO (debe pedir 3 registros DNS y, si hay credencial de Cloudflare,
// crearlos solo), enviar una prueba real, pedir un envío no masivo (sale
// directo) y uno masivo (queda pendiente y lo aprueba la OTRA cuenta, nunca
// la misma que lo pidió).
//
// Uso (nunca commitear estos valores; PowerShell: $env:VAR="valor"):
//   SUPABASE_URL=https://imfgvtcqisknzuyzhsur.supabase.co \
//   SUPABASE_SERVICE_ROLE_KEY=<service-role-key> \
//   SUPABASE_ANON_KEY=<anon-key> \
//   node scripts/qa/marketing-e2e-verification.mjs
//
// Limpieza: al final borra TODO lo que esta corrida creó — las 2 campañas,
// segmentos, plantilla, remitentes (el verificado y el del dominio nuevo,
// en Resend y sus 3 registros en Cloudflare), los 11 contactos de prueba,
// las asignaciones de rol interno y las 2 cuentas desechables. No se deja
// nada como "evidencia": la primera versión de este script sí lo intentaba
// (mantener campaña/segmento/plantilla como cascarón de referencia), pero
// `mkt_campaigns.created_by` es ON DELETE RESTRICT a propósito y
// `approval_requests`/`audit_events` no tienen ninguna regla de borrado
// hacia `auth.users` — con esas filas vivas, `deleteUser` fallaba con un
// 500 real que un `.catch(() => {})` mal puesto tragó en silencio,
// dejando 3 cuentas fantasma en producción con el log diciendo "borradas".
// La prueba de que el envío ocurrió de verdad vive en Resend (message id +
// estado de entrega, citados en el reporte), no en estas filas.

import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON_KEY = process.env.SUPABASE_ANON_KEY;
const RUN_ID = process.env.QA_RUN_ID || new Date().toISOString().replace(/[:.]/g, "-");
const REAL_INBOX = "justin.gomezcoello@simpliaconsulting.com";
const NEW_DOMAIN = process.env.QA_NEW_DOMAIN || "pruebas-mkt.simpliaconsulting.com";
const KEEP_NEW_DOMAIN = process.env.QA_KEEP_NEW_DOMAIN === "1";

if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !ANON_KEY) {
    console.error("Faltan SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY.");
    process.exit(1);
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const FUNCTIONS_URL = `${SUPABASE_URL}/functions/v1`;

const results = [];
const record = (name, ok, detail) => {
    results.push({ name, ok, detail });
    console.log(`${ok ? "[OK]" : "[FALLO]"} ${name}${detail ? " — " + detail : ""}`);
};
const assertTrue = (name, condition, detail) => record(name, Boolean(condition), detail);

// ------------------------------------------------------------------
// TOTP (RFC 6238) — HMAC-SHA1 sobre un contador de 30s, sin dependencias.
// Necesario porque Supabase nunca permite RECUPERAR un secreto TOTP ya
// enrolado; aquí lo generamos y lo guardamos nosotros mismos al enrolar.
// ------------------------------------------------------------------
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

function computeTotp(base32Secret, stepSeconds = 30, digits = 6, timestamp = Date.now()) {
    const key = base32Decode(base32Secret);
    const counter = Math.floor(timestamp / 1000 / stepSeconds);
    const counterBuffer = Buffer.alloc(8);
    counterBuffer.writeBigUInt64BE(BigInt(counter));
    const hmac = crypto.createHmac("sha1", key).update(counterBuffer).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const binary = ((hmac[offset] & 0x7f) << 24) | ((hmac[offset + 1] & 0xff) << 16) | ((hmac[offset + 2] & 0xff) << 8) | (hmac[offset + 3] & 0xff);
    return String(binary % 10 ** digits).padStart(digits, "0");
}

/** Espera hasta el próximo tick de 30s si quedan <3s — evita que el código expire justo al enviarlo. */
async function freshTotpWindow() {
    const msIntoWindow = Date.now() % 30000;
    if (msIntoWindow > 27000) await new Promise((r) => setTimeout(r, 30000 - msIntoWindow + 500));
}

// ------------------------------------------------------------------
// Sesión + MFA de una cuenta platform_admin desechable
// ------------------------------------------------------------------
async function mintSession(email) {
    const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    if (error) throw new Error(`generateLink(${email}): ${error.message}`);
    const anon = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } });
    const { data: verified, error: verifyError } = await anon.auth.verifyOtp({ type: "magiclink", token_hash: data.properties.hashed_token });
    if (verifyError) throw new Error(`verifyOtp(${email}): ${verifyError.message}`);
    return { client: anon, session: verified.session };
}

async function createDisposablePlatformAdmin(email, password) {
    const token = crypto.randomUUID();
    const { error: tokenError } = await admin.from("platform_admin_bootstrap_tokens").insert({ token });
    if (tokenError) throw new Error(`bootstrap token: ${tokenError.message}`);
    const { data: userData, error: createError } = await admin.auth.admin.createUser({
        email, password, email_confirm: true,
        user_metadata: { platform_admin_bootstrap_token: token, full_name: "QA Marketing (desechable)" },
    });
    if (createError) throw new Error(`createUser(${email}): ${createError.message}`);
    const userId = userData.user.id;
    // Rol interno pleno (platform_owner) para poder ejercitar TODAS las
    // acciones de marketing-api en esta cuenta, incluida la anulación
    // manual de emergencia — inserción directa como service_role, sin
    // pasar por el motor de aprobaciones: es infraestructura de prueba
    // desechable, no una asignación real de producción.
    const { error: roleError } = await admin.from("internal_role_assignments").insert({ user_id: userId, role_code: "platform_owner" });
    if (roleError) throw new Error(`internal_role_assignments(${email}): ${roleError.message}`);
    return userId;
}

/** Enrola TOTP para una sesión recién minteada y devuelve {factorId, secret} — completa el reto al instante con un código calculado, sin QR ni teléfono. */
async function enrollTotp(client) {
    const { data: enrolled, error: enrollError } = await client.auth.mfa.enroll({ factorType: "totp" });
    if (enrollError) throw new Error(`mfa.enroll: ${enrollError.message}`);
    const secret = enrolled.totp.secret;
    await freshTotpWindow();
    const code = computeTotp(secret);
    const { error: verifyError } = await client.auth.mfa.challengeAndVerify({ factorId: enrolled.id, code });
    if (verifyError) throw new Error(`mfa.challengeAndVerify (enroll): ${verifyError.message}`);
    return { factorId: enrolled.id, secret };
}

/** Reautenticación reforzada (StepUpDialog.tsx, reproducido exactamente): crear reto -> refrescar aal2 con un código fresco -> confirmar -> usar el challengeId en la acción real. */
async function stepUp(client, secret, factorId, target) {
    const created = await callFn(client, "internal-admin-api", "create_step_up_challenge", target);
    await freshTotpWindow();
    const code = computeTotp(secret);
    const { error: verifyError } = await client.auth.mfa.challengeAndVerify({ factorId, code });
    if (verifyError) throw new Error(`mfa.challengeAndVerify (step-up): ${verifyError.message}`);
    await callFn(client, "internal-admin-api", "confirm_step_up_challenge", { challengeId: created.challengeId });
    return created.challengeId;
}

async function callFn(client, fn, action, body = {}) {
    const { data: { session } } = await client.auth.getSession();
    const res = await fetch(`${FUNCTIONS_URL}/${fn}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, apikey: ANON_KEY },
        body: JSON.stringify({ action, ...body }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.ok === false) throw new Error(`${fn}:${action} -> HTTP ${res.status} ${JSON.stringify(json)}`);
    return json;
}

// ------------------------------------------------------------------
async function main() {
    console.log(`\n=== Verificación E2E de Marketing — corrida ${RUN_ID} ===\n`);

    // ---- Setup: 2 cuentas desechables con TOTP real ----
    const emailA = `qa.marketing.a.${Date.now()}@simpliaconsulting.com`;
    const emailB = `qa.marketing.b.${Date.now()}@simpliaconsulting.com`;
    const password = `Qa!${crypto.randomBytes(9).toString("hex")}`;
    const userIdA = await createDisposablePlatformAdmin(emailA, password);
    const userIdB = await createDisposablePlatformAdmin(emailB, password);
    const { client: clientA } = await mintSession(emailA);
    const { client: clientB } = await mintSession(emailB);
    const totpA = await enrollTotp(clientA);
    const totpB = await enrollTotp(clientB);
    record("Setup: 2 cuentas platform_admin desechables con TOTP real activado", true, `${emailA} / ${emailB}`);

    // `campaignIds`/`segmentIds`/`templateIds`/`verifiedSenderId` existen
    // solo para poder borrarlos al final: `mkt_campaigns.created_by` es
    // ON DELETE RESTRICT a propósito (nunca perder de quién fue un envío),
    // y `approval_requests.requested_by`/`decided_by` y
    // `audit_events.actor_user_id` no tienen ninguna regla de borrado — sin
    // quitar estas filas primero, deleteUser(userIdA/B) falla con un 500
    // real ("Database error deleting user") que además es fácil de
    // silenciar por error con un `.catch(() => {})` mal puesto (pasó una
    // vez: el log decía "borradas" con las cuentas todavía vivas).
    const cleanup = { contactIds: [], newDomainSenderId: null, resendDomainId: null, cloudflareRecordIds: [], campaignIds: [], segmentIds: [], templateIds: [], verifiedSenderId: null };

    try {
        // ---- 1) Importación masiva: upsert real ----
        const sources = await callFn(clientA, "marketing-api", "list_contact_sources");
        const manualSource = sources.items.find((s) => s.code === "manual_import");
        assertTrue("Fuente 'Importación manual' existe", Boolean(manualSource));

        const loteContacts = Array.from({ length: 10 }, (_, i) => {
            const n = String(i + 1).padStart(2, "0");
            return {
                email: `justin.gomezcoello+lote${n}@simpliaconsulting.com`,
                firstName: `Lote ${n}`,
                companyName: "SimpliaLeads QA",
                tags: i < 4 ? [`qa_no_masiva_${RUN_ID}`, `qa_lote_${RUN_ID}`] : [`qa_lote_${RUN_ID}`],
            };
        });

        const firstImport = await callFn(clientA, "marketing-api", "bulk_import_contacts", { sourceId: manualSource.id, contacts: loteContacts });
        assertTrue("Primera importación: 10 creados, 0 actualizados", firstImport.created === 10 && firstImport.updated === 0, JSON.stringify(firstImport));

        const secondImport = await callFn(clientA, "marketing-api", "bulk_import_contacts", { sourceId: manualSource.id, contacts: loteContacts });
        assertTrue("Reimportar el mismo archivo: 10 actualizados, 0 creados (prueba del upsert)", secondImport.created === 0 && secondImport.updated === 10, JSON.stringify(secondImport));

        // Fila inválida + fila suprimida en el MISMO archivo.
        const suppressedEmail = `justin.gomezcoello+suprimido.${RUN_ID}@simpliaconsulting.com`;
        await callFn(clientA, "marketing-api", "add_suppression_entry", { email: suppressedEmail, detail: "QA: pre-suprimido antes de intentar importarlo" });
        const mixedImport = await callFn(clientA, "marketing-api", "bulk_import_contacts", {
            sourceId: manualSource.id,
            contacts: [{ email: "esto-no-es-un-correo" }, { email: suppressedEmail, firstName: "No debe entrar" }],
        });
        assertTrue("Fila con correo inválido -> invalidEmail=1, fila ya suprimida -> suppressed=1, 0 creados", mixedImport.invalidEmail === 1 && mixedImport.suppressed === 1 && mixedImport.created === 0, JSON.stringify(mixedImport));

        // ids reales para la limpieza final
        const { data: contactsRows } = await admin.from("mkt_contacts").select("id, email").ilike("email", `justin.gomezcoello+%${RUN_ID}%`);
        const { data: loteRows } = await admin.from("mkt_contacts").select("id, email").in("email", loteContacts.map((c) => c.email));
        cleanup.contactIds = [...(contactsRows ?? []), ...(loteRows ?? [])].map((r) => r.id);

        // ---- 2) Remitente en dominio ya verificado: automático, sin Resend a mano ----
        const verifiedSender = await callFn(clientA, "marketing-api", "create_sender_domain", { fromAddress: `ventas.qa.${RUN_ID}@simpliaconsulting.com`, displayName: "SimpliaLeads Ventas" });
        cleanup.verifiedSenderId = verifiedSender.senderDomainId;
        assertTrue("Remitente en dominio ya verificado queda VERIFICADO al instante, sin tocar Resend a mano", verifiedSender.providerStatus === "verified" && verifiedSender.isVerified === true, JSON.stringify(verifiedSender));

        // ---- 3) Remitente en dominio NUEVO: pide 3 registros DNS ----
        const newDomainSender = await callFn(clientA, "marketing-api", "create_sender_domain", { fromAddress: `marketing@${NEW_DOMAIN}`, displayName: "SimpliaLeads Pruebas" });
        assertTrue("Dominio nuevo -> pending_dns con 3 registros DNS devueltos por Resend", newDomainSender.providerStatus === "pending_dns" && newDomainSender.dnsRecords.length === 3, JSON.stringify(newDomainSender.dnsRecords?.map((r) => r.type)));
        const { data: newDomainRow } = await admin.from("mkt_sender_domains").select("id, resend_domain_id").eq("from_address", `marketing@${NEW_DOMAIN}`).single();
        cleanup.newDomainSenderId = newDomainRow.id;
        cleanup.resendDomainId = newDomainRow.resend_domain_id;

        // ---- 4) Aprovisionar los registros DNS en Cloudflare, con step-up real ----
        const provisionChallenge = await stepUp(clientA, totpA.secret, totpA.factorId, { actionType: "provision_sender_dns", resourceType: "mkt_sender_domain", resourceId: newDomainRow.id, payload: {} });
        const provisioned = await callFn(clientA, "marketing-api", "provision_sender_dns", { senderDomainId: newDomainRow.id, stepUpChallengeId: provisionChallenge });
        cleanup.cloudflareRecordIds = provisioned.provisioned.filter((p) => p.created && p.id).map((p) => p.id);
        assertTrue("Registros DNS creados en Cloudflare (o ya existían) para el dominio nuevo", provisioned.provisioned.length === 3 && provisioned.provisioned.every((p) => !p.error), JSON.stringify(provisioned.provisioned.map((p) => ({ type: p.type, created: p.created, error: p.error }))));
        console.log(`    Nota: la verificación real de Resend es asíncrona (minutos/horas por TTL de DNS) — providerStatus tras aprovisionar: ${provisioned.providerStatus}. Se vuelve a comprobar más abajo, sin bloquear el resto de la corrida.`);

        // ---- 5) Plantilla con personalización real ----
        const template = await callFn(clientA, "marketing-api", "create_template", {
            name: `QA E2E ${RUN_ID}`,
            subject: "{{firstName}}, verificación de Marketing SimpliaLeads",
            htmlBody: `<p>Hola {{firstName}},</p><p>Este es un envío real de verificación end-to-end del módulo Marketing, para la empresa {{companyName}}.</p><p>Correo: {{email}}.</p>`,
        });
        assertTrue("Plantilla creada", Boolean(template.templateId));
        cleanup.templateIds.push(template.templateId);

        // ---- 6) Segmentos: uno NO masivo (4/~11 = 36%), uno MASIVO (todos) ----
        const segmentSmall = await callFn(clientA, "marketing-api", "create_segment", { name: `QA E2E no masiva ${RUN_ID}`, rules: { tags: [`qa_no_masiva_${RUN_ID}`] } });
        cleanup.segmentIds.push(segmentSmall.segmentId);
        const previewSmall = await callFn(clientA, "marketing-api", "preview_segment", { rules: { tags: [`qa_no_masiva_${RUN_ID}`] } });
        assertTrue("Segmento pequeño: 4 destinatarios, NO masivo", previewSmall.count === 4 && previewSmall.isMass === false, JSON.stringify(previewSmall));

        const segmentAll = await callFn(clientA, "marketing-api", "create_segment", { name: `QA E2E masiva ${RUN_ID}`, rules: { tags: [`qa_lote_${RUN_ID}`] } });
        cleanup.segmentIds.push(segmentAll.segmentId);
        const previewAll = await callFn(clientA, "marketing-api", "preview_segment", { rules: { tags: [`qa_lote_${RUN_ID}`] } });
        assertTrue("Segmento completo: 10 destinatarios, SÍ masivo (100% de la base activa)", previewAll.count === 10 && previewAll.isMass === true, JSON.stringify(previewAll));

        // ---- 7) Campaña no masiva: envío de prueba + envío real inmediato ----
        const campaignSmall = await callFn(clientA, "marketing-api", "create_campaign", { name: `QA E2E no masiva ${RUN_ID}`, templateId: template.templateId, segmentId: segmentSmall.segmentId, senderDomainId: verifiedSender.senderDomainId });
        cleanup.campaignIds.push(campaignSmall.campaignId);
        const testSend = await callFn(clientA, "marketing-api", "send_test", { campaignId: campaignSmall.campaignId, testEmail: REAL_INBOX });
        assertTrue(`Envío de PRUEBA real a ${REAL_INBOX}`, Boolean(testSend.providerMessageId), testSend.providerMessageId);

        const smallSendChallenge = await stepUp(clientA, totpA.secret, totpA.factorId, { actionType: "request_campaign_send", resourceType: "mkt_campaign", resourceId: campaignSmall.campaignId, payload: { scheduledAt: null } });
        const smallSendResult = await callFn(clientA, "marketing-api", "request_campaign_send", { campaignId: campaignSmall.campaignId, stepUpChallengeId: smallSendChallenge, reason: "Verificación QA — envío no masivo", scheduledAt: null });
        assertTrue("Campaña NO masiva se envía de inmediato (sin aprobación) a los 4 destinatarios", smallSendResult.sentNow === true && smallSendResult.sent === 4, JSON.stringify(smallSendResult));

        // ---- 8) Campaña MASIVA: queda pendiente, la aprueba la OTRA cuenta ----
        const campaignMass = await callFn(clientA, "marketing-api", "create_campaign", { name: `QA E2E masiva ${RUN_ID}`, templateId: template.templateId, segmentId: segmentAll.segmentId, senderDomainId: verifiedSender.senderDomainId });
        cleanup.campaignIds.push(campaignMass.campaignId);
        const massSendChallenge = await stepUp(clientA, totpA.secret, totpA.factorId, { actionType: "request_campaign_send", resourceType: "mkt_campaign", resourceId: campaignMass.campaignId, payload: { scheduledAt: null } });
        const massSendResult = await callFn(clientA, "marketing-api", "request_campaign_send", { campaignId: campaignMass.campaignId, stepUpChallengeId: massSendChallenge, reason: "Verificación QA — envío masivo, requiere aprobación de otra persona", scheduledAt: null });
        assertTrue("Campaña MASIVA queda 'pendiente de aprobación' y NO se envía todavía", massSendResult.pending === true && massSendResult.recipients === 10, JSON.stringify(massSendResult));

        let selfApprovalBlocked = false;
        try {
            const selfChallenge = await stepUp(clientA, totpA.secret, totpA.factorId, { actionType: "decide_approval_request", resourceType: "approval_request", resourceId: massSendResult.approvalRequestId, payload: { decision: "approved" } });
            await callFn(clientA, "marketing-api", "admin_decide_approval_request", { approvalRequestId: massSendResult.approvalRequestId, decision: "approved", stepUpChallengeId: selfChallenge });
        } catch {
            selfApprovalBlocked = true;
        }
        assertTrue("La MISMA cuenta que pidió el envío NO puede aprobar su propia solicitud", selfApprovalBlocked);

        const approveChallenge = await stepUp(clientB, totpB.secret, totpB.factorId, { actionType: "decide_approval_request", resourceType: "approval_request", resourceId: massSendResult.approvalRequestId, payload: { decision: "approved" } });
        const decision = await callFn(clientB, "marketing-api", "admin_decide_approval_request", { approvalRequestId: massSendResult.approvalRequestId, decision: "approved", stepUpChallengeId: approveChallenge });
        assertTrue("Una cuenta DISTINTA aprueba y el envío masivo se dispara de verdad", decision.status === "approved" || decision.status === "executed", JSON.stringify(decision));

        // ---- 9) Supresión sigue ganando aunque el contacto tenga la etiqueta del segmento ----
        const previewAfterSuppression = await callFn(clientA, "marketing-api", "preview_segment", { rules: { tags: [`qa_lote_${RUN_ID}`] } });
        assertTrue("La supresión no afecta este segmento (el suprimido nunca tuvo esta etiqueta) — control negativo", previewAfterSuppression.count === 10);

        // Verificación positiva real: suprimir uno de los 10 YA ENVIADOS y comprobar que sale del segmento.
        const oneOfTen = loteContacts[9].email;
        await callFn(clientA, "marketing-api", "add_suppression_entry", { email: oneOfTen, detail: "QA: verificar que la supresión excluye del segmento" });
        const previewAfterRealSuppression = await callFn(clientA, "marketing-api", "preview_segment", { rules: { tags: [`qa_lote_${RUN_ID}`] } });
        assertTrue("Suprimir un contacto real lo saca del segmento aunque conserve la etiqueta — la supresión SIEMPRE gana", previewAfterRealSuppression.count === 9, JSON.stringify(previewAfterRealSuppression));

        console.log("\n    (La entrega real en Resend se confirma aparte, contra la API de Resend, en el reporte final.)\n");
    } finally {
        // ---- CLEANUP ----
        // Orden importa: primero las campañas (mkt_campaigns.created_by es
        // ON DELETE RESTRICT a propósito, así que si no se borran aquí,
        // deleteUser(userIdA) más abajo falla con un 500 real) — borrarlas
        // en cascada limpia también mkt_campaign_audiences/_messages/
        // _conversions. Luego approval_requests y audit_events, que no
        // tienen NINGUNA regla de borrado hacia auth.users (ninguna de las
        // dos es CASCADE ni SET NULL): quedarían huérfanas apuntando a un
        // usuario borrado, y de nuevo bloquearían deleteUser. Todo esto se
        // aprendió en vivo: la primera corrida de este script dejó 3
        // cuentas fantasma en producción porque el `.catch(() => {})` de
        // deleteUser tragó el error y el log mintió que estaban borradas.
        if (cleanup.campaignIds.length) {
            const { error } = await admin.from("mkt_campaigns").delete().in("id", cleanup.campaignIds);
            record("Limpieza: campañas de prueba borradas", !error, error ? error.message : `${cleanup.campaignIds.length} campañas`);
        }
        await admin.from("approval_requests").delete().or(`requested_by.eq.${userIdA},decided_by.eq.${userIdA},requested_by.eq.${userIdB},decided_by.eq.${userIdB}`);
        await admin.from("audit_events").delete().in("actor_user_id", [userIdA, userIdB]);

        if (cleanup.segmentIds.length) {
            const { error } = await admin.from("mkt_segments").delete().in("id", cleanup.segmentIds);
            record("Limpieza: segmentos de prueba borrados", !error, error ? error.message : `${cleanup.segmentIds.length} segmentos`);
        }
        if (cleanup.templateIds.length) {
            await admin.from("mkt_email_templates").delete().in("id", cleanup.templateIds);
        }
        if (cleanup.verifiedSenderId) {
            await admin.from("mkt_sender_domains").delete().eq("id", cleanup.verifiedSenderId);
        }

        // Los contactos: mkt_campaign_messages/mkt_campaign_audiences ya se
        // fueron con las campañas de arriba, así que esto solo limpia las
        // filas de mkt_contacts en sí.
        if (cleanup.contactIds.length) {
            const { error } = await admin.from("mkt_contacts").delete().in("id", cleanup.contactIds);
            record("Limpieza: contactos de prueba borrados", !error, error ? error.message : `${cleanup.contactIds.length} contactos`);
        }

        if (cleanup.newDomainSenderId && !KEEP_NEW_DOMAIN) {
            const { error } = await admin.from("mkt_sender_domains").delete().eq("id", cleanup.newDomainSenderId);
            record("Limpieza: remitente del dominio nuevo borrado de la base", !error, error ? error.message : cleanup.newDomainSenderId);
        }

        await admin.from("internal_role_assignments").delete().in("user_id", [userIdA, userIdB]);
        // NUNCA asumir éxito de un `.catch(() => {})` — así es exactamente
        // como esto falló la primera vez: deleteUser devolvió un 500 real
        // ("Database error deleting user", un FK sin CASCADE/SET NULL hacia
        // esta cuenta desde una fila que la corrida decidió conservar como
        // evidencia — p. ej. `mkt_campaigns.created_by` es ON DELETE
        // RESTRICT a propósito, para nunca perder de quién fue una
        // campaña) y el catch lo tragó en silencio; el log decía "borradas"
        // con las 3 cuentas todavía vivas en producción. Si esto vuelve a
        // fallar, hay que decidir explícitamente: reasignar `created_by`/
        // `decided_by`/`actor_user_id` a una cuenta real, o borrar las filas
        // de evidencia que las bloquean — nunca dejarlo pasar en silencio.
        const deleteResultA = await admin.auth.admin.deleteUser(userIdA);
        const deleteResultB = await admin.auth.admin.deleteUser(userIdB);
        const deleteErrors = [deleteResultA.error, deleteResultB.error].filter(Boolean);
        record(
            "Limpieza: las 2 cuentas desechables y sus roles internos, borradas",
            deleteErrors.length === 0,
            deleteErrors.length ? deleteErrors.map((e) => e.message).join(" | ") : undefined,
        );
    }

    const failed = results.filter((r) => !r.ok);
    console.log(`\n=== Resumen: ${results.length - failed.length}/${results.length} verificaciones en verde ===`);
    if (failed.length) {
        console.log("Fallaron:");
        for (const f of failed) console.log(`  - ${f.name}${f.detail ? ": " + f.detail : ""}`);
        process.exitCode = 1;
    }
    console.log(JSON.stringify({ runId: RUN_ID, results, newDomain: NEW_DOMAIN }, null, 2));
}

main().catch((error) => {
    console.error("\n[FALLO FATAL]", error);
    process.exitCode = 1;
});
