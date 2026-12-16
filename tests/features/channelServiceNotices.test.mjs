/**
 * Los tres interruptores de cada canal (Integraciones → Canales, 2026-12-15).
 *
 * Pedido del dueño: por canal, (1) asistente encendido o apagado, (2) con el asistente encendido y el negocio fuera
 * de horario, avisar o callar, (3) con el asistente apagado, avisar «te responderemos lo antes posible» o callar.
 * Un canal NUEVO entra con todo apagado; los canales que ya existían no cambian. Los avisos son solo información:
 * no retienen el mensaje ni responden después. Lo que se protege:
 *   - la tabla de verdad de qué recibe el cliente y los valores por defecto;
 *   - el dominio y su copia de las funciones son el mismo texto (`channelServiceNoticesParity`);
 *   - el aviso de «asistente apagado» se reserva antes de enviar, sale una vez por ventana, nunca lanza y no sale si
 *     una persona ya atiende (`agente`);
 *   - el webhook, `record_assistant_incident`, `list_channels` y la acción nueva usan los interruptores;
 *   - solo los canales que conecta el negocio entran apagados, no los que crea la activación;
 *   - el texto de fuera de horario de los ejemplos es el de n8n.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const read = (file) => readFile(path.join(root, file), "utf8");
const domain = jiti("../../src/domain/channels/channelServiceNotices.ts");
const examples = jiti("../../src/domain/channels/channelNoticeExamples.ts");
const bot = jiti("../../supabase/functions/_shared/channel-bot.ts");

const settings = (botEnabled, offHoursNoticeEnabled, botOffNoticeEnabled) => ({ botEnabled, offHoursNoticeEnabled, botOffNoticeEnabled });

test("qué recibe el cliente: la tabla de verdad de los tres interruptores", () => {
    const { decideChannelReply } = domain;
    // Asistente encendido
    assert.equal(decideChannelReply(settings(true, true, false), true), "assistant");
    assert.equal(decideChannelReply(settings(true, false, false), true), "assistant");
    assert.equal(decideChannelReply(settings(true, true, false), false), "off_hours_notice");
    assert.equal(decideChannelReply(settings(true, false, false), false), "silence_off_hours", "sin aviso de horario el asistente no dice nada");
    // Asistente apagado: el horario no importa
    assert.equal(decideChannelReply(settings(false, false, true), true), "bot_off_notice");
    assert.equal(decideChannelReply(settings(false, false, true), false), "bot_off_notice");
    assert.equal(decideChannelReply(settings(false, true, false), false), "silence_bot_off", "el aviso de horario no aplica con el asistente apagado");
    assert.equal(decideChannelReply(settings(false, false, false), true), "silence_bot_off");
});

test("sin fila el canal funciona como antes; un canal nuevo entra con todo apagado", () => {
    assert.deepEqual(domain.DEFAULT_CHANNEL_NOTICE_SETTINGS, settings(true, true, false));
    assert.deepEqual(domain.NEW_CHANNEL_NOTICE_SETTINGS, settings(false, false, false));
    assert.deepEqual(domain.resolveChannelNoticeSettings(null), domain.DEFAULT_CHANNEL_NOTICE_SETTINGS);
    assert.deepEqual(domain.resolveChannelNoticeSettings({}), domain.DEFAULT_CHANNEL_NOTICE_SETTINGS);
    assert.deepEqual(
        domain.resolveChannelNoticeSettings({ bot_enabled: false, off_hours_notice_enabled: false, bot_off_notice_enabled: true }),
        settings(false, false, true),
    );
    // Una fila vieja (solo `bot_enabled`) conserva el aviso de horario encendido.
    assert.deepEqual(domain.resolveChannelNoticeSettings({ bot_enabled: false }), settings(false, true, false));
    // Un valor que no es booleano no cambia nada.
    assert.deepEqual(domain.resolveChannelNoticeSettings({ bot_enabled: "no", off_hours_notice_enabled: 0 }), domain.DEFAULT_CHANNEL_NOTICE_SETTINGS);
});

test("el dominio y su copia de las funciones son el mismo texto", async () => {
    const [web, deno] = await Promise.all([
        read("src/domain/channels/channelServiceNotices.ts"),
        read("supabase/functions/_shared/channel-service-notices.ts"),
    ]);
    const body = (source) => source.replace(/\r\n/g, "\n").split("\n").filter((line) => !line.includes("Copia exacta de")).join("\n");
    assert.equal(body(deno), body(web));
});

test("los ejemplos usan los textos reales: el de n8n y el del aviso de asistente apagado", async () => {
    const off = examples.offHoursNoticeExample(true);
    assert.equal(off.messages[0].from, "client");
    assert.equal(off.messages[1].from, "bot");
    assert.ok(off.messages[1].text.startsWith(domain.OFF_HOURS_NOTICE_LEAD));
    assert.equal(examples.offHoursNoticeExample(false).messages.length, 1, "sin aviso el cliente no recibe nada");

    const botOff = examples.botOffNoticeExample(true);
    assert.equal(botOff.messages[1].text, "Gracias por tu mensaje. Te responderemos lo antes posible.");
    assert.equal(examples.botOffNoticeExample(false).messages.length, 1);
    for (const example of [off, botOff, examples.offHoursNoticeExample(false), examples.botOffNoticeExample(false)]) {
        assert.doesNotMatch(example.caption, /\bbot\b/i, "la pantalla dice asistente, nunca bot");
    }

    const n8n = await read("n8n/workflows/citas.json");
    assert.ok(n8n.includes(domain.OFF_HOURS_NOTICE_LEAD.trim()), "el aviso de fuera de horario es el de n8n");
});

test("el contacto con «agente» marcado ya tiene una persona: no se le manda el aviso", () => {
    assert.equal(bot.contactHasHumanAgent({ sender: { custom_attributes: { agente: true } } }), true);
    assert.equal(bot.contactHasHumanAgent({ conversation: { meta: { sender: { custom_attributes: { agente: "true" } } } } }), true);
    assert.equal(bot.contactHasHumanAgent({ sender: { custom_attributes: { agente: false } } }), false);
    assert.equal(bot.contactHasHumanAgent({ sender: {} }), false);
    assert.equal(bot.contactHasHumanAgent(null), false);
});

/** Cliente falso: rpc de la reserva y update del estado. */
const fakeNoticeClient = ({ claim = "claim-1", rpcError = null } = {}) => {
    const updates = [];
    const rpcCalls = [];
    return {
        updates,
        rpcCalls,
        client: {
            rpc: async (name, args) => { rpcCalls.push([name, args]); return { data: claim, error: rpcError }; },
            from: (table) => ({
                update: (values) => ({ eq: async (column, value) => { updates.push({ table, values, column, value }); return { error: null }; } }),
            }),
        },
    };
};
const access = { baseUrl: "https://chatwoot.example.test/", accountId: 5, apiToken: "token-de-prueba" };
const params = (overrides = {}) => ({ organizationId: "org-1", chatwootAccountId: 5, conversationId: 99, inboxId: 7, access, ...overrides });

