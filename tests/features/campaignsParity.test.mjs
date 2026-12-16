/**
 * Paridad de campañas entre el navegador, las Edge Functions y SQL.
 *
 * - src/domain/phone/phoneNormalization.ts  ↔ supabase/functions/_shared/phone.ts
 * - src/domain/campaigns/whatsappTemplate.ts ↔ supabase/functions/_shared/whatsapp-template.ts
 * - src/domain/campaigns/campaignModel.ts    ↔ supabase/functions/_shared/campaign-model.ts
 * - src/domain/campaigns/channelWindows.ts   ↔ public.campaign_channel_kind / campaign_channel_window_hours
 *   / campaign_channel_supports_window (migración de campañas)
 *
 * Por qué: la UI valida y muestra la vista previa, pero quien decide es el
 * servidor. Si divergen, el editor aprueba una plantilla que la API rechaza, o
 * peor: el contador dice «en ventana» y el worker la descarta como vencida.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const jiti = createJiti(import.meta.url);

const pairs = [
    ["src/domain/phone/phoneNormalization.ts", "supabase/functions/_shared/phone.ts"],
    ["src/domain/campaigns/whatsappTemplate.ts", "supabase/functions/_shared/whatsapp-template.ts"],
    ["src/domain/campaigns/campaignModel.ts", "supabase/functions/_shared/campaign-model.ts"],
    // Campañas por correo: la vista previa del editor y el correo que envía el worker salen de la misma función.
    ["src/domain/email/emailAddress.ts", "supabase/functions/_shared/email-address.ts"],
    ["src/domain/campaigns/emailTemplate.ts", "supabase/functions/_shared/email-template.ts"],
];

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

/** La copia Deno solo puede diferir en su primera línea («Copia exacta de …»). */
const withoutMirrorHeader = (text) => text.replace(/\r\n/g, "\n").replace(/^\/\/ Copia exacta de [^\n]*\n/, "");

for (const [frontendPath, backendPath] of pairs) {
    test(`${backendPath} es copia exacta de ${frontendPath}`, () => {
        const frontend = readFileSync(path.join(root, frontendPath), "utf8").replace(/\r\n/g, "\n");
        const backend = withoutMirrorHeader(readFileSync(path.join(root, backendPath), "utf8"));
        assert.equal(backend, frontend, `Copia ${frontendPath} sobre ${backendPath} (conservando la línea de cabecera).`);
    });
}

const frontendPhone = jiti("../../src/domain/phone/phoneNormalization.ts");
const backendPhone = jiti("../../supabase/functions/_shared/phone.ts");
for (const [raw, code] of [["0987654321", "593"], ["+1 415 555 0100", ""], ["300-123-4567", "57"], ["abc", "593"], ["", "52"]]) {
    test(`normalizePhoneE164 paridad: ${JSON.stringify(raw)} / ${code}`, () => {
        assert.deepEqual(frontendPhone.normalizePhoneE164(raw, code), backendPhone.normalizePhoneE164(raw, code));
    });
}

const frontendTemplate = jiti("../../src/domain/campaigns/whatsappTemplate.ts");
const backendTemplate = jiti("../../supabase/functions/_shared/whatsapp-template.ts");
test("validateTemplateDraft paridad", () => {
    const draft = {
        name: "Promo Mes",
        language: "xx",
        category: "MARKETING",
        headerText: "{{a}} {{b}}",
        bodyText: "{{nombre}} {{fecha}}",
        footerText: "{{x}}",
        buttons: [{ type: "URL", text: "", url: "ftp://x" }],
        variables: [],
    };
    assert.deepEqual(frontendTemplate.validateTemplateDraft(draft), backendTemplate.validateTemplateDraft(draft));
});

// --- Ventanas por canal contra SQL -------------------------------------------

const migrationsDir = path.join(root, "supabase", "migrations");
const latestDefinition = (name) => {
    const files = readdirSync(migrationsDir).filter((file) => file.endsWith(".sql")).sort().reverse();
    for (const file of files) {
        const sql = readFileSync(path.join(migrationsDir, file), "utf8");
        const start = sql.indexOf(`create or replace function public.${name}(`);
        if (start >= 0) return sql.slice(start, sql.indexOf("$$;", start));
    }
    throw new Error(`No se encontró public.${name} en las migraciones`);
};

