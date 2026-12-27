/**
 * `campana` se llena sola cuando el lead entra por un anuncio (2026-12-15).
 *
 * Pedido del dueño: que el asistente llene `campana` con el nombre de campaña que se pueda averiguar. Lo que se
 * protege:
 *   - el dominio lee el referral de WhatsApp (clic a WhatsApp), de Facebook y de Instagram, y no inventa nada con un
 *     referral vacío o que no es de un anuncio;
 *   - el nombre sale de Graph, si no del título del anuncio, si no del id; nunca pisa una campaña ya escrita;
 *   - el dominio y su copia de las funciones son el mismo texto (`campaignFromReferralParity`);
 *   - un fallo de Graph o de Chatwoot nunca lanza ni deja el lead sin su etiqueta ni sin sincronizar;
 *   - ningún `console.*` lleva un token, un id de anuncio, de contacto ni de conversación;
 *   - el webhook lo llama sin bloquear la respuesta.
 * Los ids de abajo son sintéticos.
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
const domain = jiti("../../src/domain/meta/campaignFromReferral.ts");
const ad = jiti("../../supabase/functions/_shared/campaign-from-ad.ts");

const AD_ID = "120200000000001";
const TOKEN = "EAAB-token-sintetico-123456789";
const whatsappReferral = (extra = {}) => ({
    referral: { source_id: AD_ID, source_type: "ad", headline: "  Oferta   de   verano  ", source_url: "https://fb.me/x", ctwa_clid: "AfSintetico", ...extra },
});

test("WhatsApp: lee el anuncio y limpia el título", () => {
    const referral = domain.readAdReferral(whatsappReferral());
    assert.deepEqual(referral, { shape: "whatsapp", sourceId: AD_ID, sourceType: "ad", headline: "Oferta de verano" });
    assert.equal(domain.graphAdIdOf(referral), AD_ID);
});

test("WhatsApp: una publicación (post) no se consulta a Graph como anuncio", () => {
    const referral = domain.readAdReferral(whatsappReferral({ source_type: "post" }));
    assert.equal(referral.sourceType, "post");
    assert.equal(domain.graphAdIdOf(referral), "");
    assert.equal(domain.resolveCampaignFromReferral(referral).name, "Oferta de verano");
});

test("Facebook e Instagram: lee ad_id y el título de ads_context_data", () => {
    const referral = domain.readAdReferral({ referral: { source: "ADS", type: "OPEN_THREAD", ad_id: AD_ID, ads_context_data: { ad_title: "Promo mensajes", photo_url: "https://x/y.jpg" } } });
    assert.deepEqual(referral, { shape: "messenger", sourceId: AD_ID, sourceType: "ad", headline: "Promo mensajes" });
    assert.equal(domain.graphAdIdOf(referral), AD_ID);
});

test("Facebook e Instagram: un enlace corto (SHORTLINK) o un referral sin anuncio no es una campaña", () => {
    assert.equal(domain.readAdReferral({ referral: { source: "SHORTLINK", type: "OPEN_THREAD", ref: "promo" } }), null);
    assert.equal(domain.readAdReferral({ referral: { source: "ADS", type: "OPEN_THREAD" } }), null);
});

test("referral vacío o ausente: no hay nada que escribir", () => {
    assert.equal(domain.readAdReferral(null), null);
    assert.equal(domain.readAdReferral({}), null);
    assert.equal(domain.readAdReferral({ referral: {} }), null);
    assert.equal(domain.readAdReferral({ referral: { ctwa_clid: "AfSintetico" } }), null, "solo el clic no da un nombre");
    assert.equal(domain.readAdReferral({ referral: "texto" }), null);
    assert.deepEqual(domain.decideCampaignWrite({ contentAttributes: {}, existingCampaigns: [] }), { action: "skip", reason: "no_referral" });
});

test("el nombre: primero la campaña de Graph, luego el título, luego el id", () => {
    const referral = domain.readAdReferral(whatsappReferral());
    assert.deepEqual(domain.resolveCampaignFromReferral(referral, "  Campaña  Verano 2027 "), { name: "Campaña Verano 2027", source: "graph" });
    assert.deepEqual(domain.resolveCampaignFromReferral(referral, ""), { name: "Oferta de verano", source: "headline" });
    assert.deepEqual(domain.resolveCampaignFromReferral(referral), { name: "Oferta de verano", source: "headline" });
    const sinTitulo = domain.readAdReferral(whatsappReferral({ headline: "" }));
    assert.deepEqual(domain.resolveCampaignFromReferral(sinTitulo, null), { name: AD_ID, source: "source_id" });
    assert.equal(domain.resolveCampaignFromReferral(null, "x"), null);
    assert.equal(domain.cleanCampaignName("a".repeat(500)).length, domain.CAMPAIGN_NAME_MAX_LENGTH);
});

test("decisión: solo escribe si el lead no tiene campaña", () => {
    const contentAttributes = whatsappReferral();
    assert.equal(domain.decideCampaignWrite({ contentAttributes, existingCampaigns: [undefined, "", null, "  "] }).action, "write");
    assert.deepEqual(
        domain.decideCampaignWrite({ contentAttributes, existingCampaigns: [undefined, "Importada Excel"] }),
        { action: "skip", reason: "has_campaign" },
    );
    assert.equal(domain.hasCampaignValue(0), true, "un cero escrito es un valor");
    assert.equal(domain.hasCampaignValue(), false);
});

test("el dominio y su copia de las funciones son el mismo texto", async () => {
    const [web, deno] = await Promise.all([
        read("src/domain/meta/campaignFromReferral.ts"),
        read("supabase/functions/_shared/campaign-from-referral.ts"),
    ]);
    const body = (source) => source.replace(/\r\n/g, "\n").split("\n").filter((line) => !line.includes("Copia exacta de")).join("\n");
    assert.equal(body(deno), body(web));
});

// --- orquestación, con Chatwoot y Graph simulados ---------------------------------------------------------

const messageBody = (overrides = {}) => ({
    event: "message_created",
    message_type: "incoming",
    id: 9001,
    content_attributes: whatsappReferral(),
    sender: { id: 4242, type: "contact", custom_attributes: {} },
    conversation: { id: 77, meta: { sender: { id: 4242, custom_attributes: {} } }, custom_attributes: {} },
    ...overrides,
});

const access = { baseUrl: "https://chatwoot.example.test/", accountId: 5, apiToken: "cw-token-sintetico" };
const credential = { accessToken: TOKEN, graphVersion: "v25.0" };

/** Un `fetch` falso que anota cada pedido y responde según la URL y el método. */
const makeFetch = ({ contactAttributes = {}, graph = { campaign: { name: "Campaña Real" } }, graphStatus = 200, putStatus = 200, getStatus = 200 } = {}) => {
    const calls = [];
    const impl = async (url, init = {}) => {
        const method = init.method || "GET";
        calls.push({ url: String(url), method, headers: init.headers || {}, body: init.body });
        if (String(url).startsWith("https://graph.facebook.com/")) {
            return new Response(JSON.stringify(graph), { status: graphStatus });
        }
        if (method === "GET") return new Response(JSON.stringify({ payload: { custom_attributes: contactAttributes } }), { status: getStatus });
        return new Response("{}", { status: putStatus });
    };
    return { impl, calls };
};