const withFetch = async (impl, run) => {
    const original = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init }); return impl(url, init); };
    const originalError = console.error;
    console.error = () => {};
    try { return await run(calls); } finally { globalThis.fetch = original; console.error = originalError; }
};

test("aviso de asistente apagado: reserva, envía solo el texto del aviso y marca el resultado", async () => {
    const fake = fakeNoticeClient();
    await withFetch(async () => ({ ok: true, status: 200 }), async (calls) => {
        assert.equal(await bot.sendBotOffNotice(fake.client, params()), "sent");
        assert.equal(calls.length, 1);
        assert.equal(calls[0].url, "https://chatwoot.example.test/api/v1/accounts/5/conversations/99/messages");
        assert.equal(calls[0].init.headers.api_access_token, "token-de-prueba");
        const sent = JSON.parse(calls[0].init.body);
        assert.equal(sent.content, domain.BOT_OFF_NOTICE_TEXT);
        assert.equal(sent.message_type, "outgoing");
        assert.equal(sent.private, false);
    });
    assert.deepEqual(fake.rpcCalls[0], ["claim_channel_off_notice", {
        p_organization_id: "org-1", p_chatwoot_account_id: 5, p_conversation_id: 99, p_inbox_id: 7, p_window_hours: 12,
    }]);
    assert.deepEqual(fake.updates.map((u) => [u.values.status, u.value]), [["sent", "claim-1"]]);
});

test("aviso de asistente apagado: si ya salió uno en la ventana, no manda otro", async () => {
    const fake = fakeNoticeClient({ claim: null });
    await withFetch(async () => ({ ok: true, status: 200 }), async (calls) => {
        assert.equal(await bot.sendBotOffNotice(fake.client, params()), "skipped");
        assert.equal(calls.length, 0);
    });
    assert.equal(fake.updates.length, 0);
});

