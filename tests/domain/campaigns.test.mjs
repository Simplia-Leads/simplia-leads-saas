/**
 * Campañas puntuales: teléfonos, ventanas por canal, plantillas de WhatsApp y
 * ciclo de una campaña. Doc: docs/campaigns/CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const phone = jiti("../../src/domain/phone/phoneNormalization.ts");
const windows = jiti("../../src/domain/campaigns/channelWindows.ts");
const template = jiti("../../src/domain/campaigns/whatsappTemplate.ts");
const model = jiti("../../src/domain/campaigns/campaignModel.ts");

const test = (name, fn) => {
    try {
        fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

// ---------------------------------------------------------------------------
// Teléfonos
// ---------------------------------------------------------------------------

test("número internacional con + se respeta", () => {
    assert.deepEqual(phone.normalizePhoneE164("+593 98 765 4321", "57"), { ok: true, e164: "+593987654321", digits: "593987654321" });
});

test("00 al inicio es internacional", () => {
    assert.equal(phone.normalizePhoneE164("0057 300 123 4567", "593").e164, "+573001234567");
});

test("número local se completa con el código del negocio y pierde el 0 troncal", () => {
    assert.equal(phone.normalizePhoneE164("0987654321", "593").e164, "+593987654321");
    assert.equal(phone.normalizePhoneE164("300 123 4567", "57").e164, "+573001234567");
    assert.equal(phone.normalizePhoneE164("55 1234 5678", "52").e164, "+525512345678");
});

test("si ya empieza por el código del negocio no se duplica", () => {
    assert.equal(phone.normalizePhoneE164("593987654321", "593").e164, "+593987654321");
});

test("local sin código de país por defecto es error explícito", () => {
    assert.deepEqual(phone.normalizePhoneE164("0987654321", ""), { ok: false, reason: "missing_country_code" });
});

test("vacío, letras, longitud y dígito repetido se rechazan", () => {
    assert.equal(phone.normalizePhoneE164("", "593").reason, "empty");
    assert.equal(phone.normalizePhoneE164("no tiene", "593").reason, "invalid_characters");
    assert.equal(phone.normalizePhoneE164("+12", "593").reason, "invalid_length");
    assert.equal(phone.normalizePhoneE164("+1234567890123456", "593").reason, "invalid_length");
    assert.equal(phone.normalizePhoneE164("+99999999999", "593").reason, "invalid_length");
});

test("inferCallingCode lee la zona UIT sin reglas de país", () => {
    assert.equal(phone.inferCallingCode("+593987654321"), "593");
    assert.equal(phone.inferCallingCode("+573001234567"), "57");
    assert.equal(phone.inferCallingCode("+525512345678"), "52");
    assert.equal(phone.inferCallingCode("+14155550100"), "1");
    assert.equal(phone.inferCallingCode("+34612345678"), "34");
    assert.equal(phone.inferCallingCode("123"), "");
});

// ---------------------------------------------------------------------------
// Ventanas por canal
// ---------------------------------------------------------------------------

const HOUR = 3_600_000;
const now = Date.UTC(2026, 10, 9, 12, 0, 0);

test("WhatsApp: abierta a las 23:59 h, cerrada a las 24 h", () => {
    const open = windows.resolveChannelWindow("whatsapp", now - (24 * HOUR - 60_000), now);
    assert.equal(open.open, true);
    assert.equal(open.remainingMs, 60_000);
    assert.equal(windows.resolveChannelWindow("whatsapp", now - 24 * HOUR, now).open, false);
});

test("TikTok tiene 48 h", () => {
    assert.equal(windows.resolveChannelWindow("tiktok", now - 47 * HOUR, now).open, true);
    assert.equal(windows.resolveChannelWindow("tiktok", now - 49 * HOUR, now).open, false);
});

test("Telegram no caduca; el widget nunca admite campañas", () => {
    assert.deepEqual(windows.resolveChannelWindow("telegram", now - 400 * HOUR, now), { open: true, expiresAtMs: null, remainingMs: null });
    assert.equal(windows.resolveChannelWindow("web", now - HOUR, now).open, false);
});

test("sin mensaje entrante no hay ventana", () => {
    assert.equal(windows.resolveChannelWindow("whatsapp", null, now).open, false);
});

test("fuera de ventana: solo WhatsApp usa plantilla; Instagram, Facebook y TikTok quedan bloqueados", () => {
    assert.equal(windows.CAMPAIGN_CHANNEL_RULES.whatsapp.outsideWindow, "template");
    for (const kind of ["instagram", "facebook", "tiktok"]) assert.equal(windows.CAMPAIGN_CHANNEL_RULES[kind].outsideWindow, "blocked");
    assert.equal(windows.CAMPAIGN_CHANNEL_RULES.telegram.outsideWindow, "never_expires");
});

test("clasificación de inbox de Chatwoot", () => {
    assert.equal(windows.classifyInboxChannelType("Channel::Whatsapp"), "whatsapp");
    assert.equal(windows.classifyInboxChannelType("Channel::FacebookPage"), "facebook");
    assert.equal(windows.classifyInboxChannelType("Channel::Api"), "other");
});

test("formato de lo que queda", () => {
    assert.equal(windows.formatWindowRemaining(23 * HOUR + 59 * 60_000), "23 h 59 min");
    assert.equal(windows.formatWindowRemaining(30_000), "menos de 1 min");
    assert.equal(windows.formatWindowRemaining(null), "Sin vencimiento");
    assert.equal(windows.formatWindowCountdown(23 * HOUR + 59 * 60_000 + 5_000), "23:59:05");
});

// ---------------------------------------------------------------------------
// Plantillas
// ---------------------------------------------------------------------------

const validDraft = {
    name: "recordatorio_cita",
    language: "es",
    category: "UTILITY",
    headerText: "Tu cita, {{nombre}}",
    bodyText: "Hola {{nombre}}, te esperamos el {{fecha}}. Responde para confirmar.",
    footerText: "Clínica Demo",
    buttons: [{ type: "QUICK_REPLY", text: "Confirmo" }],
    variables: [{ key: "nombre", example: "Ana" }, { key: "fecha", example: "12 de noviembre" }],
};

test("una plantilla correcta no tiene avisos", () => {
    assert.deepEqual(template.validateTemplateDraft(validDraft), []);
});

test("nombre con mayúsculas o espacios se rechaza; slugify lo arregla", () => {
    const issues = template.validateTemplateDraft({ ...validDraft, name: "Recordatorio Cita" });
    assert.equal(issues[0].field, "name");
    assert.equal(template.slugifyTemplateName("Recordatorio de cita ñandú"), "recordatorio_de_cita_nandu");
});

test("reglas de Meta para variables en el cuerpo", () => {
    const messages = (bodyText) => template.validateTemplateDraft({ ...validDraft, bodyText }).map((issue) => issue.message);
    assert.ok(messages("{{nombre}}, hola. Te esperamos el {{fecha}}.").some((m) => m.includes("empezar")));
    assert.ok(messages("Hola, te esperamos el {{fecha}}").some((m) => m.includes("terminar")));
    assert.ok(messages("Hola {{nombre}} {{fecha}} te esperamos.").some((m) => m.includes("seguidas")));
    assert.ok(messages("Hola {{Nombre Cliente}}, te esperamos.").some((m) => m.includes("no es válida")));
});

test("cada variable exige ejemplo", () => {
    const issues = template.validateTemplateDraft({ ...validDraft, variables: [{ key: "nombre", example: "Ana" }] });
    assert.ok(issues.some((issue) => issue.field === "variables" && issue.message.includes("{{fecha}}")));
});

test("encabezado: una variable máximo; pie sin variables; botón URL con https", () => {
    assert.ok(template.validateTemplateDraft({ ...validDraft, headerText: "{{a}} y {{b}}" }).some((i) => i.field === "header"));
    assert.ok(template.validateTemplateDraft({ ...validDraft, footerText: "Hola {{nombre}}" }).some((i) => i.field === "footer"));
    assert.ok(
        template.validateTemplateDraft({ ...validDraft, buttons: [{ type: "URL", text: "Ver", url: "http://x.com" }] })
            .some((i) => i.field === "buttons"),
    );
});

test("definición para Meta usa parámetros con nombre y ejemplos", () => {
    const definition = template.buildMetaTemplateDefinition(validDraft);
    assert.equal(definition.parameter_format, "NAMED");
    const body = definition.components.find((component) => component.type === "BODY");
    assert.deepEqual(body.example.body_text_named_params, [
        { param_name: "nombre", example: "Ana" },
        { param_name: "fecha", example: "12 de noviembre" },
    ]);
    assert.deepEqual(definition.components.find((c) => c.type === "BUTTONS").buttons, [{ type: "QUICK_REPLY", text: "Confirmo" }]);
});

test("componentes de envío: con nombre y posicionales", () => {
    assert.deepEqual(template.buildTemplateSendComponents(validDraft, { nombre: "Luis", fecha: "lunes" }), [
        { type: "header", parameters: [{ type: "text", parameter_name: "nombre", text: "Luis" }] },
        {
            type: "body",
            parameters: [
                { type: "text", parameter_name: "nombre", text: "Luis" },
                { type: "text", parameter_name: "fecha", text: "lunes" },
            ],
        },
    ]);
    assert.deepEqual(template.buildTemplateSendComponents({ headerText: "", bodyText: "Hola {{1}}, ok {{2}}." }, { 1: "A", 2: "" }), [
        { type: "body", parameters: [{ type: "text", text: "A" }, { type: "text", text: "-" }] },
    ]);
});

test("parseMetaTemplate lee plantillas posicionales creadas en Business Manager", () => {
    const parsed = template.parseMetaTemplate({
        name: "promo_mes",
        language: "es_MX",
        category: "MARKETING",
        components: [
            { type: "BODY", text: "Hola {{1}}, tenemos {{2}} para ti.", example: { body_text: [["Ana", "20% off"]] } },
            { type: "FOOTER", text: "Responde BAJA" },
            { type: "BUTTONS", buttons: [{ type: "URL", text: "Ver", url: "https://x.com" }, { type: "PHONE_NUMBER", text: "Llamar" }] },
        ],
    });
    assert.equal(template.resolveParameterFormat(parsed), "POSITIONAL");
    assert.deepEqual(parsed.variables, [{ key: "1", example: "Ana" }, { key: "2", example: "20% off" }]);
    assert.equal(parsed.buttons.length, 1);
    assert.equal(parsed.footerText, "Responde BAJA");
});

test("renderTemplateText marca lo que falta", () => {
    assert.equal(template.renderTemplateText("Hola {{nombre}}, el {{fecha}}.", { nombre: "Ana" }), "Hola Ana, el [fecha].");
});

test("estado desconocido de Meta cae a PENDING", () => {
    assert.equal(template.normalizeTemplateStatus("approved"), "APPROVED");
    assert.equal(template.normalizeTemplateStatus("cosa_rara"), "PENDING");
});

// ---------------------------------------------------------------------------
// Ciclo y validación de campañas
// ---------------------------------------------------------------------------

test("transiciones: no se borra una campaña enviando; se pausa o cancela primero", () => {
    assert.equal(model.canApplyCampaignAction("sending", "delete"), false);
    assert.equal(model.canApplyCampaignAction("sending", "pause"), true);
    assert.equal(model.canApplyCampaignAction("completed", "delete"), true);
    assert.equal(model.canApplyCampaignAction("completed", "edit"), false);
    assert.equal(model.canApplyCampaignAction("paused", "resume"), true);
});

test("lanzar con fecha futura programa; sin fecha envía", () => {
    assert.equal(model.nextCampaignStatus("draft", "launch", { scheduledAtMs: now + HOUR, nowMs: now }), "scheduled");
    assert.equal(model.nextCampaignStatus("draft", "launch", { scheduledAtMs: null, nowMs: now }), "sending");
    assert.equal(model.nextCampaignStatus("completed", "launch", { nowMs: now }), null);
});

test("filtros del historial: eliminadas solo en su pestaña", () => {
    assert.equal(model.matchesHistoryFilter({ status: "sending", deletedAt: null }, "active"), true);
    assert.equal(model.matchesHistoryFilter({ status: "cancelled", deletedAt: "2026-11-09" }, "finished"), false);
    assert.equal(model.matchesHistoryFilter({ status: "cancelled", deletedAt: "2026-11-09" }, "deleted"), true);
});

test("variables: nombre, columna, fijo y respaldo", () => {
    const values = model.resolveRecipientVariables(
        {
            nombre: { type: "lead_name", fallback: "cliente" },
            fecha: { type: "column", column: "Fecha cita" },
            empresa: { type: "fixed", value: "Clínica Demo" },
        },
        { name: "María José Pérez", columns: { "Fecha cita": "lunes 10" } },
    );
    assert.deepEqual(values, { nombre: "María", fecha: "lunes 10", empresa: "Clínica Demo" });
    const fallback = model.resolveRecipientVariables({ nombre: { type: "lead_name", fallback: "cliente" } }, { name: "+593987", columns: {} });
    assert.equal(fallback.nombre, "cliente");
});

test("mensaje de ventana sin nombre no deja «Hola ,»", () => {
    assert.equal(model.renderWindowMessage("Hola {{nombre}}, ¿seguimos?", "Ana Ruiz"), "Hola Ana, ¿seguimos?");
    assert.equal(model.renderWindowMessage("Hola {{nombre}}, ¿seguimos?", ""), "Hola, ¿seguimos?");
});

test("tandas: 250 destinatarios de 100 cada 10 min salen en 3 tandas, la última a los 20 min", () => {
    assert.deepEqual(model.planCampaignBatches(250, 100, 10), { batches: 3, lastBatchOffsetMinutes: 20 });
    assert.deepEqual(model.planCampaignBatches(0, 100, 10), { batches: 0, lastBatchOffsetMinutes: 0 });
});

test("validación de borrador", () => {
    const limits = model.DEFAULT_CAMPAIGN_LIMITS;
    const base = {
        name: "Reactivar interesados",
        kind: "window",
        audienceSource: "conversations",
        messageText: "Hola {{nombre}}, ¿te ayudo?",
        templateId: null,
        templateVariableKeys: [],
        variableMapping: {},
        batchSize: 100,
        batchIntervalMinutes: 10,
        scheduledAtMs: null,
    };
    assert.deepEqual(model.validateCampaignDraft(base, limits, now), []);
    assert.ok(model.validateCampaignDraft({ ...base, messageText: "Hola {{fecha}}" }, limits, now)[0].includes("{{fecha}}"));
    assert.ok(model.validateCampaignDraft({ ...base, audienceSource: "import" }, limits, now).length > 0);
    assert.ok(model.validateCampaignDraft({ ...base, batchSize: 9999 }, limits, now).length > 0);
    assert.ok(model.validateCampaignDraft({ ...base, scheduledAtMs: now - 2 * HOUR }, limits, now).some((e) => e.includes("pasó")));
    const templateDraft = {
        ...base,
        kind: "template",
        messageText: "",
        templateId: "t1",
        templateVariableKeys: ["nombre", "fecha"],
        variableMapping: { nombre: { type: "lead_name" } },
    };
    assert.ok(model.validateCampaignDraft(templateDraft, limits, now).some((e) => e.includes("{{fecha}}")));
});

test("límites desde billing_settings, con respaldo por defecto", () => {
    const limits = model.resolveCampaignLimits({ maxImportRows: 20000, maxBatchSize: "x" });
    assert.equal(limits.maxImportRows, 20000);
    assert.equal(limits.maxBatchSize, model.DEFAULT_CAMPAIGN_LIMITS.maxBatchSize);
});

// ---------------------------------------------------------------------------
// Datos que le faltan a una persona (2026-11-16): nunca se envía un hueco ni un «-»
// ---------------------------------------------------------------------------

test("dato del lead: usa su producto si lo tiene y el respaldo si no", () => {
    const mapping = { producto: { type: "lead_field", field: "producto", fallback: "nuestros servicios" } };
    assert.deepEqual(model.resolveRecipientVariables(mapping, { name: "Ana", columns: {}, leadFields: { producto: "Limpieza dental" } }), { producto: "Limpieza dental" });
    assert.deepEqual(model.resolveRecipientVariables(mapping, { name: "Ana", columns: {}, leadFields: {} }), { producto: "nuestros servicios" });
});

test("«No enviarle»: sin el dato queda vacío y el worker lo omite, aunque haya un respaldo escrito", () => {
    const mapping = { producto: { type: "lead_field", field: "producto", fallback: "algo", ifMissing: "skip" } };
    const values = model.resolveRecipientVariables(mapping, { name: "Ana", columns: {}, leadFields: {} });
    assert.deepEqual(model.findMissingRecipientValues(["producto"], values), ["producto"]);
});

test("un nombre que es solo un número cuenta como faltante", () => {
    const mapping = { nombre: { type: "lead_name", fallback: "" } };
    const values = model.resolveRecipientVariables(mapping, { name: "+593 99 123 4567", columns: {} });
    assert.deepEqual(model.findMissingRecipientValues(["nombre"], values), ["nombre"]);
});

test("validar exige decidir qué pasa si falta el dato (respaldo o no enviarle)", () => {
    const base = {
        name: "Reactivar", kind: "template", audienceSource: "conversations", messageText: "", templateId: "t1",
        templateVariableKeys: ["nombre", "producto"], batchSize: 100, batchIntervalMinutes: 10, scheduledAtMs: null,
    };
    const limits = model.DEFAULT_CAMPAIGN_LIMITS;
    const sinPolitica = model.validateCampaignDraft({ ...base, variableMapping: {
        nombre: { type: "lead_name" }, producto: { type: "lead_field", field: "producto" },
    } }, limits, 0);
    assert.ok(sinPolitica.some((error) => error.includes("{{nombre}}, {{producto}}") && error.includes("No enviarle")));
    const conPolitica = model.validateCampaignDraft({ ...base, variableMapping: {
        nombre: { type: "lead_name", fallback: "cliente" }, producto: { type: "lead_field", field: "producto", ifMissing: "skip" },
    } }, limits, 0);
    assert.deepEqual(conPolitica, []);
});

test("una lista de Excel no puede usar datos del lead de Chatwoot", () => {
    const errors = model.validateCampaignDraft({
        name: "Excel", kind: "template", audienceSource: "import", messageText: "", templateId: "t1",
        templateVariableKeys: ["producto"], batchSize: 100, batchIntervalMinutes: 10, scheduledAtMs: null,
        variableMapping: { producto: { type: "lead_field", field: "producto", fallback: "x" } },
    }, model.DEFAULT_CAMPAIGN_LIMITS, 0);
    assert.ok(errors.some((error) => error.includes("lista de Excel")));
});

test("sugerencias al elegir la plantilla: nombre, producto y columna del Excel con el mismo nombre", () => {
    assert.deepEqual(model.suggestVariableSource("nombre", "conversations", []), { type: "lead_name", fallback: "" });
    assert.deepEqual(model.suggestVariableSource("Producto", "conversations", []), { type: "lead_field", field: "producto", fallback: "" });
    assert.deepEqual(model.suggestVariableSource("producto", "import", ["Producto"]), { type: "column", column: "Producto", fallback: "" });
    assert.equal(model.suggestVariableSource("producto", "import", ["Otra"]), null);
    assert.equal(model.suggestVariableSource("nombre_del_test", "conversations", []), null);
});