const run = (body, fake, extra = {}) => ad.applyCampaignFromAdReferral({
    body,
    getChatwootAccess: async () => access,
    getMetaCredential: async () => credential,
    fetchImpl: fake.impl,
    ...extra,
});

const silenceConsole = async (fn) => {
    const lines = [];
    const original = { log: console.log, warn: console.warn, error: console.error };
    for (const level of ["log", "warn", "error"]) console[level] = (...args) => lines.push(args.map((arg) => JSON.stringify(arg) ?? String(arg)).join(" "));
    try {
        return { result: await fn(), lines };
    } finally {
        Object.assign(console, original);
    }
};

test("con Meta conectado escribe el nombre de la campaña que devuelve Graph", async () => {
    const fake = makeFetch();
    const result = await run(messageBody(), fake);
    assert.deepEqual(result, { outcome: "written", source: "graph" });
    const graph = fake.calls.find((call) => call.url.startsWith("https://graph.facebook.com/"));
    assert.ok(graph.url.startsWith(`https://graph.facebook.com/v25.0/${AD_ID}?fields=`), "versión y anuncio en la URL");
    assert.ok(!graph.url.includes(TOKEN), "el token no viaja en la URL");
    assert.equal(graph.headers.Authorization, `Bearer ${TOKEN}`);
    const put = fake.calls.find((call) => call.method === "PUT");
    assert.equal(put.url, "https://chatwoot.example.test/api/v1/accounts/5/contacts/4242");
    assert.deepEqual(JSON.parse(put.body), { custom_attributes: { campana: "Campaña Real" } });
});