test("aviso de asistente apagado: nunca lanza y deja constancia del fallo", async () => {
    const rejected = fakeNoticeClient();
    await withFetch(async () => ({ ok: false, status: 500 }), async () => {
        assert.equal(await bot.sendBotOffNotice(rejected.client, params()), "failed");
    });
    assert.deepEqual(rejected.updates.map((u) => [u.values.status, u.values.detail]), [["failed", "HTTP 500"]]);

    const broken = fakeNoticeClient();
    await withFetch(async () => { throw new Error("red caída"); }, async () => {
        assert.equal(await bot.sendBotOffNotice(broken.client, params()), "failed");
    });
    assert.equal(broken.updates[0].values.status, "failed");

    const claimFails = fakeNoticeClient({ rpcError: { message: "boom" } });
    await withFetch(async () => ({ ok: true, status: 200 }), async (calls) => {
        assert.equal(await bot.sendBotOffNotice(claimFails.client, params()), "failed");
        assert.equal(calls.length, 0, "sin reserva no se envía");
    });

    const noAccess = fakeNoticeClient();
    assert.equal(await bot.sendBotOffNotice(noAccess.client, params({ access: null })), "skipped");
    assert.equal(await bot.sendBotOffNotice(noAccess.client, params({ conversationId: null })), "skipped");
    assert.equal(noAccess.rpcCalls.length, 0);
});

/** Cliente falso con la cadena from().select().eq()….maybeSingle() y el esquema cw. */
const fakeReader = (rows) => {
    const make = (table) => {
        const builder = {
            select: () => builder,
            eq: () => builder,
            limit: () => builder,
            maybeSingle: async () => rows[table] ?? { data: null, error: null },
        };
        return builder;
    };
    return { from: make, schema: () => ({ from: make }) };
};

test("aviso de fuera de horario por canal: apagado solo con la fila lo dice; ante la duda avisa", async () => {
    const conv = { data: { chatwoot_account_id: 5, chatwoot_inbox_id: 7 }, error: null };
    const on = fakeReader({ conversations_current_v2: conv, organization_channel_bot_settings: { data: { off_hours_notice_enabled: true }, error: null } });
    const off = fakeReader({ conversations_current_v2: conv, organization_channel_bot_settings: { data: { off_hours_notice_enabled: false }, error: null } });
    const noRow = fakeReader({ conversations_current_v2: conv });
    const noConversation = fakeReader({ organization_channel_bot_settings: { data: { off_hours_notice_enabled: false }, error: null } });
    const settingsError = fakeReader({ conversations_current_v2: conv, organization_channel_bot_settings: { data: null, error: { message: "x" } } });
    assert.equal(await bot.isOffHoursNoticeEnabledForConversation(on, "org-1", 99), true);
    assert.equal(await bot.isOffHoursNoticeEnabledForConversation(off, "org-1", 99), false);
    assert.equal(await bot.isOffHoursNoticeEnabledForConversation(noRow, "org-1", 99), true);
    assert.equal(await bot.isOffHoursNoticeEnabledForConversation(noConversation, "org-1", 99), true);
    assert.equal(await bot.isOffHoursNoticeEnabledForConversation(settingsError, "org-1", 99), true);
    assert.equal(await bot.isOffHoursNoticeEnabledForConversation(off, "org-1", "no-es-numero"), true);
});

test("un canal que conecta el negocio entra con todo apagado y reconectar no lo reinicia", async () => {
    const upserts = [];
    const client = { from: (table) => ({ upsert: async (row, options) => { upserts.push({ table, row, options }); return { error: null }; } }) };
    await bot.seedNewChannelNoticeSettings(client, { organizationId: "org-1", chatwootAccountId: 5, inboxId: 7, userId: "user-1" });
    assert.equal(upserts.length, 1);
    assert.equal(upserts[0].table, "organization_channel_bot_settings");
    assert.equal(upserts[0].row.bot_enabled, false);
    assert.equal(upserts[0].row.off_hours_notice_enabled, false);
    assert.equal(upserts[0].row.bot_off_notice_enabled, false);
    assert.equal(upserts[0].options.ignoreDuplicates, true, "no pisa lo que ya estaba guardado");

    const failing = { from: () => ({ upsert: async () => ({ error: { message: "x" } }) }) };
    const originalError = console.error;
    console.error = () => {};
    try { await bot.seedNewChannelNoticeSettings(failing, { organizationId: "org-1", chatwootAccountId: 5, inboxId: 7, userId: null }); } finally { console.error = originalError; }
});

