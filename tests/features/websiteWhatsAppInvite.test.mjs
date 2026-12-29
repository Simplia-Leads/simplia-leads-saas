/**
 * Invitación a WhatsApp del canal «Sitio web» (Integraciones → Canales, 2026-12-15).
 *
 * Pedido del dueño: el primer mensaje de un visitante del chat del sitio web recibe una invitación a su WhatsApp
 * (mensaje editable + enlace), una sola vez. Lo que se protege:
 *   - solo se aceptan enlaces `https://wa.me/<dígitos>` o `https://api.whatsapp.com/send?phone=<dígitos>`;
 *     el mensaje es texto plano de hasta 300 caracteres y el enlace se concatena al enviarlo;
 *   - el dominio y su copia de las funciones son el mismo texto (`websiteWhatsAppInviteParity`);
 *   - se reserva antes de enviar (`claim_website_whatsapp_invite`): una sola vez por conversación, nunca lanza;
 *   - el webhook la manda antes de encolar el mensaje al asistente, y no con el asistente apagado ni con «agente»;
 *   - la acción de guardar es de administrador, valida con el dominio, solo aplica al canal Sitio web y queda en
 *     Actividad; la migración cierra la tabla al navegador.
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
const domain = jiti("../../src/domain/channels/websiteWhatsAppInvite.ts");
const bot = jiti("../../supabase/functions/_shared/channel-bot.ts");

const URL_OK = "https://wa.me/593000000000";
const invite = (overrides = {}) => ({ enabled: true, message: "Escríbenos por WhatsApp:", whatsappUrl: URL_OK, ...overrides });

test("solo se aceptan enlaces de WhatsApp con el número en dígitos", () => {
    assert.equal(domain.isValidWhatsAppUrl("https://wa.me/593000000000"), true);
    assert.equal(domain.isValidWhatsAppUrl("  https://wa.me/593000000000  "), true);
    assert.equal(domain.isValidWhatsAppUrl("https://api.whatsapp.com/send?phone=593000000000"), true);
    for (const bad of [
        "http://wa.me/593000000000",
        "https://wa.me/+593000000000",
        "https://wa.me/593000000000?text=hola",
        "https://wa.me/abc",
        "https://wa.me/123",
        "https://wa.me/5930000000000000",
        "https://wa.me.evil.example/593000000000",
        "https://evil.example/wa.me/593000000000",
        "https://api.whatsapp.com/send?phone=593000000000&text=x",
        "https://api.whatsapp.com/send?phone=abc",
        "javascript:alert(1)",
        "wa.me/593000000000",
        "",
        null,
        undefined,
        42,
    ]) {
        assert.equal(domain.isValidWhatsAppUrl(bad), false, `debe rechazar ${String(bad)}`);
    }
});

test("validación: encendida exige mensaje y enlace; el mensaje es texto plano de hasta 300 caracteres", () => {
    const { validateWebsiteWhatsAppInvite: validate } = domain;
    const ok = validate(invite());
    assert.equal(ok.ok, true);
    assert.deepEqual(ok.value, invite());
    // Se recortan los espacios.
    assert.deepEqual(validate(invite({ message: "  Hola  ", whatsappUrl: ` ${URL_OK} ` })).value, invite({ message: "Hola" }));
    // Apagada puede ir vacía; lo que venga escrito también se valida.
    assert.equal(validate({ enabled: false }).ok, true);
    assert.equal(validate({ enabled: false, message: "", whatsappUrl: "" }).ok, true);
    assert.equal(validate(invite({ enabled: false, whatsappUrl: "https://evil.example" })).ok, false);
    // Encendida sin mensaje o sin enlace.
    assert.equal(validate(invite({ message: "   " })).ok, false);
    assert.equal(validate(invite({ whatsappUrl: "" })).ok, false);
    // Enlace inválido.
    const badUrl = validate(invite({ whatsappUrl: "https://example.com/x" }));
    assert.equal(badUrl.ok, false);
    assert.match(badUrl.error, /WhatsApp/);
    // Largo: 300 pasa, 301 no.
    assert.equal(validate(invite({ message: "a".repeat(300) })).ok, true);
    assert.equal(validate(invite({ message: "a".repeat(301) })).ok, false);
    assert.equal(domain.WEBSITE_INVITE_MESSAGE_MAX_LENGTH, 300);
    // Nunca HTML ni caracteres de control.
    assert.equal(validate(invite({ message: "<b>Hola</b>" })).ok, false);
    assert.equal(validate(invite({ message: "Hola <script>" })).ok, false);
    assert.equal(validate(invite({ message: "Hola\u0000" })).ok, false);
    assert.equal(validate(invite({ message: "Línea 1\nLínea 2" })).ok, true, "el salto de línea es válido");
    // Tipos raros.
    assert.equal(validate({ enabled: "si", message: "x", whatsappUrl: URL_OK }).ok, false);
    assert.equal(validate({ enabled: true, message: 5, whatsappUrl: URL_OK }).ok, false);
    assert.equal(validate({ enabled: true, message: "x", whatsappUrl: { href: URL_OK } }).ok, false);
    assert.equal(validate({}).ok, false, "enabled es obligatorio");
});

test("el texto que recibe el visitante: el mensaje y, en otra línea, el enlace", () => {
    const { buildWebsiteInviteMessage: build } = domain;
    assert.equal(build(invite()), `Escríbenos por WhatsApp:\n${URL_OK}`);
    assert.equal(build(invite({ message: "  Hola  " })), `Hola\n${URL_OK}`);
    assert.equal(build(invite({ enabled: false })), null, "apagada no manda nada");
    assert.equal(build(invite({ message: "" })), null, "nunca un enlace sin mensaje");
    assert.equal(build(invite({ whatsappUrl: "" })), null, "nunca un mensaje sin enlace");
    assert.equal(build(invite({ whatsappUrl: "https://evil.example/x" })), null, "nunca un enlace que no es de WhatsApp");
    assert.equal(build(null), null);
    assert.equal(build(undefined), null);
    assert.ok(domain.DEFAULT_WEBSITE_INVITE_MESSAGE.length <= domain.WEBSITE_INVITE_MESSAGE_MAX_LENGTH);
    assert.equal(domain.validateWebsiteWhatsAppInvite({ enabled: true, message: domain.DEFAULT_WEBSITE_INVITE_MESSAGE, whatsappUrl: URL_OK }).ok, true);
});

test("sin fila o con datos raros la invitación está apagada y vacía", () => {
    const { resolveWebsiteWhatsAppInvite: resolve, EMPTY_WEBSITE_WHATSAPP_INVITE: empty } = domain;
    assert.deepEqual(resolve(null), empty);
    assert.deepEqual(resolve({}), empty);
    assert.deepEqual(resolve({ website_whatsapp_invite_enabled: "true", website_whatsapp_invite_message: 3 }), empty);
    assert.deepEqual(
        resolve({ website_whatsapp_invite_enabled: true, website_whatsapp_invite_message: "Hola", website_whatsapp_invite_url: URL_OK }),
        { enabled: true, message: "Hola", whatsappUrl: URL_OK },
    );
});

test("el dominio y su copia de las funciones son el mismo texto", async () => {
    const [web, deno] = await Promise.all([
        read("src/domain/channels/websiteWhatsAppInvite.ts"),
        read("supabase/functions/_shared/website-whatsapp-invite.ts"),
    ]);
    const body = (source) => source.replace(/\r\n/g, "\n").split("\n").filter((line) => !line.includes("Copia exacta de")).join("\n");
    assert.equal(body(deno), body(web));
});

// --- El envío -----------------------------------------------------------------------------------------------

const access = { baseUrl: "https://chatwoot.example/", accountId: 5, apiToken: "token-de-prueba" };

/** Un cliente de Supabase falso: `rpc` reserva una sola vez por conversación, como la llave única de la tabla. */
const fakeSupabase = ({ rpcError = null } = {}) => {
    const claimed = new Set();
    const calls = { rpc: [], updates: [] };
    return {
        calls,
        rpc: async (fn, args) => {
            calls.rpc.push({ fn, args });
            if (rpcError) return { data: null, error: { message: rpcError } };
            if (claimed.has(args.p_conversation_id)) return { data: null, error: null };
            claimed.add(args.p_conversation_id);
            return { data: `claim-${args.p_conversation_id}`, error: null };
        },
        from: (table) => ({
            update: (values) => ({ eq: async (column, value) => { calls.updates.push({ table, values, column, value }); return { error: null }; } }),
        }),
    };
};

