/**
 * Asistente de Ventas encendido o apagado por canal (Integraciones → Canales, 2026-12-02).
 *
 * Pedido del dueño: con WhatsApp e Instagram encendidos y Facebook apagado, el asistente solo
 * responde en WhatsApp e Instagram. Lo que se protege:
 *   - el canal se lee del evento de Chatwoot en sus tres formas;
 *   - un canal apagado NO se encola para el asistente, y el filtro va ANTES de la cola;
 *   - un error al leer el ajuste deja responder al asistente (un cliente sin respuesta es peor);
 *   - Campañas → Seguimiento automático tampoco escribe en un canal apagado, sin perder la
 *     exclusión de conversaciones borradas ni la regla del casteo bigint → text;
 *   - la tabla no es legible desde el navegador y solo un administrador cambia el ajuste.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const { incomingMessageInboxId, isChannelBotDisabled } = jiti("../../supabase/functions/_shared/channel-bot.ts");
const read = (file) => readFile(path.join(root, file), "utf8");

/** Cliente falso con la misma cadena que usa el módulo: from().select().eq()…maybeSingle(). */
const fakeSupabase = (result) => {
    const calls = [];
    const builder = {
        select: () => builder,
        eq: (column, value) => { calls.push([column, value]); return builder; },
        maybeSingle: async () => result,
    };
    return { calls, client: { from: (table) => { calls.push(["from", table]); return builder; } } };
};

test("el canal se lee del evento de Chatwoot en sus tres formas", () => {
    assert.equal(incomingMessageInboxId({ inbox: { id: 7 } }), 7);
    assert.equal(incomingMessageInboxId({ conversation: { inbox_id: "9" } }), 9);
    assert.equal(incomingMessageInboxId({ inbox_id: 3 }), 3);
    assert.equal(incomingMessageInboxId({ inbox: { id: 0 }, conversation: { inbox_id: 4 } }), 4);
    assert.equal(incomingMessageInboxId({}), null);
    assert.equal(incomingMessageInboxId(null), null);
});

test("apagado solo si la fila dice bot_enabled = false; sin fila o con error, responde", async () => {
    const off = fakeSupabase({ data: { bot_enabled: false }, error: null });
    assert.equal(await isChannelBotDisabled(off.client, "org-1", 1, 7), true);
    assert.deepEqual(off.calls, [
        ["from", "organization_channel_bot_settings"],
        ["organization_id", "org-1"],
        ["chatwoot_account_id", 1],
        ["chatwoot_inbox_id", 7],
    ]);

    const on = fakeSupabase({ data: { bot_enabled: true }, error: null });
    assert.equal(await isChannelBotDisabled(on.client, "org-1", 1, 7), false);

    const noRow = fakeSupabase({ data: null, error: null });
    assert.equal(await isChannelBotDisabled(noRow.client, "org-1", 1, 7), false);

    const originalError = console.error;
    console.error = () => {};
    try {
        const failing = fakeSupabase({ data: null, error: { message: "timeout" } });
        assert.equal(await isChannelBotDisabled(failing.client, "org-1", 1, 7), false);
    } finally {
        console.error = originalError;
    }

    const unknownInbox = fakeSupabase({ data: { bot_enabled: false }, error: null });
    assert.equal(await isChannelBotDisabled(unknownInbox.client, "org-1", 1, null), false);
    assert.equal(unknownInbox.calls.length, 0, "sin canal no se consulta nada");
});