const windows = jiti("../../src/domain/campaigns/channelWindows.ts");

test("campaign_channel_kind clasifica igual que classifyInboxChannelType", () => {
    const sql = latestDefinition("campaign_channel_kind");
    const mapping = [...sql.matchAll(/when '([^']+)' then '([a-z]+)'/g)].map((match) => [match[1], match[2]]);
    assert.ok(mapping.length >= 6, "no se leyó el mapeo SQL");
    for (const [channelType, kind] of mapping) {
        assert.equal(windows.classifyInboxChannelType(channelType), kind, channelType);
    }
    assert.match(sql, /else 'other'/);
});

test("campaign_channel_window_hours coincide con CAMPAIGN_CHANNEL_RULES", () => {
    const sql = latestDefinition("campaign_channel_window_hours");
    const hours = Object.fromEntries([...sql.matchAll(/when '([a-z]+)' then (\d+)/g)].map((match) => [match[1], Number(match[2])]));
    for (const rule of Object.values(windows.CAMPAIGN_CHANNEL_RULES)) {
        assert.equal(hours[rule.kind] ?? null, rule.windowHours, rule.kind);
    }
});

test("campaign_channel_supports_window coincide con supportsWindowCampaigns", () => {
    const sql = latestDefinition("campaign_channel_supports_window");
    const list = sql.match(/in \(([^)]*)\)/)[1].split(",").map((item) => item.trim().replace(/'/g, "")).sort();
    assert.deepEqual(list, [...windows.WINDOW_CAMPAIGN_CHANNELS].sort());
});

// --- Campañas por correo -----------------------------------------------------

const frontendEmail = jiti("../../src/domain/campaigns/emailTemplate.ts");
const backendEmail = jiti("../../supabase/functions/_shared/email-template.ts");

test("renderEmailTemplate da el mismo correo en la vista previa y en el worker", () => {
    const draft = {
        name: "Promo",
        subject: "Hola {{nombre}}",
        preheader: "Para {{nombre}}",
        design: { accentColor: "#0F766E", logoUrl: "", footerText: "Av. Siempre Viva 123" },
        blocks: [
            { id: "b1", type: "heading", text: "Hola **{{nombre}}**" },
            { id: "b2", type: "paragraph", text: "Mira [nuestro sitio](https://ejemplo.com) y {{producto}}." },
            { id: "b3", type: "button", text: "Agendar", url: "https://ejemplo.com/agenda" },
        ],
    };
    const values = { nombre: "<b>Ana</b>", producto: "el plan" };
    const context = { businessName: "Clínica Demo", unsubscribeUrl: "https://simplialeads.com/baja?t=x", audienceSource: "conversations" };
    assert.deepEqual(frontendEmail.renderEmailTemplate(draft, values, context), backendEmail.renderEmailTemplate(draft, values, context));
    assert.deepEqual(frontendEmail.validateEmailTemplate(draft), backendEmail.validateEmailTemplate(draft));
});

test("el claim de WhatsApp nunca reclama un destinatario de una campaña por correo", () => {
    // Las campañas `email` no tienen plantilla de WhatsApp: la condición del claim es falsa para ellas.
    // Si alguien la relaja (por ejemplo «cp.kind <> 'template' or …»), el worker de WhatsApp
    // empezaría a mandar correos por Chatwoot. Ver 20261120120000_email_campaigns.sql §6.
    const sql = latestDefinition("claim_campaign_recipients");
    assert.match(sql, /and \(cp\.kind = 'window' or \(t\.status = 'APPROVED' and t\.deleted_at is null\)\)/);
});

test("el claim de correo solo toma campañas `email`", () => {
    const sql = latestDefinition("claim_email_campaign_recipients");
    const due = sql.slice(sql.indexOf("with due as"), sql.indexOf("claimed as"));
    assert.match(due, /cp\.kind = 'email'/);
    assert.match(due, /r\.email is not null/);
    assert.match(sql, /public\.email_campaign_readiness\(v_org\)/, "el cupo sale de la misma función que muestra la pantalla");
});

// Cupo del buzón compartido entre el asistente y las campañas por correo (reserva, espejo TS ↔ SQL en PGlite).
await import("./emailQuotaAssistantReserve.test.mjs");