test("conserva los demás atributos del contacto al escribir", async () => {
    const fake = makeFetch({ contactAttributes: { ciudad: "Quito", responsable: "Ana" } });
    await run(messageBody(), fake);
    const put = fake.calls.find((call) => call.method === "PUT");
    assert.deepEqual(JSON.parse(put.body).custom_attributes, { ciudad: "Quito", responsable: "Ana", campana: "Campaña Real" });
});

test("sin token de Meta usa el título del anuncio y no llama a Graph", async () => {
    const fake = makeFetch();
    const result = await run(messageBody(), fake, { getMetaCredential: async () => null });
    assert.deepEqual(result, { outcome: "written", source: "headline" });
    assert.ok(!fake.calls.some((call) => call.url.startsWith("https://graph.facebook.com/")));
    assert.equal(JSON.parse(fake.calls.find((call) => call.method === "PUT").body).custom_attributes.campana, "Oferta de verano");
});

test("si Graph falla (sin permiso, 400) usa el título y no rompe nada", async () => {
    for (const fake of [makeFetch({ graphStatus: 400, graph: { error: { message: "sin permiso" } } }), makeFetch({ graph: { campaign: null } })]) {
        const { result, lines } = await silenceConsole(() => run(messageBody(), fake));
        assert.deepEqual(result, { outcome: "written", source: "headline" });
        assert.ok(lines.every((line) => !line.includes(TOKEN) && !line.includes(AD_ID)));
    }
});

test("si Graph lanza (red caída) usa el título", async () => {
    const calls = [];
    const impl = async (url, init = {}) => {
        calls.push(String(url));
        if (String(url).startsWith("https://graph.facebook.com/")) throw new Error(`fallo de red con ${TOKEN}`);
        if ((init.method || "GET") === "GET") return new Response(JSON.stringify({ payload: { custom_attributes: {} } }));
        return new Response("{}");
    };
    const { result, lines } = await silenceConsole(() => run(messageBody(), { impl }));
    assert.deepEqual(result, { outcome: "written", source: "headline" });
    assert.ok(lines.every((line) => !line.includes(TOKEN)), "el mensaje de error no se registra");
});

test("sin título ni Graph usa el id del anuncio", async () => {
    const fake = makeFetch({ graphStatus: 500 });
    const body = messageBody({ content_attributes: whatsappReferral({ headline: "" }) });
    assert.deepEqual(await silenceConsole(() => run(body, fake)).then((r) => r.result), { outcome: "written", source: "source_id" });
});

test("nunca pisa una campaña ya escrita: ni en el payload ni en el contacto en vivo", async () => {
    const fake = makeFetch();
    const conCampana = messageBody({ sender: { id: 4242, type: "contact", custom_attributes: { campana: "Importada" } } });
    assert.deepEqual(await run(conCampana, fake), { outcome: "has_campaign" });
    assert.equal(fake.calls.length, 0, "ni siquiera consulta");

    // El payload iba un mensaje atrás: el contacto en vivo ya la tiene.
    const enVivo = makeFetch({ contactAttributes: { campana: "A mano" } });
    assert.deepEqual(await run(messageBody(), enVivo), { outcome: "has_campaign" });
    assert.ok(!enVivo.calls.some((call) => call.method === "PUT"));
    assert.ok(!enVivo.calls.some((call) => call.url.startsWith("https://graph.facebook.com/")), "tampoco gasta una llamada a Graph");
});

test("un mensaje sin referral no hace nada (y no toca Chatwoot)", async () => {
    const fake = makeFetch();
    assert.deepEqual(await run(messageBody({ content_attributes: {} }), fake), { outcome: "not_applicable" });
    assert.equal(fake.calls.length, 0);
});

test("Facebook e Instagram: escribe desde un referral de anuncio", async () => {
    const fake = makeFetch();
    const body = messageBody({ content_attributes: { referral: { source: "ADS", type: "OPEN_THREAD", ad_id: AD_ID, ads_context_data: { ad_title: "Promo" } } } });
    assert.deepEqual(await run(body, fake), { outcome: "written", source: "graph" });
});

