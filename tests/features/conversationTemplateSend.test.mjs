/**
 * «Enviar plantilla» desde la conversación (Fase 9 del plan de bandejas, 2026-12-26).
 *
 * Lo que fija:
 *   · Las reglas puras: variables, el nombre del cliente prellenado, lo que falta, la vista previa, el precio y qué
 *     decirle a quien envía (una solicitud repetida solo se reintenta si la anterior no salió).
 *   · El envío del servidor (`campaigns-api/conversation-template.ts`), con una base y un Graph simulados: solo
 *     WhatsApp; un cliente dado de baja, sin WhatsApp Cloud o con datos faltantes no llega a Graph; un rechazo de Meta
 *     libera el destinatario como `failed`; el éxito lo libera como `sent`, deja la nota privada (sin bloquear si
 *     falla) y cuenta como respuesta de una persona solo si no es Simplia; una solicitud repetida no vuelve a Graph.
 *   · La función: roles que pueden escribirle a un cliente (los mismos del panel de atención), el candado de prueba
 *     gratuita intacto y las campañas de origen conversación sin editar, relanzar ni borrar.
 *   · La pantalla: el botón solo con la ventana cerrada, en las tres ventanas de historial, y la ventana
 *     presentacional sin reglas de negocio.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const read = (relative) => readFileSync(new URL(`../../${relative}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const domain = jiti("../../src/domain/campaigns/conversationTemplate.ts");
const server = jiti("../../supabase/functions/campaigns-api/conversation-template.ts");
const { getVisibleTabs } = jiti("../../src/domain/auth/permissions.ts");

let pending = Promise.resolve();
const test = (name, fn) => {
    pending = pending.then(async () => {
        try {
            await fn();
            console.log(`ok - ${name}`);
        } catch (error) {
            console.error(`not ok - ${name}`);
            console.error(error);
            process.exitCode = 1;
        }
    });
};
const code = (text) => text.split("\n").filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join("\n");

// ---------------------------------------------------------------------------------------------------------------
// Reglas puras
// ---------------------------------------------------------------------------------------------------------------

test("variables en orden, sin repetir, del encabezado y del cuerpo", () => {
    assert.deepEqual(domain.templateKeys("Hola {{nombre}}", "{{nombre}}, tu cita es el {{fecha}} a las {{hora}}"), ["nombre", "fecha", "hora"]);
    assert.deepEqual(server.conversationTemplateKeys("Hola {{nombre}}", "{{nombre}}, el {{fecha}}"), ["nombre", "fecha"]);
});

test("el primer nombre del cliente se llena solo; lo demás queda vacío", () => {
    assert.deepEqual(domain.prefillTemplateValues(["nombre", "fecha"], "Ana María Pérez"), { nombre: "Ana", fecha: "" });
    assert.deepEqual(domain.prefillTemplateValues(["Cliente"], ""), { Cliente: "" });
    assert.deepEqual(domain.missingTemplateValues(["nombre", "fecha"], { nombre: "Ana", fecha: "  " }), ["fecha"]);
});

test("la vista previa junta encabezado, cuerpo y pie, y marca lo que falta", () => {
    const preview = domain.renderTemplatePreview(
        { headerText: "Hola {{nombre}}", bodyText: "Tu cita es el {{fecha}}", footerText: "Clínica" },
        { nombre: "Ana" },
    );
    assert.equal(preview, "Hola Ana\n\nTu cita es el [fecha]\n\nClínica");
    assert.equal(server.renderConversationTemplate("", "Hola {{nombre}}", { nombre: "Ana" }), "Hola Ana");
});

test("el precio se muestra con 4 decimales o no se muestra", () => {
    assert.match(domain.formatTemplatePrice(0.025), /^US\$ 0[,.]0250 aprox\.$/);
    assert.equal(domain.formatTemplatePrice(null), null);
});

test("una solicitud repetida solo se reintenta si la anterior no salió", () => {
    assert.equal(domain.describeTemplateSendOutcome({ duplicate: false, previousStatus: null, costUsd: 0.025 }).tone, "success");
    assert.match(domain.describeTemplateSendOutcome({ duplicate: false, previousStatus: null, costUsd: 0.025 }).text, /Costo de Meta/);
    assert.deepEqual(domain.describeTemplateSendOutcome({ duplicate: true, previousStatus: "failed", costUsd: null }), { kind: "retry" });
    assert.match(domain.describeTemplateSendOutcome({ duplicate: true, previousStatus: "claimed", costUsd: null }).text, /se está enviando/);
    assert.match(domain.describeTemplateSendOutcome({ duplicate: true, previousStatus: "sent", costUsd: null }).text, /ya se había enviado/);
});

test("el número sale en E.164", () => {
    assert.equal(server.conversationPhoneE164("593991234567"), "+593991234567");
    assert.equal(server.conversationPhoneE164("+593 99 123 4567"), "+593991234567");
    assert.equal(server.conversationPhoneE164(""), null);
});

// ---------------------------------------------------------------------------------------------------------------
// El envío del servidor, con una base y un Graph simulados
// ---------------------------------------------------------------------------------------------------------------

globalThis.Deno ??= { env: { get: () => undefined } };
const ORG = "aaaaaaaa-0000-4000-8000-000000000001";
const USER = "bbbbbbbb-0000-4000-8000-000000000001";
const REQUEST = "eeeeeeee-0000-4000-8000-000000000001";
const TEMPLATE = {
    id: "dddddddd-0000-4000-8000-000000000001", name: "retomar_contacto", language: "es", status: "APPROVED",
    header_text: "", body_text: "Hola {{nombre}}, ¿seguimos con tu cotización?",
};

const fakeDb = (overrides = {}) => {
    const state = {
        tables: {
            "cw.conversations_current_v2": [{ chatwoot_contact_id: 77, channel_type: "Channel::Whatsapp", nombre_completo: "Ana Pérez", celular: null }],
            "cw.contacts_current_v2": [{ phone_number: "+593991234567", name: "Ana" }],
            whatsapp_templates: [TEMPLATE],
            campaign_suppressions: [],
            organization_whatsapp_cloud_accounts: [{ phone_number_id: "PNID", waba_id: "WABA", status: "connected" }],
            organization_chatwoot_accounts: [{ chatwoot_account_id: 145, chatwoot_base_url: "https://chat.example.test" }],
            campaign_recipients: [{ cost_usd: 0.025, cost_category: "marketing", cost_country_code: "EC" }],
            ...overrides.tables,
        },
        rpcs: [],
        inserts: [],
        start: overrides.start ?? { duplicate: false, campaignId: "camp-1", recipientId: "rec-1" },
    };
    const builder = (table) => {
        const rows = () => state.tables[table] ?? [];
        const chain = {
            select: () => chain, eq: () => chain, is: () => chain, order: () => chain, limit: () => chain,
            maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
            insert: async (row) => { state.inserts.push({ table, row }); return { error: null }; },
            then: (resolve) => resolve({ data: rows(), error: null }),
        };
        return chain;
    };
    const db = {
        from: (table) => builder(table),
        schema: (schema) => ({ from: (table) => builder(`${schema}.${table}`) }),
        rpc: async (name, args) => {
            state.rpcs.push({ name, args });
            if (name === "get_organization_secret") return { data: "token-falso", error: null };
            if (name === "start_conversation_template_send") return { data: state.start, error: null };
            if (name === "campaign_cost_category") return { data: "marketing", error: null };
            if (name === "whatsapp_message_price") return { data: [{ country_code: "EC", price_usd: 0.025 }], error: null };
            return { data: null, error: null };
        },
    };
    return { db, state };
};

const withFetch = async (handler, fn) => {
    const calls = [];
    const original = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
        calls.push({ url: String(url), init });
        return handler(String(url), init);
    };
    try {
        return await fn(calls);
    } finally {
        globalThis.fetch = original;
    }
};
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const graphOk = (url) => (url.includes("graph.facebook.com") ? json(200, { messages: [{ id: "wamid.1" }] }) : json(200, { id: 1 }));
const send = (db, { creditReply = true, body = {} } = {}) => server.sendConversationTemplate(db, {
    organizationId: ORG, userId: USER, creditReply,
    body: { conversationId: 115, templateId: TEMPLATE.id, values: { nombre: "Ana" }, requestId: REQUEST, ...body },
});
const releases = (state) => state.rpcs.filter((call) => call.name === "release_campaign_recipient").map((call) => call.args.p_status);

test("éxito: Graph, libera como sent, nota privada y cuenta como respuesta de una persona", async () => {
    const { db, state } = fakeDb();
    await withFetch(graphOk, async (calls) => {
        const result = await send(db);
        assert.equal(result.duplicate, false);
        assert.equal(result.costUsd, 0.025);
        assert.equal(result.renderedText, "Hola Ana, ¿seguimos con tu cotización?");
        assert.deepEqual(releases(state), ["sent"]);
        const graph = calls.find((call) => call.url.includes("graph.facebook.com"));
        assert.ok(graph, "no llamó a Graph");
        assert.equal(JSON.parse(graph.init.body).to, "593991234567");
        const note = calls.find((call) => call.url.includes("/conversations/115/messages"));
        assert.ok(note, "no dejó la nota privada");
        assert.equal(JSON.parse(note.init.body).private, true);
        assert.deepEqual(state.inserts.map((insert) => insert.table), ["lead_human_replies"]);
        assert.equal(state.inserts[0].row.conversation_id, "115");
    });
});

test("Simplia en view-as no cuenta como respuesta del asesor", async () => {
    const { db, state } = fakeDb();
    await withFetch(graphOk, async () => {
        await send(db, { creditReply: false });
        assert.deepEqual(state.inserts, []);
    });
});

test("si la nota privada falla, el envío igual termina bien", async () => {
    const { db, state } = fakeDb();
    const handler = (url) => (url.includes("graph.facebook.com") ? json(200, { messages: [{ id: "wamid.1" }] }) : json(500, {}));
    const originalWarn = console.warn;
    console.warn = () => {};
    try {
        await withFetch(handler, async () => {
            const result = await send(db);
            assert.equal(result.duplicate, false);
            assert.deepEqual(releases(state), ["sent"]);
        });
    } finally {
        console.warn = originalWarn;
    }
});

test("un rechazo de Meta libera el destinatario como failed y devuelve el error", async () => {
    const { db, state } = fakeDb();
    const handler = (url) => (url.includes("graph.facebook.com")
        ? json(400, { error: { code: 132000, message: "Number of parameters does not match" } })
        : json(200, {}));
    await withFetch(handler, async (calls) => {
        await assert.rejects(send(db));
        assert.deepEqual(releases(state), ["failed"]);
        assert.equal(calls.filter((call) => call.url.includes("/messages") && !call.url.includes("graph")).length, 0, "dejó nota de un envío que no salió");
        assert.deepEqual(state.inserts, []);
    });
});

test("una solicitud repetida no vuelve a Graph y dice cómo quedó la anterior", async () => {
    const { db, state } = fakeDb({ start: { duplicate: true, previousStatus: "sent" } });
    await withFetch(graphOk, async (calls) => {
        assert.deepEqual(await send(db), { duplicate: true, previousStatus: "sent" });
        assert.equal(calls.length, 0);
        assert.deepEqual(releases(state), []);
    });
});

const rejectsBeforeStart = async (overrides, body, status) => {
    const { db, state } = fakeDb(overrides);
    await withFetch(graphOk, async (calls) => {
        await assert.rejects(send(db, { body }), (error) => error.status === status);
        assert.equal(calls.length, 0, "llegó a Graph");
        assert.ok(!state.rpcs.some((call) => call.name === "start_conversation_template_send"), "creó la campaña");
    });
};

test("solo WhatsApp", () => rejectsBeforeStart(
    { tables: { "cw.conversations_current_v2": [{ chatwoot_contact_id: 77, channel_type: "Channel::Telegram" }] } }, {}, 409));
test("un cliente dado de baja no recibe la plantilla", () => rejectsBeforeStart(
    { tables: { campaign_suppressions: [{ id: 1 }] } }, {}, 409));
test("sin WhatsApp Cloud conectado no se envía", () => rejectsBeforeStart(
    { tables: { organization_whatsapp_cloud_accounts: [] } }, {}, 409));
test("falta una variable", () => rejectsBeforeStart({}, { values: {} }, 400));
test("una plantilla no aprobada", () => rejectsBeforeStart(
    { tables: { whatsapp_templates: [{ ...TEMPLATE, status: "PENDING" }] } }, {}, 409));
test("sin solicitud válida", () => rejectsBeforeStart({}, { requestId: "x" }, 400));

// ---------------------------------------------------------------------------------------------------------------
// La función y la pantalla
// ---------------------------------------------------------------------------------------------------------------

test("pueden enviar los mismos roles que responden desde el panel de atención", () => {
    const panelRoles = ["company_owner", "company_admin", "project_admin", "marketing", "operator", "viewer"]
        .filter((role) => getVisibleTabs(role).some((tab) => tab === "chats" || tab === "scoring" || tab === "followup"));
    assert.deepEqual([...server.CONVERSATION_TEMPLATE_ROLES].sort(), panelRoles.sort());
    assert.ok(!server.CONVERSATION_TEMPLATE_ROLES.has("viewer"));
});

test("campaigns-api: rol propio, candado de prueba intacto, Simplia no cuenta como respuesta", () => {
    const index = code(read("supabase/functions/campaigns-api/index.ts"));
    assert.match(index, /CONVERSATION_ACTIONS\.has\(action\)[\s\S]{0,200}CONVERSATION_TEMPLATE_ROLES/);
    assert.match(index, /creditReply: !profile\.isPlatformAdmin/);
    // En prueba gratuita solo se lee el cupo: listar y enviar plantillas quedan bloqueados (403).
    assert.match(index, /const TRIAL_ALLOWED_ACTIONS = new Set\(\["get_limits"\]\);/);
    assert.match(index, /!TRIAL_ALLOWED_ACTIONS\.has\(action\) && !profile\.isPlatformAdmin && await isTrialOrganization/);
    assert.equal((index.match(/assertCampaignOriginEditable\(campaign\)/g) ?? []).length, 2);
});

test("el composer ofrece la plantilla solo con la ventana cerrada, en las tres ventanas de historial", () => {
    const composer = read("src/shared/ui/conversation/ConversationComposer.tsx");
    const closed = composer.slice(composer.indexOf('state.reason === "window_closed" ? ('), composer.indexOf(") : (", composer.indexOf('state.reason === "window_closed" ? (')));
    assert.match(closed, /onOpenTemplateSend &&/);
    assert.match(closed, /Enviar plantilla/);
    for (const host of [
        "src/features/conversations/components/ConversationsLayer.tsx",
        "src/features/followup/components/LeadMessageHistoryDialog.tsx",
        "src/features/scoring/components/ScoringHistoryDialog.tsx",
    ]) {
        const source = read(host);
        assert.match(source, /onOpenTemplateSend=\{templateSend\.openDialog\}/, host);
        assert.match(source, /<SendTemplateDialog \{\.\.\.templateSend\.dialogProps\} \/>/, host);
    }
});

test("la ventana es presentacional y Campañas no deja editar un envío desde la conversación", () => {
    const dialog = read("src/shared/ui/conversation/SendTemplateDialog.tsx");
    assert.doesNotMatch(dialog, /@\/domain|@\/features|@\/infrastructure|supabase/);
    const board = read("src/features/campaigns/ui/CampaignBoard.tsx");
    assert.match(board, /!fromConversation && canApplyCampaignAction/);
    assert.match(board, /Desde una conversación/);
});

await pending;
