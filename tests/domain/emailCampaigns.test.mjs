/**
 * Campañas por correo: correos, plantillas por bloques, HTML seguro, cupo del
 * buzón y validación del borrador. Doc: docs/campaigns/CAMPANAS_POR_CORREO.md
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const address = jiti("../../src/domain/email/emailAddress.ts");
const template = jiti("../../src/domain/campaigns/emailTemplate.ts");
const quota = jiti("../../src/domain/campaigns/emailCampaignQuota.ts");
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

// --- Correos -----------------------------------------------------------------

test("normalizeEmailAddress acepta formas comunes de un Excel", () => {
    assert.deepEqual(address.normalizeEmailAddress("  Maria.Perez@Ejemplo.COM "), { ok: true, email: "maria.perez@ejemplo.com" });
    assert.deepEqual(address.normalizeEmailAddress("María <maria+promo@ejemplo.com.ec>"), { ok: true, email: "maria+promo@ejemplo.com.ec" });
    assert.deepEqual(address.normalizeEmailAddress("mailto:ana@ejemplo.org"), { ok: true, email: "ana@ejemplo.org" });
});

test("normalizeEmailAddress rechaza lo que no es un correo", () => {
    for (const raw of ["ana", "ana@", "@ejemplo.com", "ana@ejemplo", "ana@@ejemplo.com", "ana..b@ejemplo.com", "ana@ejemplo.c", "ana perez@ejemplo.com", ".ana@ejemplo.com"]) {
        assert.equal(address.normalizeEmailAddress(raw).ok, false, raw);
    }
    assert.deepEqual(address.normalizeEmailAddress(""), { ok: false, reason: "empty" });
    assert.deepEqual(address.normalizeEmailAddress(`${"a".repeat(250)}@x.com`), { ok: false, reason: "too_long" });
});

test("normalizeEmailAddress no quita puntos ni +sufijos (no es la normalización antiabuso)", () => {
    assert.equal(address.normalizeEmailAddress("j.u.a.n+campana@gmail.com").email, "j.u.a.n+campana@gmail.com");
});

test("suggestEmailTypo solo sugiere, para los dominios mal escritos más comunes", () => {
    assert.equal(address.suggestEmailTypo("maria@gmial.com"), "maria@gmail.com");
    assert.equal(address.suggestEmailTypo("maria@hotmial.com"), "maria@hotmail.com");
    assert.equal(address.suggestEmailTypo("maria@gmail.com"), null);
    assert.equal(address.suggestEmailTypo("sin-arroba"), null);
});

test("maskEmailAddress oculta casi todo el usuario", () => {
    assert.equal(address.maskEmailAddress("maria@ejemplo.com"), "ma***@ejemplo.com");
    assert.equal(address.maskEmailAddress("a@ejemplo.com"), "a*@ejemplo.com");
});

// --- Plantillas ----------------------------------------------------------------

const baseDraft = () => ({
    name: "Promo de noviembre",
    subject: "Hola {{nombre}}, tenemos algo para ti",
    preheader: "Solo esta semana en {{sede}}",
    design: { accentColor: "#0F766E", logoUrl: "", footerText: "{{negocio}} · Av. Principal 123" },
    blocks: [
        { id: "b1", type: "heading", text: "Hola {{nombre}}" },
        { id: "b2", type: "paragraph", text: "Te escribimos por **{{producto}}**. Mira [el detalle](https://ejemplo.com/promo)." },
        { id: "b3", type: "button", text: "Quiero saber más", url: "https://ejemplo.com/agenda" },
    ],
});

const context = { businessName: "Clínica Demo", unsubscribeUrl: "https://simplialeads.com/baja?t=abc", audienceSource: "conversations" };

test("extractEmailTemplateVariableKeys recorre asunto, vista previa, bloques y firma, sin repetir", () => {
    assert.deepEqual(template.extractEmailTemplateVariableKeys(baseDraft()), ["nombre", "sede", "producto", "negocio"]);
});

test("validateEmailTemplate acepta una plantilla completa", () => {
    assert.deepEqual(template.validateEmailTemplate(baseDraft()), []);
});

test("validateEmailTemplate exige nombre, asunto y texto", () => {
    const messages = template.validateEmailTemplate({ ...baseDraft(), name: "", subject: " ", blocks: [{ id: "x", type: "divider" }] })
        .map((issue) => issue.field);
    assert.ok(messages.includes("name"));
    assert.ok(messages.includes("subject"));
    assert.ok(messages.includes("blocks"));
});

test("validateEmailTemplate rechaza enlaces inseguros, variables en URL y variables mal escritas", () => {
    const draft = baseDraft();
    draft.blocks.push({ id: "b4", type: "button", text: "Clic", url: "javascript:alert(1)" });
    draft.blocks.push({ id: "b5", type: "button", text: "Clic", url: "https://ejemplo.com/{{nombre}}" });
    draft.blocks.push({ id: "b6", type: "paragraph", text: "Hola {{ Nombre }} y [aquí](ftp://x.com)" });
    draft.blocks.push({ id: "b7", type: "image", url: "http://ejemplo.com/foto.png", alt: "", link: "" });
    const text = template.validateEmailTemplate(draft).map((issue) => issue.message).join("\n");
    assert.match(text, /Bloque 4 \(botón\): el enlace debe empezar con https/);
    assert.match(text, /Bloque 5 \(botón\): el enlace debe empezar con https/);
    assert.match(text, /\{\{ Nombre \}\} no es una variable válida/);
    assert.match(text, /el enlace «ftp:\/\/x\.com» no es válido/);
    assert.match(text, /Bloque 7 \(imagen\): sube la imagen o pega un enlace https/);
});

test("validateEmailTemplate respeta los topes de botones e imágenes", () => {
    const draft = baseDraft();
    for (let index = 0; index < 3; index += 1) draft.blocks.push({ id: `x${index}`, type: "button", text: "B", url: "https://e.com" });
    for (let index = 0; index < 4; index += 1) draft.blocks.push({ id: `i${index}`, type: "image", url: "https://e.com/a.png", alt: "", link: "" });
    const text = template.validateEmailTemplate(draft).map((issue) => issue.message).join("\n");
    assert.match(text, /Hasta 3 botones/);
    assert.match(text, /Hasta 3 imágenes/);
});

test("renderEmailTemplate escapa los datos del lead: nunca HTML ni enlaces inyectados", () => {
    const values = { nombre: "<script>alert(1)</script>", producto: "[gana](https://malo.com) **x**", sede: "Centro", negocio: "Clínica Demo" };
    const rendered = template.renderEmailTemplate(baseDraft(), values, context);
    assert.doesNotMatch(rendered.html, /<script>/);
    assert.match(rendered.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.doesNotMatch(rendered.html, /href="https:\/\/malo\.com"/, "un dato del lead no puede volverse enlace");
    assert.match(rendered.html, /href="https:\/\/ejemplo\.com\/promo"/, "el enlace del negocio sí se respeta");
    assert.match(rendered.html, /<strong>\[gana\]\(https:\/\/malo\.com\) \*\*x\*\*<\/strong>/);
});

test("renderEmailTemplate siempre lleva el pie legal y la baja", () => {
    const rendered = template.renderEmailTemplate(baseDraft(), { nombre: "Ana", producto: "el plan", sede: "Centro", negocio: "Clínica Demo" }, context);
    assert.match(rendered.html, /Recibes este correo porque te comunicaste con Clínica Demo\./);
    assert.match(rendered.html, /href="https:\/\/simplialeads\.com\/baja\?t=abc"/);
    assert.match(rendered.text, /Para no recibir más correos de Clínica Demo: https:\/\/simplialeads\.com\/baja\?t=abc/);
    const imported = template.renderEmailTemplate(baseDraft(), {}, { ...context, audienceSource: "import" });
    assert.match(imported.html, /porque aceptaste recibir información de Clínica Demo/);
});

test("renderEmailTemplate: asunto y texto plano con los datos; vista previa marca lo que falta", () => {
    const rendered = template.renderEmailTemplate(baseDraft(), { nombre: "Ana", producto: "el plan", sede: "Centro", negocio: "Clínica Demo" }, context);
    assert.equal(rendered.subject, "Hola Ana, tenemos algo para ti");
    assert.equal(rendered.preheader, "Solo esta semana en Centro");
    assert.match(rendered.text, /Te escribimos por el plan\. Mira el detalle \(https:\/\/ejemplo\.com\/promo\)\./);
    assert.match(rendered.text, /Quiero saber más: https:\/\/ejemplo\.com\/agenda/);
    const preview = template.renderEmailTemplate(baseDraft(), {}, { ...context, showMissingAsPlaceholder: true });
    assert.equal(preview.subject, "Hola [nombre], tenemos algo para ti");
});

test("renderEmailTemplate elige un texto de botón legible sobre el color", () => {
    const light = template.renderEmailTemplate({ ...baseDraft(), design: { ...baseDraft().design, accentColor: "#FDE68A" } }, {}, context);
    assert.match(light.html, /color:#111827;text-decoration:none/);
    const dark = template.renderEmailTemplate(baseDraft(), {}, context);
    assert.match(dark.html, /color:#FFFFFF;text-decoration:none/);
});

test("assessEmailContentRisk avisa sin bloquear", () => {
    const risky = {
        ...baseDraft(),
        subject: "GRATIS SOLO HOY!!!",
        preheader: "",
        blocks: [{ id: "i", type: "image", url: "https://e.com/a.png", alt: "", link: "https://bit.ly/x" }],
    };
    const warnings = template.assessEmailContentRisk(risky).join("\n");
    assert.match(warnings, /mayúsculas/);
    assert.match(warnings, /gratis/i);
    assert.match(warnings, /exclamación/);
    assert.match(warnings, /acortador/);
    assert.match(warnings, /casi solo imagen/);
    assert.match(warnings, /vista previa/);
    assert.deepEqual(template.assessEmailContentRisk({ ...baseDraft(), subject: "Tu cita", preheader: "Detalles" }), []);
});

test("normalizeEmailTemplateDraft descarta bloques desconocidos y completa ids", () => {
    const draft = template.normalizeEmailTemplateDraft({ subject: "Hola", blocks: [{ type: "html", text: "<b>x</b>" }, { type: "paragraph", text: "ok" }] });
    assert.equal(draft.blocks.length, 1);
    assert.equal(draft.blocks[0].id, "b2");
});

// --- Cupo del buzón ------------------------------------------------------------

const readiness = (overrides = {}) => quota.parseEmailCampaignReadiness({
    planTier: "paid",
    provider: "google",
    connected: true,
    mailbox: "ventas@negocio.com",
    tier: "google_workspace",
    tierDailyCap: 1500,
    warmupDay: 1,
    warmupSchedule: [50, 100, 200, 400, 800],
    dailyCap: 50,
    remainingToday: 50,
    ...overrides,
});

test("estimateEmailDelivery sigue el calentamiento y después el cupo completo", () => {
    assert.deepEqual(quota.estimateEmailDelivery(0, readiness()), { days: 0, perDay: [] });
    assert.deepEqual(quota.estimateEmailDelivery(120, readiness()).perDay, [50, 70]);
    assert.deepEqual(quota.estimateEmailDelivery(4000, readiness()).perDay, [50, 100, 200, 400, 800, 1500, 950]);
    // Sin cupo hoy, el primer envío sale mañana.
    assert.deepEqual(quota.estimateEmailDelivery(10, readiness({ remainingToday: 0, warmupDay: 9 })).perDay, [0, 10]);
});

test("emailCampaignRequirements: sin correo conectado no se puede crear; sin cuenta conocida solo se avisa", () => {
    assert.equal(quota.canCreateEmailCampaigns(readiness()), true);
    assert.equal(quota.canCreateEmailCampaigns(readiness({ connected: false })), false);
    assert.equal(quota.canCreateEmailCampaigns(readiness({ planTier: "trial" })), false);
    assert.equal(quota.canCreateEmailCampaigns(readiness({ blockReason: "email_auth_failed" })), false);
    assert.equal(quota.canCreateEmailCampaigns(readiness({ blockReason: "daily_limit" })), true, "el límite diario se resuelve solo");
    const withoutMailbox = readiness({ mailbox: null });
    assert.equal(quota.canCreateEmailCampaigns(withoutMailbox), true);
    assert.equal(quota.emailCampaignRequirements(withoutMailbox).find((item) => item.key === "mailbox").ok, false);
});

test("parseEmailCampaignReadiness tolera datos incompletos", () => {
    const parsed = quota.parseEmailCampaignReadiness({ tier: "otro", blockReason: "raro" });
    assert.equal(parsed.tier, "gmail_consumer");
    assert.equal(parsed.blockReason, null);
    assert.equal(parsed.connected, false);
});

// --- Borrador de campaña --------------------------------------------------------

const emailDraft = (overrides = {}) => ({
    name: "Reactivar",
    kind: "email",
    audienceSource: "conversations",
    messageText: "",
    templateId: null,
    templateVariableKeys: ["nombre"],
    variableMapping: { nombre: { type: "lead_name", fallback: "cliente" } },
    batchSize: 500,
    batchIntervalMinutes: 5,
    scheduledAtMs: null,
    emailTemplateId: "tpl-1",
    senderName: "Clínica Demo",
    replyTo: "",
    ...overrides,
});

test("validateCampaignDraft acepta una campaña por correo completa", () => {
    assert.deepEqual(model.validateCampaignDraft(emailDraft(), model.DEFAULT_CAMPAIGN_LIMITS, Date.now()), []);
});

test("validateCampaignDraft pide plantilla, remitente seguro y «Responder a» válido", () => {
    const errors = model.validateCampaignDraft(
        emailDraft({ emailTemplateId: null, senderName: 'Clínica "Demo"\r\nBcc: x@y.com', replyTo: "no-es-correo" }),
        model.DEFAULT_CAMPAIGN_LIMITS,
        Date.now(),
    ).join("\n");
    assert.match(errors, /Elige una plantilla de correo/);
    assert.match(errors, /no puede tener comillas/);
    assert.match(errors, /«Responder a» debe ser un correo válido/);
});

test("validateCampaignDraft de correo exige qué hacer si falta un dato", () => {
    const errors = model.validateCampaignDraft(
        emailDraft({ variableMapping: { nombre: { type: "lead_name", fallback: "" } } }),
        model.DEFAULT_CAMPAIGN_LIMITS,
        Date.now(),
    ).join("\n");
    assert.match(errors, /escribe qué poner si una persona no tiene ese dato/);
});

test("suggestVariableSource sugiere el nombre del negocio como texto fijo", () => {
    assert.deepEqual(model.suggestVariableSource("negocio", "conversations", [], { businessName: "Clínica Demo" }), { type: "fixed", value: "Clínica Demo" });
    assert.equal(model.suggestVariableSource("negocio", "conversations", []), null);
});