test("el webhook decide el canal ANTES de encolar para el asistente", async () => {
    const source = await read("supabase/functions/chatwoot-label-webhook/index.ts");
    const gateAt = source.indexOf("loadChannelNoticeSettings(");
    const enqueueAt = source.indexOf('.from("bot_event_deliveries")');
    assert.ok(gateAt > 0 && enqueueAt > gateAt, "el filtro por canal va antes de la cola");
    assert.match(source, /if \(!channelBotOff && \(deliveryMapping/);
    assert.match(source, /incomingMessageInboxId\(body\)/);
    assert.match(source, /const channelBotOff = !channelSettings\.botEnabled/);
});

test("la migración: tabla cerrada al navegador y seguimiento automático sin canales apagados", async () => {
    const sql = await read("supabase/migrations/20261202100000_channel_bot_toggle.sql");
    assert.match(sql, /create table if not exists public\.organization_channel_bot_settings/);
    assert.match(sql, /references public\.organizations\(id\) on delete cascade/);
    assert.match(sql, /alter table public\.organization_channel_bot_settings enable row level security/);
    assert.match(sql, /revoke all on table public\.organization_channel_bot_settings from anon, authenticated/);
    assert.doesNotMatch(sql, /grant [^;]* on (table )?public\.organization_channel_bot_settings/i);

    const body = sql.slice(sql.indexOf("create or replace function public.claim_due_followups"));
    assert.match(body, /CHANNEL_BOT_TOGGLE_2026_12_02/);
    assert.match(body, /and not s\.bot_enabled/);
    assert.match(body, /cv\.chatwoot_conversation_id::text = cs\.conversation_id/);
    assert.match(body, /cw\.conversation_source_tombstones/, "conserva la exclusión de conversaciones borradas");
    // El comentario de la función nombra el casteo prohibido; se mira solo el código.
    // Con CRLF (checkout en Windows) el `.` no consume el \r y el comentario no se quitaba: se parte por \r?\n.
    const code = body.split(/\r?\n/).map((line) => line.replace(/--.*$/, "")).join("\n");
    assert.doesNotMatch(code, /conversation_id::bigint/, "nunca castear el text libre a bigint");
    assert.match(body, /#variable_conflict use_column/);
});

test("la API: solo un administrador cambia el ajuste, queda en Actividad y la lista lo muestra", async () => {
    const api = await read("supabase/functions/organization-integrations-api/index.ts");
    const start = api.indexOf('if (action === "set_channel_bot_enabled")');
    assert.ok(start > 0, "existe la acción set_channel_bot_enabled");
    const branch = api.slice(start, api.indexOf("\n        if (action ===", start + 10));
    assert.match(branch, /auditedAction\(orgActionAuditCtx\(\)/);
    assert.match(branch, /requireOrgAdmin\(profile\)/);
    assert.match(branch, /typeof body\.enabled !== "boolean"/);
    assert.match(branch, /onConflict: "organization_id,chatwoot_account_id,chatwoot_inbox_id"/);

    assert.match(api, /botEnabled: !botOffInboxIds\.has\(inbox\.id\)/);
    const deleteBranch = api.slice(api.indexOf('if (action === "delete_channel")'), start);
    assert.match(deleteBranch, /\.from\("organization_channel_bot_settings"\)\s*\.delete\(\)/);

    const [webLabels, denoLabels] = await Promise.all([
        read("src/domain/audit/organizationActionLabels.ts"),
        read("supabase/functions/_shared/organization-action-labels.ts"),
    ]);
    assert.match(webLabels, /set_channel_bot_enabled:/);
    assert.match(denoLabels, /set_channel_bot_enabled:/);
});

test("la pantalla: cada canal tiene su interruptor y un servidor viejo cuenta como encendido", async () => {
    const [client, card, tab] = await Promise.all([
        read("src/infrastructure/supabase/OrganizationIntegrationsClient.ts"),
        read("src/features/integrations/ui/ChannelCard.tsx"),
        read("src/features/integrations/ui/ChannelsTab.tsx"),
    ]);
    assert.match(client, /botEnabled: channel\.botEnabled !== false/);
    assert.match(client, /action: "set_channel_bot_enabled"/);
    assert.match(card, /<ChannelBotSwitch channel=\{channel\}/);
    assert.match(tab, /<ChannelBotSwitch channel=\{channel\}/, "también en «Otros canales»");
});

// Los avisos por canal (2026-12-15) se registran aquí: package.json no admite entradas nuevas (tope de 8191 caracteres en Windows).
await import("./channelServiceNotices.test.mjs");