const withFetch = async (handler, run) => {
    const original = globalThis.fetch;
    const requests = [];
    globalThis.fetch = async (url, init) => {
        requests.push({ url: String(url), init });
        return handler(url, init);
    };
    const originalError = console.error;
    console.error = () => {};
    try { return await run(requests); } finally { globalThis.fetch = original; console.error = originalError; }
};

const send = (supabase, overrides = {}) => bot.sendWebsiteWhatsAppInvite(supabase, {
    organizationId: "org-1",
    chatwootAccountId: 5,
    conversationId: 99,
    inboxId: 7,
    messageId: 1000,
    invite: invite(),
    access,
    ...overrides,
});

test("manda el mensaje con el enlace UNA sola vez por conversación", async () => {
    const supabase = fakeSupabase();
    await withFetch(async () => ({ ok: true, status: 200 }), async (requests) => {
        assert.equal(await send(supabase), "sent");
        assert.equal(await send(supabase, { messageId: 1001 }), "skipped", "el segundo mensaje no vuelve a invitar");
        assert.equal(await send(supabase, { messageId: 1002 }), "skipped");
        assert.equal(requests.length, 1, "una sola llamada a Chatwoot");
        assert.equal(requests[0].url, "https://chatwoot.example/api/v1/accounts/5/conversations/99/messages");
        const payload = JSON.parse(requests[0].init.body);
        assert.equal(payload.content, `Escríbenos por WhatsApp:\n${URL_OK}`);
        assert.equal(payload.message_type, "outgoing");
        assert.equal(payload.private, false);
        assert.equal(requests[0].init.headers.api_access_token, "token-de-prueba");
    });
    assert.deepEqual(supabase.calls.rpc[0], {
        fn: "claim_website_whatsapp_invite",
        args: { p_organization_id: "org-1", p_chatwoot_account_id: 5, p_conversation_id: 99, p_inbox_id: 7, p_message_id: 1000 },
    });
    assert.equal(supabase.calls.updates[0].table, "website_whatsapp_invites");
    assert.equal(supabase.calls.updates[0].values.status, "sent");
    // Otra conversación sí recibe la suya.
    await withFetch(async () => ({ ok: true, status: 200 }), async (requests) => {
        assert.equal(await send(supabase, { conversationId: 100 }), "sent");
        assert.equal(requests.length, 1);
    });
});