test("el webhook, el runtime y la API usan los interruptores", async () => {
    const [webhook, runtime, api] = await Promise.all([
        read("supabase/functions/chatwoot-label-webhook/index.ts"),
        read("supabase/functions/qualification-runtime-api/index.ts"),
        read("supabase/functions/organization-integrations-api/index.ts"),
    ]);
    // Webhook: el aviso sale solo con el asistente apagado y el aviso encendido, y sin «agente».
    assert.match(webhook, /channelSettings\.botOffNoticeEnabled && !contactHasHumanAgent\(body\)/);
    assert.match(webhook, /sendBotOffNotice\(supabase,/);
    // Runtime: el aviso de horario se corta con el interruptor, después de aplicar la etiqueta.
    const labelAt = runtime.indexOf('applyBotLabels(db, organizationId, conversationId, { kind: "out_of_hours" })');
    const gateAt = runtime.indexOf("isOffHoursNoticeEnabledForConversation(db");
    assert.ok(gateAt > 0, "el aviso de horario lo corta el interruptor del canal");
    // Con la política de «una etiqueta» (rama de pruebas), la etiqueta fuera_de_horario se aplica aunque el aviso esté apagado.
    if (labelAt > 0) assert.ok(gateAt > labelAt, "la etiqueta fuera_de_horario se aplica aunque el aviso esté apagado");
    assert.match(runtime, /notify: false, channelNotice: "off"/);
    // API: la lista devuelve los dos avisos y la acción nueva es de administrador y queda en Actividad.
    assert.match(api, /offHoursNoticeEnabled: \(noticeSettingsByInbox\.get\(inbox\.id\)/);
    assert.match(api, /botOffNoticeEnabled: \(noticeSettingsByInbox\.get\(inbox\.id\)/);
    const start = api.indexOf('if (action === "set_channel_notice_enabled")');
    assert.ok(start > 0);
    const branch = api.slice(start, api.indexOf("\n        // Facebook, Instagram, TikTok y WhatsApp Embedded Signup", start + 10));
    assert.match(branch, /auditedAction\(orgActionAuditCtx\(\)/);
    assert.match(branch, /requireOrgAdmin\(profile\)/);
    assert.match(branch, /typeof body\.enabled !== "boolean"/);
    assert.match(branch, /off_hours_notice_enabled/);
    assert.match(branch, /bot_off_notice_enabled/);
    assert.doesNotMatch(branch, /bot_enabled/, "guardar un aviso no toca el interruptor del asistente");

    // Solo los canales que conecta el negocio entran apagados; la activación (onboarding) no.
    const seeds = api.match(/seedNewChannelNoticeSettings\(supabase,/g) ?? [];
    assert.equal(seeds.length, 4, "Telegram, sitio web, WhatsApp y el reclamo de los canales por OAuth");
    const onboardingAt = api.indexOf("pending.telegram_requested && !pending.telegram_inbox_id");
    const onboardingEnd = api.indexOf("return warnings;", onboardingAt);
    assert.doesNotMatch(api.slice(onboardingAt, onboardingEnd), /seedNewChannelNoticeSettings/);

    const [webLabels, denoLabels] = await Promise.all([
        read("src/domain/audit/organizationActionLabels.ts"),
        read("supabase/functions/_shared/organization-action-labels.ts"),
    ]);
    assert.match(webLabels, /set_channel_notice_enabled:/);
    assert.match(denoLabels, /set_channel_notice_enabled:/);
});

test("la migración: columnas con los valores de siempre y registro de avisos cerrado al navegador", async () => {
    const sql = await read("supabase/migrations/20261215120000_channel_service_notices.sql");
    assert.match(sql, /off_hours_notice_enabled boolean not null default true/);
    assert.match(sql, /bot_off_notice_enabled boolean not null default false/);
    assert.match(sql, /create table if not exists public\.channel_off_notices/);
    assert.match(sql, /alter table public\.channel_off_notices enable row level security/);
    assert.match(sql, /revoke all on (table )?public\.channel_off_notices from anon, authenticated/);
    assert.doesNotMatch(sql, /grant [^;]* on (table )?public\.channel_off_notices/i);
    assert.match(sql, /grant execute on function public\.claim_channel_off_notice[^;]* to service_role/);
});

test("la pantalla: el segundo interruptor cambia con el asistente y lleva su información", async () => {
    const [bar, notice, client] = await Promise.all([
        read("src/features/integrations/ui/ChannelBotSwitch.tsx"),
        read("src/features/integrations/ui/ChannelNoticeSwitch.tsx"),
        read("src/infrastructure/supabase/OrganizationIntegrationsClient.ts"),
    ]);
    assert.match(bar, /<ChannelNoticeSwitch channel=\{channel\} assistantEnabled=\{enabled\}/);
    assert.match(notice, /assistantEnabled \? "off_hours" : "bot_off"/);
    assert.match(notice, /offHoursNoticeExample\(value\)/);
    assert.match(notice, /botOffNoticeExample\(value\)/);
    assert.match(notice, /example\(true\)[\s\S]*example\(false\)/, "la simulación se muestra con el aviso activado y desactivado");
    assert.match(notice, /<Info /, "icono de información");
    assert.doesNotMatch(notice, /\bbot\b(?!_off)/i, "la pantalla dice asistente, nunca bot");
    assert.match(client, /offHoursNoticeEnabled: channel\.offHoursNoticeEnabled !== false/);
    assert.match(client, /botOffNoticeEnabled: channel\.botOffNoticeEnabled === true/);
    assert.match(client, /action: "set_channel_notice_enabled"/);
});
await import("./lopdNotice.test.mjs");
await import("./websiteWhatsAppInvite.test.mjs");
