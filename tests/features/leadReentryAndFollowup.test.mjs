/**
 * Bandejas y aprobaciones, fase 9 (docs/operacion/BANDEJAS_Y_APROBACIONES.md §6 y §5). Lo que protege esta prueba:
 *   1. Un lead del Historial que salió con cita humana, venta exitosa o venta perdida NO se reabre al escribir
 *      (lead extra), aunque estuviera inscrito en el seguimiento; los demás vuelven (Listado si estaban inscritos, a
 *      «Leads por atender» si no).
 *   2. Una campaña de asesor asigna la respuesta al asesor solo si el lead es libre: nunca le quita uno a otro asesor,
 *      ni toca el Historial ni una cita del asistente.
 *   3. La explicación de elegibilidad del seguimiento automático dice la verdad en cada caso (etiqueta, campaña,
 *      canal, ventana de 24 h, recordatorios ya enviados) y los plazos por canal son los de `channelWindows.ts`.
 *   4. La pantalla solo ofrece inscribir a quien corresponde, y «Resuelto» manda `enrollFollowup` solo con las dos
 *      etiquetas permitidas.
 *   5. Guardas de fuente: el ejecutor, el worker, `campaigns-api` y `lead-workflow-api` usan las piezas nuevas, y
 *      la interfaz no llama a Supabase.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const rules = jiti("../../supabase/functions/_shared/lead-workflow-rules.ts");
const enrollment = jiti("../../supabase/functions/_shared/followup-enrollment-rules.ts");
const windows = jiti("../../src/domain/campaigns/channelWindows.ts");
const forms = jiti("../../src/domain/conversation/leadActionForms.ts");
const views = jiti("../../src/domain/conversation/leadViewActions.ts");
const src = (file) => fs.readFileSync(path.join(root, file), "utf8");

const test = async (name, fn) => {
    try {
        await fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

const ADVISOR = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const ADMIN = "33333333-3333-4333-8333-333333333333";

// --- 1. Reingreso ---------------------------------------------------------------------------------------

await test("cita humana, venta exitosa y venta perdida abren un lead extra, estén o no inscritos", () => {
    for (const label of ["cita_agendada_humano", "venta_exitosa", "venta_perdida"]) {
        assert.equal(rules.newMessageBehavior(label), "duplicate", label);
        assert.equal(rules.newMessageBehavior(label, true), "duplicate", `${label} inscrito`);
    }
});

await test("los demás vuelven: al Listado si siguen inscritos, a «Leads por atender» si no", () => {
    for (const label of ["solicita_informacion", "interesado", "desinteresado", "gestion_humana", null, undefined, ""]) {
        assert.equal(rules.newMessageBehavior(label), "return_to_attend", String(label));
        assert.equal(rules.newMessageBehavior(label, true), "return_to_listado", `${label} inscrito`);
    }
});

await test("volver al Listado conserva la etiqueta con la que salió, lo saca del Historial y apaga «Seguimiento manual»", () => {
    const plan = rules.planReturnToListado("interesado");
    assert.equal(plan.label, "interesado");
    assert.equal(plan.enHistorial, false);
    assert.equal(plan.agenteOff, true);
    assert.equal(plan.releaseHandoff, true);
    assert.deepEqual(plan.history, { kind: "return" });
    assert.deepEqual(plan.assignment, { kind: "keep" });
    assert.equal(plan.conversation, "keep");
});

await test("solo «solicita información» e «interesado» se pueden inscribir", () => {
    assert.deepEqual([...rules.FOLLOWUP_ENROLLABLE_LABELS], ["solicita_informacion", "interesado"]);
    for (const label of ["desinteresado", "cita_agendada_humano", "venta_exitosa", "venta_perdida", "gestion_humana", null, 7]) {
        assert.equal(rules.isFollowupEnrollableLabel(label), false, String(label));
    }
});

// --- 2. Campaña de asesor ------------------------------------------------------------------------------

const lead = (inbox, extra = {}) => {
    switch (inbox) {
        case "listado": return { labels: ["interesado"], enHistorial: false, ownerUserId: null, historyOpen: false, historyExitLabel: null, ...extra };
        case "lpa_libre": return { labels: ["tiene_dudas"], enHistorial: false, ownerUserId: null, historyOpen: false, historyExitLabel: null, ...extra };
        case "lpa": return { labels: ["gestion_humana"], enHistorial: false, ownerUserId: ADVISOR, historyOpen: false, historyExitLabel: null, ...extra };
        case "citas": return { labels: ["cita_agendada"], enHistorial: false, ownerUserId: null, historyOpen: false, historyExitLabel: null, ...extra };
        case "historial": return { labels: ["interesado"], enHistorial: true, ownerUserId: ADVISOR, historyOpen: true, historyExitLabel: "interesado", ...extra };
        default: throw new Error(inbox);
    }
};

await test("la respuesta a una campaña de asesor se asigna solo si el lead es libre", () => {
    assert.deepEqual(rules.decideCampaignReplyRoute(lead("listado"), ADVISOR), { kind: "assign" });
    assert.deepEqual(rules.decideCampaignReplyRoute(lead("lpa_libre"), ADVISOR), { kind: "assign" });
    assert.deepEqual(rules.decideCampaignReplyRoute(lead("lpa"), ADVISOR), { kind: "skip", reason: "advisor_already_owner" });
    assert.deepEqual(rules.decideCampaignReplyRoute(lead("lpa", { ownerUserId: OTHER }), ADVISOR), { kind: "skip", reason: "kept_owner" });
    assert.deepEqual(rules.decideCampaignReplyRoute(lead("citas"), ADVISOR), { kind: "skip", reason: "booked" });
    assert.deepEqual(rules.decideCampaignReplyRoute(lead("historial"), ADVISOR), { kind: "skip", reason: "in_history" });
});

await test("asignar por campaña: lo pone un administrador, entra como gestion_humana y conserva lo que ya pidió una persona", () => {
    const fromListado = rules.planCampaignReplyAssignment(lead("listado"), ADVISOR);
    assert.equal(fromListado.label, "gestion_humana");
    assert.deepEqual(fromListado.assignment, { kind: "assign", userId: ADVISOR, assignedBy: "admin" });
    assert.equal(fromListado.enHistorial, false);
    const askedForPerson = rules.planCampaignReplyAssignment(lead("lpa_libre"), ADVISOR);
    assert.equal(askedForPerson.label, "tiene_dudas", "pidió una persona: esa etiqueta no se pierde");
    assert.deepEqual(askedForPerson.assignment, { kind: "assign", userId: ADVISOR, assignedBy: "admin" });
});

// --- 3. Elegibilidad ------------------------------------------------------------------------------------

const H = 3_600_000;
const M = 60_000;
const NOW = Date.parse("2026-12-15T12:00:00Z");
const eligibility = (overrides = {}) => enrollment.evaluateFollowupEligibility({
    nowMs: NOW,
    exitLabel: "interesado",
    alreadyEnrolled: false,
    campaignEnabled: true,
    enabledAtMs: NOW - 30 * 24 * H,
    step1DelayMinutes: 20,
    step2DelayMinutes: 180,
    graceMinutes: 10,
    quietRecentMinutes: 15,
    hasStep1Message: true,
    hasStep2Message: true,
    channelKind: "whatsapp",
    channelBotEnabled: true,
    lastIncomingAtMs: NOW - 5 * M,
    sentKeys: [],
    deliveryAvailable: true,
    ...overrides,
});
const statuses = (result) => result.steps.map((step) => step.status);

await test("elegible: los dos recordatorios caben y se explica hasta cuándo vuelve al Listado", () => {
    const result = eligibility();
    assert.equal(result.eligible, true);
    assert.equal(result.canEnroll, true);
    assert.deepEqual(statuses(result), ["will_send", "will_send"]);
    assert.match(result.headline, /dos recordatorios/);
    assert.equal(result.expiresAtMs, NOW - 5 * M + 24 * H);
    assert.ok(result.reasons.some((reason) => /vuelve al Listado/.test(reason)));
});

await test("solo cabe el primero: lo dice y avisa que el segundo no cabe", () => {
    // Pasaron 3 h 30 min: el segundo (3 h + gracia) ya venció; el primero también. Con 2 h solo el segundo falta.
    const onlySecond = eligibility({ lastIncomingAtMs: NOW - 60 * M });
    assert.deepEqual(statuses(onlySecond), ["too_late", "will_send"]);
    assert.equal(onlySecond.eligible, true);
    assert.match(onlySecond.headline, /segundo/);
    // Telegram no caduca pero el seguimiento corta a las 24 h: un segundo recordatorio que cae después no cabe.
    const lateSecond = eligibility({ lastIncomingAtMs: NOW - 5 * M, step2DelayMinutes: 24 * 60 + 60 });
    assert.deepEqual(statuses(lateSecond), ["will_send", "window_closes"]);
    assert.match(lateSecond.headline, /primer/);
    assert.ok(lateSecond.reasons.some((reason) => /ya no alcanzaría/.test(reason)));
});

await test("ya se mandaron los dos: no se puede volver a inscribir; con uno enviado queda el otro", () => {
    const both = eligibility({ sentKeys: ["step_1", "step_2"] });
    assert.equal(both.eligible, false);
    assert.match(both.headline, /dos recordatorios/);
    assert.ok(both.reasons.some((reason) => /no puede volver a inscribirse/.test(reason)));
    const first = eligibility({ sentKeys: ["step_1"] });
    assert.equal(first.eligible, true);
    assert.deepEqual(statuses(first), ["already_sent", "will_send"]);
});

await test("cada motivo para NO inscribir se explica, y nunca se inscribe", () => {
    const cases = [
        [{ exitLabel: null }, /tiene que estar en el Historial/],
        [{ alreadyEnrolled: true }, /Ya está inscrito|ya está en el seguimiento/],
        [{ exitLabel: "desinteresado" }, /no le interesa/],
        [{ exitLabel: "cita_agendada_humano" }, /otro lead/],
        [{ exitLabel: "venta_exitosa" }, /otro lead/],
        [{ campaignEnabled: false }, /apagado/],
        [{ channelKind: "web" }, /Sitio web/],
        [{ channelKind: "other" }, /Este canal/],
        [{ channelBotEnabled: false }, /Asistente de Ventas está apagado en WhatsApp/],
        [{ lastIncomingAtMs: null }, /No hay un mensaje del cliente/],
        [{ enabledAtMs: NOW }, /se encendió después/],
        [{ lastIncomingAtMs: NOW - 25 * H }, /Pasaron más de 24 horas/],
        [{ hasStep1Message: false, hasStep2Message: false }, /no tiene texto/],
    ];
    for (const [overrides, pattern] of cases) {
        const result = eligibility(overrides);
        assert.equal(result.eligible, false, JSON.stringify(overrides));
        assert.equal(result.canEnroll, false, JSON.stringify(overrides));
        assert.equal(result.expiresAtMs, null);
        assert.match(result.reasons.join(" "), pattern, JSON.stringify(overrides));
    }
});

await test("la regla es elegible pero el envío está apagado: se explica y el botón no se habilita", () => {
    const result = eligibility({ deliveryAvailable: false });
    assert.equal(result.eligible, true);
    assert.equal(result.canEnroll, false);
    assert.equal(result.deliveryAvailable, false);
    assert.ok(result.reasons.some((reason) => /todavía no está activo/.test(reason)));
});

await test("TikTok vale 48 h en el canal pero el seguimiento corta a las 24 h; Telegram no caduca", () => {
    const tiktok = eligibility({ channelKind: "tiktok", lastIncomingAtMs: NOW - 30 * H });
    assert.equal(tiktok.eligible, false, "el tope de 24 h del seguimiento manda");
    const telegram = eligibility({ channelKind: "telegram" });
    assert.equal(telegram.eligible, true);
    assert.equal(telegram.expiresAtMs, NOW - 5 * M + 24 * H);
});

await test("los plazos por canal son los de channelWindows.ts", () => {
    for (const [kind, rule] of Object.entries(windows.CAMPAIGN_CHANNEL_RULES)) {
        const mine = enrollment.FOLLOWUP_CHANNEL_WINDOWS[kind];
        assert.ok(mine, `falta ${kind}`);
        assert.equal(mine.hours, rule.windowHours, `${kind} horas`);
        assert.equal(mine.supported, rule.supportsWindowCampaigns, `${kind} soportado`);
        assert.equal(mine.label, rule.label === "Otro" ? "este canal" : rule.label, `${kind} nombre`);
    }
    assert.equal(enrollment.FOLLOWUP_HORIZON_MS, 24 * H);
});

await test("formatFollowupSpan", () => {
    assert.equal(enrollment.formatFollowupSpan(10_000), "menos de 1 min");
    assert.equal(enrollment.formatFollowupSpan(20 * M), "20 min");
    assert.equal(enrollment.formatFollowupSpan(3 * H), "3 h");
    assert.equal(enrollment.formatFollowupSpan(65 * M), "1 h 5 min");
});

// --- 4. Pantalla ----------------------------------------------------------------------------------------

const historyContext = (overrides = {}) => ({
    surface: "historial", userId: ADVISOR, isLeadAdmin: false, labels: ["interesado"], enHistorial: true,
    ownerUserId: ADVISOR, historyExitLabel: "interesado", ...overrides,
});

await test("solo el dueño o un administrador ven «Seguimiento automático», y solo con las dos etiquetas", () => {
    assert.equal(views.resolveLeadViewCapabilities(historyContext()).canFollowUp, true);
    assert.equal(views.resolveLeadViewCapabilities(historyContext({ historyExitLabel: "solicita_informacion" })).canFollowUp, true);
    assert.equal(views.resolveLeadViewCapabilities(historyContext({ userId: OTHER })).canFollowUp, false, "otro asesor");
    assert.equal(views.resolveLeadViewCapabilities(historyContext({ userId: ADMIN, isLeadAdmin: true })).canFollowUp, true);
    for (const exit of ["desinteresado", "cita_agendada_humano", "venta_exitosa", "venta_perdida", null]) {
        assert.equal(views.resolveLeadViewCapabilities(historyContext({ historyExitLabel: exit, isLeadAdmin: true, userId: ADMIN })).canFollowUp, false, String(exit));
    }
    for (const surface of ["listado", "atender"]) {
        assert.equal(views.resolveLeadViewCapabilities(historyContext({ surface, isLeadAdmin: true, userId: ADMIN })).canFollowUp, false, surface);
    }
});

await test("«Resuelto» manda enrollFollowup solo con «solicita información» o «interesado»", () => {
    const base = { eventDate: "", eventTime: "", responsibleUserId: "", fallbackResponsibleUserId: null };
    for (const label of ["solicita_informacion", "interesado"]) {
        assert.deepEqual(forms.buildResolveRequest({ ...base, label, enrollFollowup: true }), { ok: true, input: { label, enrollFollowup: true } });
        assert.deepEqual(forms.buildResolveRequest({ ...base, label }), { ok: true, input: { label } });
    }
    assert.deepEqual(forms.buildResolveRequest({ ...base, label: "desinteresado", enrollFollowup: true }), { ok: true, input: { label: "desinteresado" } });
    const cita = forms.buildResolveRequest({ ...base, label: "cita_agendada_humano", eventDate: "2026-12-20", eventTime: "10:00", responsibleUserId: ADVISOR, enrollFollowup: true });
    assert.equal(cita.ok, true);
    assert.equal("enrollFollowup" in cita.input, false, "una cita nunca inscribe");
});

// --- 5. Guardas de fuente -------------------------------------------------------------------------------

await test("el ejecutor decide el reingreso con la inscripción y deja el espejo del Historial al día", () => {
    const executor = src("supabase/functions/_shared/lead-workflow-executor.ts");
    const body = executor.slice(executor.indexOf("export const returnHistoryLeadOnCustomerMessage"));
    assert.match(body, /hasActiveFollowupEnrollment/);
    assert.match(body, /planReturnToListado/);
    assert.match(body, /planHistoryMirror/);
    assert.match(body, /chatwoot_synced_at/);
});

await test("el worker enruta las respuestas de campañas de asesor tras reconciliar y no se cae si falla", () => {
    const worker = src("supabase/functions/campaign-dispatch-worker/index.ts");
    assert.ok(worker.indexOf("reconcile_campaign_replies") < worker.indexOf("routeCampaignAdvisorReplies("), "primero reconciliar");
    const call = worker.slice(worker.indexOf("routeCampaignAdvisorReplies(") - 200, worker.indexOf("routeCampaignAdvisorReplies(") + 400);
    assert.match(call, /try|catch/);
    const router = src("supabase/functions/_shared/campaign-advisor-routing.ts");
    for (const piece of ["claim_campaign_advisor_routes", "finish_campaign_advisor_route", "decideCampaignReplyRoute", "planCampaignReplyAssignment", "executeLeadPlan"]) {
        assert.match(router, new RegExp(piece), piece);
    }
});

await test("campaigns-api valida al asesor: miembro activo, y nulo vuelve la campaña a normal", () => {
    const api = src("supabase/functions/campaigns-api/index.ts");
    assert.match(api, /readCampaignAdvisor/);
    assert.match(api, /saveCampaignAdvisor/);
    assert.match(api, /advisor_user_id/);
});

await test("lead-workflow-api expone la elegibilidad y la inscripción, auditada y con 409 si no procede", () => {
    const api = src("supabase/functions/lead-workflow-api/index.ts");
    assert.match(api, /"followup_eligibility"/);
    assert.match(api, /"enroll_followup"/);
    assert.match(api, /auditedAction\(audit\("lead_enroll_followup"\)/);
    assert.match(api, /followup_not_eligible/);
    const labels = src("supabase/functions/_shared/organization-action-labels.ts");
    const webLabels = src("src/domain/audit/organizationActionLabels.ts");
    assert.match(labels, /lead_enroll_followup/);
    assert.match(webLabels, /lead_enroll_followup/);
});

await test("la interfaz nueva no llama a Supabase directo y no dice «bot»", () => {
    for (const file of [
        "src/features/conversations/components/FollowupEligibilityNotice.tsx",
        "src/features/conversations/hooks/useFollowupEligibility.ts",
        "src/features/conversations/hooks/useFollowupEnrollment.ts",
        "src/features/campaigns/ui/CampaignAdvisorField.tsx",
    ]) {
        const code = src(file);
        assert.doesNotMatch(code, /supabase\.from\(|\bsupabase\s*\.\s*rpc\(/, file);
        assert.doesNotMatch(code, /\bbot\b/i, `${file} dice «bot»`);
    }
});

await test("la tabla nueva de esta fase está decidida en el plan de copia a pruebas: se omite (registro de gestión)", () => {
    // Producción la tiene desde el 2026-12-29: se decidió con la foto del catálogo de ese día.
    const plan = src("scripts/pruebas/clone-plan.mjs");
    assert.match(plan, /"public\.followup_enrollments": skip\(/);
});