test("no manda nada si la invitación está apagada, incompleta o falta el acceso a Chatwoot", async () => {
    for (const overrides of [
        { invite: invite({ enabled: false }) },
        { invite: invite({ message: "" }) },
        { invite: invite({ whatsappUrl: "https://evil.example/x" }) },
        { invite: null },
        { access: null },
        { conversationId: null },
    ]) {
        const supabase = fakeSupabase();
        await withFetch(async () => ({ ok: true, status: 200 }), async (requests) => {
            assert.equal(await send(supabase, overrides), "skipped");
            assert.equal(requests.length, 0);
        });
        assert.equal(supabase.calls.rpc.length, 0, "ni siquiera reserva");
    }
});

test("nunca lanza: un fallo de Chatwoot o de la reserva no rompe el webhook", async () => {
    const failingChatwoot = fakeSupabase();
    await withFetch(async () => ({ ok: false, status: 500 }), async () => {
        assert.equal(await send(failingChatwoot), "failed");
    });
    assert.equal(failingChatwoot.calls.updates[0].values.status, "failed");
    assert.equal(failingChatwoot.calls.updates[0].values.detail, "HTTP 500");

    const networkDown = fakeSupabase();
    await withFetch(async () => { throw new Error("red caída"); }, async () => {
        assert.equal(await send(networkDown), "failed");
    });
    assert.equal(networkDown.calls.updates[0].values.status, "failed");

    const claimBroken = fakeSupabase({ rpcError: "boom" });
    await withFetch(async () => ({ ok: true, status: 200 }), async (requests) => {
        assert.equal(await send(claimBroken), "failed");
        assert.equal(requests.length, 0, "sin reserva no se envía");
    });
});

test("el evento de un chat de sitio web se reconoce; sin dato de canal se acepta", () => {
    assert.equal(bot.isWebWidgetEvent({ conversation: { channel: "Channel::WebWidget" } }), true);
    assert.equal(bot.isWebWidgetEvent({ conversation: { channel: "web_widget" } }), true);
    assert.equal(bot.isWebWidgetEvent({ conversation: {} }), true);
    assert.equal(bot.isWebWidgetEvent({}), true);
    assert.equal(bot.isWebWidgetEvent({ conversation: { channel: "Channel::Whatsapp" } }), false);
    assert.equal(bot.isWebWidgetEvent({ conversation: { channel: "Channel::Telegram" } }), false);
});