test("el referral también se lee dentro de `message`", async () => {
    const fake = makeFetch();
    const body = messageBody({ content_attributes: undefined, message: { content_attributes: whatsappReferral() } });
    assert.equal((await run(body, fake)).outcome, "written");
});

test("fallos de Chatwoot o sin acceso: nunca lanza y lo dice", async () => {
    assert.deepEqual(await silenceConsole(() => run(messageBody(), makeFetch({ putStatus: 500 }))).then((r) => r.result), { outcome: "failed" });
    assert.deepEqual(await silenceConsole(() => run(messageBody(), makeFetch({ getStatus: 404 }))).then((r) => r.result), { outcome: "failed" });
    assert.deepEqual(await run(messageBody(), makeFetch(), { getChatwootAccess: async () => null }), { outcome: "no_access" });
    assert.deepEqual(await run(messageBody({ sender: {}, conversation: { id: 77 } }), makeFetch()), { outcome: "no_contact" });
    const boom = await silenceConsole(() => run(messageBody(), makeFetch(), { getChatwootAccess: async () => { throw new Error(`boom ${access.apiToken}`); } }));
    assert.deepEqual(boom.result, { outcome: "failed" });
    assert.ok(boom.lines.every((line) => !line.includes(access.apiToken)));
    assert.deepEqual(await silenceConsole(() => ad.applyCampaignFromAdReferral({ body: null, getChatwootAccess: async () => access, getMetaCredential: async () => null })).then((r) => r.result), { outcome: "not_applicable" });
});

test("un mensaje de un asesor (sender usuario) no se toma como el contacto", async () => {
    const fake = makeFetch();
    const body = messageBody({ sender: { id: 1, type: "user" }, conversation: { id: 77, meta: { sender: { id: 4242 } } } });
    await run(body, fake);
    assert.ok(fake.calls.find((call) => call.method === "PUT").url.endsWith("/contacts/4242"));
});

test("Graph rechaza ids que no son de un anuncio y no manda un token vacío", async () => {
    const fake = makeFetch();
    assert.equal(await ad.fetchAdCampaignName({ adId: "../me", accessToken: TOKEN, graphVersion: "v25.0", fetchImpl: fake.impl }), "");
    assert.equal(await ad.fetchAdCampaignName({ adId: AD_ID, accessToken: "  ", graphVersion: "v25.0", fetchImpl: fake.impl }), "");
    assert.equal(fake.calls.length, 0);
    // Una versión retirada cae en la recomendada.
    await ad.fetchAdCampaignName({ adId: AD_ID, accessToken: `Bearer ${TOKEN}`, graphVersion: "v20.0", fetchImpl: fake.impl });
    assert.ok(fake.calls[0].url.includes("/v25.0/"));
    assert.equal(fake.calls[0].headers.Authorization, `Bearer ${TOKEN}`);
});

// --- de qué anuncio vino el lead (2026-12-26, public.lead_ad_attributions) ---------------------------------

const recorder = (result = true) => {
    const saved = [];
    return { saved, recordAttribution: async (attribution) => { saved.push(attribution); return result; } };
};

test("guarda la atribución con el id y el nombre de la campaña de Graph, aunque el lead ya tenga campana", async () => {
    const fake = makeFetch({ graph: { campaign: { id: "238000000001", name: "Campaña Real" } } });
    const rec = recorder();
    const conCampana = messageBody({ sender: { id: 4242, type: "contact", custom_attributes: { campana: "Importada" } } });
    assert.deepEqual(await run(conCampana, fake, { recordAttribution: rec.recordAttribution }), { outcome: "has_campaign", attribution: "recorded" });
    assert.deepEqual(rec.saved, [{ adId: AD_ID, campaignId: "238000000001", campaignName: "Campaña Real", nameSource: "graph" }]);
    const graph = fake.calls.find((call) => call.url.startsWith("https://graph.facebook.com/"));
    assert.ok(graph.url.includes(encodeURIComponent("campaign{id,name}")), "pide el id de la campaña, no solo el nombre");
    assert.ok(!fake.calls.some((call) => call.url.includes("chatwoot.example.test")), "no toca el contacto: ya tiene campana");
});

