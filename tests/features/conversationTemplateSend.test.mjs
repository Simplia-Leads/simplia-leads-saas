/**
 * «Enviar plantilla» desde la conversación (Fase 9 del plan de bandejas, 2026-12-26).
 *
 * Lo que fija:
 *   · Las reglas puras: variables, el nombre del cliente prellenado, lo que falta, la vista previa, el precio y qué
 *     decirle a quien envía (una solicitud repetida solo se reintenta si la anterior no salió).
 *   · El envío del servidor (`campaigns-api/conversation-template.ts`), con una base y un Graph simulados: solo
 *     WhatsApp; un cliente dado de baja, sin WhatsApp Cloud o con datos faltantes no llega a Graph; un rechazo de Meta
 *     (4xx) queda `failed` con `template_not_sent`, y un tiempo agotado, una red caída o un 5xx quedan `failed` con
 *     `template_delivery_unknown`, porque pudo haber llegado (revisión de Codex, PR #153); el éxito lo libera como
 *     `sent`, deja la nota privada (sin bloquear si falla) y cuenta como respuesta de una persona solo si no es
 *     Simplia; una solicitud repetida no vuelve a Graph.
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

test("una solicitud repetida nunca reenvía: dice cómo quedó la anterior", () => {
    const sent = domain.describeTemplateSendOutcome({ duplicate: false, previousStatus: null, costUsd: 0.025 });
    assert.equal(sent.tone, "success");
    assert.equal(sent.close, true);
    assert.match(sent.text, /Costo de Meta/);
    assert.match(domain.describeTemplateSendOutcome({ duplicate: true, previousStatus: "claimed", costUsd: null }).text, /se está enviando/);
    assert.match(domain.describeTemplateSendOutcome({ duplicate: true, previousStatus: "sent", costUsd: null }).text, /ya se había enviado/);
    // Falló sin confirmar: la ventana queda abierta para que revise, sin otro envío.
    const unknown = domain.describeTemplateSendOutcome({ duplicate: true, previousStatus: "failed", costUsd: null });
    assert.equal(unknown.close, false);
    assert.match(unknown.text, /Revisa la conversación/);
    assert.ok(!("kind" in unknown));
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

const quietly = async (fn) => {
    const original = console.error;
    console.error = () => {};
    try {
        return await fn();
    } finally {
        console.error = original;
    }
};
const releaseErrors = (state) => state.rpcs.filter((call) => call.name === "release_campaign_recipient").map((call) => call.args.p_error ?? "");

test("un rechazo de Meta (4xx) queda failed con template_not_sent: se puede reintentar", () => quietly(async () => {
    const { db, state } = fakeDb();
    const handler = (url) => (url.includes("graph.facebook.com")
        ? json(400, { error: { code: 132000, message: "Number of parameters does not match" } })
        : json(200, {}));
    await withFetch(handler, async (calls) => {
        await assert.rejects(send(db), (error) => error.status === 502 && error.code === "template_not_sent");
        assert.deepEqual(releases(state), ["failed"]);
        assert.equal(calls.filter((call) => call.url.includes("/messages") && !call.url.includes("graph")).length, 0, "dejó nota de un envío que no salió");
        assert.deepEqual(state.inserts, []);
    });
}));

const unknownDelivery = (label, handler) => test(`${label}: entrega sin confirmar, nunca template_not_sent`, () => quietly(async () => {
    const { db, state } = fakeDb();
    await withFetch(handler, async (calls) => {
        await assert.rejects(send(db), (error) => error.status === 504 && error.code === "template_delivery_unknown");
        assert.deepEqual(releases(state), ["failed"]);
        assert.match(releaseErrors(state)[0], /^Entrega sin confirmar/);
        assert.equal(calls.filter((call) => call.url.includes("/conversations/")).length, 0, "dejó nota de un envío sin confirmar");
        assert.deepEqual(state.inserts, []);
    });
}));
unknownDelivery("Meta no responde (red caída o tiempo agotado)", (url) => {
    if (url.includes("graph.facebook.com")) throw new TypeError("fetch failed");
    return json(200, {});
});
unknownDelivery("Meta responde 5xx", (url) => (url.includes("graph.facebook.com") ? json(503, { error: { message: "Service unavailable" } }) : json(200, {})));

test("solo una respuesta de error de Meta prueba que no salió", () => {
    const { WhatsappCloudError } = jiti("../../supabase/functions/_shared/whatsapp-cloud.ts");
    assert.equal(server.isConfirmedRejection(new WhatsappCloudError(400, { error: { code: 132000 } }, "x")), true);
    assert.equal(server.isConfirmedRejection(new WhatsappCloudError(503, {}, "Meta no respondió a tiempo.")), false);
    assert.equal(server.isConfirmedRejection(new WhatsappCloudError(500, {}, "x")), false);
    assert.equal(server.isConfirmedRejection(new Error("x")), false);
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
    // El panel está en Conversaciones y Seguimiento; Calidad solo muestra el historial (2026-12-29), así que
    // marketing, que solo ve Calidad, no envía.
    const panelRoles = ["company_owner", "company_admin", "project_admin", "marketing", "operator", "viewer"]
        .filter((role) => getVisibleTabs(role).some((tab) => tab === "chats" || tab === "followup"));
    assert.deepEqual([...server.CONVERSATION_TEMPLATE_ROLES].sort(), panelRoles.sort());
    assert.ok(!server.CONVERSATION_TEMPLATE_ROLES.has("viewer"));
    assert.ok(!server.CONVERSATION_TEMPLATE_ROLES.has("marketing"));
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

test("el composer ofrece la plantilla solo con la ventana cerrada, en Conversaciones y Seguimiento, nunca en Calidad", () => {
    const composer = read("src/shared/ui/conversation/ConversationComposer.tsx");
    const closed = composer.slice(composer.indexOf('state.reason === "window_closed" ? ('), composer.indexOf(") : (", composer.indexOf('state.reason === "window_closed" ? (')));
    assert.match(closed, /onOpenTemplateSend &&/);
    assert.match(closed, /Enviar plantilla/);
    for (const host of [
        "src/features/conversations/components/ConversationsLayer.tsx",
        "src/features/followup/components/LeadMessageHistoryDialog.tsx",
    ]) {
        const source = read(host);
        assert.match(source, /onOpenTemplateSend=\{templateSend\.openDialog\}/, host);
        assert.match(source, /<SendTemplateDialog \{\.\.\.templateSend\.dialogProps\} \/>/, host);
    }
    const scoring = read("src/features/scoring/components/ScoringHistoryDialog.tsx");
    assert.doesNotMatch(scoring, /SendTemplateDialog|useConversationTemplateSend|onOpenTemplateSend/);
});

test("la pantalla solo prepara otra solicitud si la plantilla seguro no salió", () => {
    const hook = code(read("src/hooks/useConversationTemplateSend.ts"));
    assert.equal((hook.match(/setRequestId\(newRequestId\(\)\)/g) ?? []).length, 2, "al abrir y tras un rechazo confirmado, nada más");
    assert.match(hook, /sendError instanceof ConversationTemplateSendError && sendError\.notSent\) setRequestId\(newRequestId\(\)\)/);
    const client = read("src/infrastructure/supabase/ConversationTemplateClient.ts");
    assert.match(client, /NOT_SENT_CODES = new Set\(\['template_not_sent'\]\)/);
    assert.doesNotMatch(client, /template_delivery_unknown/);
    const index = code(read("supabase/functions/campaigns-api/index.ts"));
    assert.match(index, /fail\(error\.message, error\.status, error\.code\)/);
});

test("la ventana es presentacional y Campañas no deja editar un envío desde la conversación", () => {
    const dialog = read("src/shared/ui/conversation/SendTemplateDialog.tsx");
    assert.doesNotMatch(dialog, /@\/domain|@\/features|@\/infrastructure|supabase/);
    const board = read("src/features/campaigns/ui/CampaignBoard.tsx");
    assert.match(board, /!fromConversation && canApplyCampaignAction/);
    assert.match(board, /Desde una conversación/);
});

await pending;