test("leer la invitación: sin fila o con error queda apagada; la lista trae la de cada canal", async () => {
    const reader = (result) => ({
        from: () => {
            const chain = {
                select: () => chain,
                eq: () => chain,
                maybeSingle: async () => result,
                then: (resolve) => resolve(result),
            };
            return chain;
        },
    });
    const row = { chatwoot_inbox_id: 7, website_whatsapp_invite_enabled: true, website_whatsapp_invite_message: "Hola", website_whatsapp_invite_url: URL_OK };
    assert.deepEqual(await bot.loadWebsiteWhatsAppInvite(reader({ data: row, error: null }), "org-1", 5, 7), invite({ message: "Hola" }));
    assert.deepEqual(await bot.loadWebsiteWhatsAppInvite(reader({ data: null, error: null }), "org-1", 5, 7), domain.EMPTY_WEBSITE_WHATSAPP_INVITE);
    assert.equal(await bot.loadWebsiteWhatsAppInvite(reader({ data: null, error: null }), "org-1", 5, null), null);
    const originalError = console.error;
    console.error = () => {};
    try {
        assert.equal(await bot.loadWebsiteWhatsAppInvite(reader({ data: null, error: { message: "x" } }), "org-1", 5, 7), null, "ante un error no se manda");
    } finally { console.error = originalError; }
    const byInbox = await bot.loadWebsiteWhatsAppInvitesByInbox(reader({ data: [row], error: null }), "org-1", 5);
    assert.deepEqual(byInbox.get(7), invite({ message: "Hola" }));
});

// --- El cableado --------------------------------------------------------------------------------------------