test("sin campana: guarda la atribución y escribe campana con una sola llamada a Graph", async () => {
    const fake = makeFetch({ graph: { campaign: { id: "238000000001", name: "Campaña Real" } } });
    const rec = recorder();
    assert.deepEqual(await run(messageBody(), fake, { recordAttribution: rec.recordAttribution }), { outcome: "written", source: "graph", attribution: "recorded" });
    assert.equal(fake.calls.filter((call) => call.url.startsWith("https://graph.facebook.com/")).length, 1);
    assert.equal(JSON.parse(fake.calls.find((call) => call.method === "PUT").body).custom_attributes.campana, "Campaña Real");
});

test("sin Meta o con un id de campaña raro: la atribución queda con el título y sin id de campaña", async () => {
    const rec = recorder();
    await run(messageBody(), makeFetch(), { recordAttribution: rec.recordAttribution, getMetaCredential: async () => null });
    assert.deepEqual(rec.saved[0], { adId: AD_ID, campaignId: null, campaignName: "Oferta de verano", nameSource: "headline" });
    const raro = recorder();
    await run(messageBody(), makeFetch({ graph: { campaign: { id: "../x", name: "Campaña" } } }), { recordAttribution: raro.recordAttribution });
    assert.equal(raro.saved[0].campaignId, null);
});

test("una publicación no guarda id de anuncio, y un fallo al guardar no impide escribir campana", async () => {
    const rec = recorder();
    const post = messageBody({ content_attributes: whatsappReferral({ source_type: "post" }) });
    await run(post, makeFetch(), { recordAttribution: rec.recordAttribution });
    assert.equal(rec.saved[0].adId, null);

    const { result, lines } = await silenceConsole(() => run(messageBody(), makeFetch(), {
        recordAttribution: async () => { throw new Error(`fallo ${TOKEN}`); },
    }));
    assert.deepEqual(result, { outcome: "written", source: "graph", attribution: "failed" });
    assert.ok(lines.every((line) => !line.includes(TOKEN)));
    assert.deepEqual(await run(messageBody(), makeFetch(), { recordAttribution: async () => false }), { outcome: "written", source: "graph", attribution: "unchanged" });
});

test("sin referral no guarda nada", async () => {
    const rec = recorder();
    assert.deepEqual(await run(messageBody({ content_attributes: {} }), makeFetch(), { recordAttribution: rec.recordAttribution }), { outcome: "not_applicable" });
    assert.equal(rec.saved.length, 0);
});

test("ningún console.* de los módulos lleva tokens ni ids", async () => {
    const source = await read("supabase/functions/_shared/campaign-from-ad.ts");
    const consoleCalls = source.match(/console\.\w+\([^;]*\);/gs) || [];
    assert.ok(consoleCalls.length >= 3);
    for (const call of consoleCalls) {
        assert.doesNotMatch(call, /token|adId|contactId|conversationId|accessToken|apiToken|error\b|message/i, call);
    }
});

test("el webhook lo llama con un mensaje entrante, fuera del camino de la respuesta y con la credencial compartida de Meta", async () => {
    const source = await read("supabase/functions/chatwoot-label-webhook/index.ts");
    assert.match(source, /applyCampaignFromAdReferral\(/);
    assert.match(source, /readSharedMetaCredential\(supabase, organizationId\)/);
    assert.match(source, /if \(isIncomingMessage\) \{\s*const campaignTask/);
    assert.match(source, /edgeRuntime\.waitUntil\(campaignTask\)/);
    // Guarda de qué anuncio vino, con el canal que pone la base desde la conversación.
    assert.match(source, /recordAttribution:/);
    assert.match(source, /rpc\("record_lead_ad_attribution"/);
    assert.match(source, /p_channel: null/);
    // Resuelve el negocio por token + cuenta como todo el webhook: ninguna resolución nueva solo por account_id.
    const orgLookups = source.match(/organization_id_for_chatwoot_account/g) || [];
    assert.equal(orgLookups.length, 1);
});

test("la descripción del atributo `campana` ya no dice que solo la llena una persona", async () => {
    const source = await read("supabase/functions/_shared/chatwoot-provisioning.ts");
    const line = source.split("\n").find((entry) => entry.includes('key: "campana"'));
    assert.ok(line);
    assert.match(line, /Se llena sola al entrar por un anuncio de Meta/);
    assert.doesNotMatch(line, /Hoy la llenan/);
});