test("el webhook la manda antes de encolar el mensaje al asistente, y no con el asistente apagado ni con «agente»", async () => {
    const webhook = await read("supabase/functions/chatwoot-label-webhook/index.ts");
    const gate = webhook.indexOf("!channelBotOff && !contactHasHumanAgent(body) && isWebWidgetEvent(body)");
    assert.ok(gate > 0, "la invitación solo sale con el asistente encendido, sin agente y en el chat del sitio web");
    assert.match(webhook.slice(gate, gate + 900), /loadWebsiteWhatsAppInvite\(supabase, organizationId, chatwootAccountId, incomingInboxId\)/);
    assert.match(webhook.slice(gate, gate + 1800), /sendWebsiteWhatsAppInvite\(supabase,/);
    const enqueue = webhook.indexOf('if (!channelBotOff && (deliveryMapping as { bot_delivery_mode?: string } | null)?.bot_delivery_mode === "durable")');
    assert.ok(enqueue > gate, "la invitación sale antes de la respuesta del asistente");
});

test("la acción de guardar: administrador, validada por el dominio, solo en el canal Sitio web y auditada", async () => {
    const api = await read("supabase/functions/organization-integrations-api/index.ts");
    const start = api.indexOf('if (action === "set_website_whatsapp_invite")');
    assert.ok(start > 0);
    const branch = api.slice(start, api.indexOf("\n        // Facebook, Instagram, TikTok y WhatsApp Embedded Signup", start + 10));
    assert.match(branch, /auditedAction\(orgActionAuditCtx\(\)/);
    assert.match(branch, /requireOrgAdmin\(profile\)/);
    assert.match(branch, /validateWebsiteWhatsAppInvite\(/);
    assert.match(branch, /resolveChannelSlug\(target\.channelType\) !== "web_widget"/);
    assert.match(branch, /website_whatsapp_invite_enabled/);
    assert.doesNotMatch(branch, /\bbot_enabled\b/, "guardar la invitación no toca el interruptor del asistente");
    // La lista la devuelve solo para el canal Sitio web.
    assert.match(api, /websiteWhatsAppInvite: slug === "web_widget"/);
    assert.match(api, /loadWebsiteWhatsAppInvitesByInbox\(supabase, profile\.organizationId, access\.accountId\)/);

    const [webLabels, denoLabels] = await Promise.all([
        read("src/domain/audit/organizationActionLabels.ts"),
        read("supabase/functions/_shared/organization-action-labels.ts"),
    ]);
    assert.match(webLabels, /set_website_whatsapp_invite:/);
    assert.match(denoLabels, /set_website_whatsapp_invite:/);
});

test("la migración: nada cambia al aplicarla, una sola invitación por conversación y la tabla cerrada al navegador", async () => {
    const sql = await read("supabase/migrations/20261215140000_website_whatsapp_invite.sql");
    assert.match(sql, /website_whatsapp_invite_enabled boolean not null default false/);
    assert.match(sql, /website_whatsapp_invite_message text/);
    assert.match(sql, /website_whatsapp_invite_url text/);
    assert.match(sql, /char_length\(website_whatsapp_invite_message\) <= 300/);
    assert.match(sql, /wa\\\.me\/\[0-9\]\{7,15\}/);
    assert.match(sql, /api\\\.whatsapp\\\.com\/send\\\?phone=\[0-9\]\{7,15\}/);
    assert.match(sql, /create table if not exists public\.website_whatsapp_invites/);
    assert.match(sql, /unique \(organization_id, chatwoot_conversation_id\)/);
    assert.match(sql, /alter table public\.website_whatsapp_invites enable row level security/);
    assert.match(sql, /revoke all on table public\.website_whatsapp_invites from anon, authenticated/);
    assert.doesNotMatch(sql, /grant [^;]* on (table )?public\.website_whatsapp_invites/i);
    assert.match(sql, /grant execute on function public\.claim_website_whatsapp_invite[^;]* to service_role/);
    assert.match(sql, /revoke all on function public\.claim_website_whatsapp_invite[^;]* from public, anon, authenticated/);
    // El primer mensaje: una conversación con mensajes entrantes anteriores no se invita.
    assert.match(sql, /m\.message_direction = 'incoming'/);
    assert.match(sql, /'skipped'/);
    // Nunca se purga por antigüedad: borrarla reinvitaría conversaciones viejas.
    assert.doesNotMatch(sql, /delete from public\.website_whatsapp_invites/i);
    const retention = await read("docs/operacion/RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md");
    assert.match(retention, /website_whatsapp_invites/);
});

test("la pantalla: bloque «Invitar a WhatsApp» en el canal Sitio web, con vista previa y validación", async () => {
    const [card, block, client] = await Promise.all([
        read("src/features/integrations/ui/ChannelCard.tsx"),
        read("src/features/integrations/ui/WebsiteWhatsAppInviteBlock.tsx"),
        read("src/infrastructure/supabase/OrganizationIntegrationsClient.ts"),
    ]);
    assert.match(card, /entry\.slug === "web_widget" && \([\s\S]{0,80}<WebsiteWhatsAppInviteBlock channel=\{channel\}/);
    assert.match(block, /Invitar a WhatsApp/);
    assert.match(block, /<Switch/);
    assert.match(block, /<Textarea/);
    assert.match(block, /WhatsAppChatPreview/);
    assert.match(block, /validateWebsiteWhatsAppInvite\(/);
    assert.match(block, /buildWebsiteInviteMessage\(/);
    assert.match(block, /setWebsiteWhatsAppInvite\(channel\.id/);
    assert.match(block, /<Info /, "icono de información");
    assert.doesNotMatch(block, /dangerouslySetInnerHTML/, "el mensaje se pinta como texto, nunca como HTML");
    assert.doesNotMatch(block, /\b(el|del|al|un) bot\b/i, "la pantalla dice asistente, nunca bot");
    assert.match(client, /action: "set_website_whatsapp_invite"/);
    assert.match(client, /websiteWhatsAppInvite: channel\.websiteWhatsAppInvite \?\? null/);
});

// --- La migración, ejecutada de verdad -----------------------------------------------------------------------

test("PGlite: la reserva invita una sola vez, descarta las conversaciones que ya tenían mensajes y valida el enlace", async () => {
    const { PGlite } = await import("@electric-sql/pglite");
    const db = new PGlite();
    await db.exec(`
        create role anon; create role authenticated; create role service_role;
        create schema auth; create schema cw;
        create function auth.role() returns text language sql as $$ select null::text $$;
        create table public.organizations (id uuid primary key default gen_random_uuid());
        create table public.organization_channel_bot_settings (
            organization_id uuid not null references public.organizations(id),
            chatwoot_account_id bigint not null,
            chatwoot_inbox_id bigint not null,
            bot_enabled boolean not null default true,
            primary key (organization_id, chatwoot_account_id, chatwoot_inbox_id)
        );
        create table cw.messages_v2 (
            organization_id uuid not null,
            chatwoot_conversation_id bigint not null,
            chatwoot_message_id bigint not null,
            message_direction text not null default 'unknown',
            is_private boolean not null default false
        );
    `);
    await db.exec(await read("supabase/migrations/20261215140000_website_whatsapp_invite.sql"));
    // Aplicarla dos veces no rompe nada (reproducible).
    await db.exec(await read("supabase/migrations/20261215140000_website_whatsapp_invite.sql"));

    const { rows: [{ id: org }] } = await db.query("insert into public.organizations default values returning id");
    const claim = async (conversation, message) => (await db.query(
        "select public.claim_website_whatsapp_invite($1::uuid, 5, $2::bigint, 7, $3::bigint) as id", [org, conversation, message],
    )).rows[0].id;

    // Conversación nueva: la primera entrega reserva, las siguientes no.
    assert.ok(await claim(100, 1000), "el primer mensaje reserva la invitación");
    assert.equal(await claim(100, 1000), null, "un reintento de Chatwoot no la repite");
    assert.equal(await claim(100, 1001), null, "el segundo mensaje tampoco");

    // Conversación que ya tenía un mensaje entrante del visitante: no se invita, y queda registrada como descartada.
    await db.query("insert into cw.messages_v2 (organization_id, chatwoot_conversation_id, chatwoot_message_id, message_direction) values ($1, 200, 2000, 'incoming')", [org]);
    assert.equal(await claim(200, 2001), null, "ya existía: no se invita");
    assert.equal(await claim(200, 2002), null);
    const skipped = await db.query("select status from public.website_whatsapp_invites where chatwoot_conversation_id = 200");
    assert.deepEqual(skipped.rows, [{ status: "skipped" }], "una sola fila descartada");

    // El mensaje que llega ES el que ya estaba guardado: sí es el primero.
    await db.query("insert into cw.messages_v2 (organization_id, chatwoot_conversation_id, chatwoot_message_id, message_direction) values ($1, 300, 3000, 'incoming')", [org]);
    assert.ok(await claim(300, 3000), "su propio mensaje ya sincronizado no cuenta como anterior");
    // Un mensaje saliente o privado anterior tampoco cuenta.
    await db.query("insert into cw.messages_v2 (organization_id, chatwoot_conversation_id, chatwoot_message_id, message_direction) values ($1, 400, 4000, 'outgoing')", [org]);
    await db.query("insert into cw.messages_v2 (organization_id, chatwoot_conversation_id, chatwoot_message_id, message_direction, is_private) values ($1, 400, 4001, 'incoming', true)", [org]);
    assert.ok(await claim(400, 4002));

    const statuses = await db.query("select status, count(*)::int as n from public.website_whatsapp_invites group by status order by status");
    assert.deepEqual(statuses.rows, [{ status: "claimed", n: 3 }, { status: "skipped", n: 1 }]);

    // Las columnas: solo wa.me / api.whatsapp.com y mensajes de hasta 300 caracteres.
    const save = (url, message) => db.query(
        `insert into public.organization_channel_bot_settings (organization_id, chatwoot_account_id, chatwoot_inbox_id, website_whatsapp_invite_enabled, website_whatsapp_invite_url, website_whatsapp_invite_message)
         values ($1, 5, 7, true, $2, $3) on conflict (organization_id, chatwoot_account_id, chatwoot_inbox_id) do update
         set website_whatsapp_invite_url = excluded.website_whatsapp_invite_url, website_whatsapp_invite_message = excluded.website_whatsapp_invite_message`,
        [org, url, message],
    );
    await save("https://wa.me/593000000000", "Hola");
    await save("https://api.whatsapp.com/send?phone=593000000000", "Hola");
    await save(null, null);
    await assert.rejects(save("https://evil.example/wa.me/593000000000", "Hola"), /channel_bot_settings_invite_url_shape/);
    await assert.rejects(save("https://wa.me/593000000000?text=x", "Hola"), /channel_bot_settings_invite_url_shape/);
    await assert.rejects(save("https://wa.me/593000000000", "a".repeat(301)), /channel_bot_settings_invite_message_length/);
    await save("https://wa.me/593000000000", "a".repeat(300));

    // Un canal sin tocar sigue con la invitación apagada.
    const { rows } = await db.query("select website_whatsapp_invite_enabled from public.organization_channel_bot_settings");
    assert.equal(rows.length, 1);
    await db.query("insert into public.organization_channel_bot_settings (organization_id, chatwoot_account_id, chatwoot_inbox_id) values ($1, 5, 8)", [org]);
    const untouched = await db.query("select website_whatsapp_invite_enabled from public.organization_channel_bot_settings where chatwoot_inbox_id = 8");
    assert.equal(untouched.rows[0].website_whatsapp_invite_enabled, false, "ningún canal existente cambia al aplicar la migración");
    await db.close();
});
