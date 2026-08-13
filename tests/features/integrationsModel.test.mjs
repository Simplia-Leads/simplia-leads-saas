/**
 * Modelo de las tarjetas de /integraciones: agrupación por canal, agregación
 * de la salud y de dónde sale el tier que manda.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    channelsOfType,
    unknownChannels,
    buildChannelCardModel,
    buildChannelCardModels,
    resolveEffectiveTier,
    channelLabel,
    channelRequestModule,
    buildChannelRequestDescription,
    buildWebsiteWidgetSnippet,
} = jiti("../../src/features/integrations/model/integrationsModel.ts");
const { findChannelEntry } = jiti("../../src/domain/channels/channelCatalog.ts");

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

const NOW = Date.parse("2026-08-12T12:00:00.000Z");
const agoMs = (ms) => new Date(NOW - ms).toISOString();
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

const channel = (overrides = {}) => ({
    id: 1,
    name: "Canal",
    channelType: "telegram",
    chatwootChannelType: "Channel::Telegram",
    unknownChannelLabel: null,
    websiteUrl: null,
    phoneNumber: null,
    provider: null,
    reauthorizationRequired: false,
    createdBySimpliaLeads: true,
    lastInboundAt: agoMs(1 * DAY),
    ...overrides,
});

const snapshot = (overrides = {}) => ({
    channels: [],
    chatwootConfigured: true,
    planTier: "paid",
    providerStatusBySlug: {},
    providerLastSuccessAt: agoMs(2 * MINUTE),
    requests: [],
    failure: null,
    failureMessage: null,
    ...overrides,
});

test("channelsOfType agrupa por slug", () => {
    const channels = [
        channel({ id: 1, channelType: "telegram" }),
        channel({ id: 2, channelType: "web_widget" }),
        channel({ id: 3, channelType: "telegram" }),
        channel({ id: 4, channelType: "whatsapp" }),
    ];
    assert.deepEqual(channelsOfType(channels, "telegram").map((c) => c.id), [1, 3]);
    assert.deepEqual(channelsOfType(channels, "web_widget").map((c) => c.id), [2]);
    assert.deepEqual(channelsOfType(channels, "whatsapp").map((c) => c.id), [4]);
});

test("unknownChannels expone los inboxes de tipo desconocido en vez de perderlos", () => {
    const channels = [
        channel({ id: 1, channelType: "telegram" }),
        channel({ id: 9, channelType: "otro", chatwootChannelType: "Channel::Line", unknownChannelLabel: "Line" }),
    ];
    assert.deepEqual(unknownChannels(channels).map((c) => c.id), [9]);
});

test("se construye una tarjeta por canal del catálogo, siempre las 6", () => {
    const models = buildChannelCardModels(snapshot(), "paid", NOW);
    assert.deepEqual(models.map((m) => m.entry.slug), ["whatsapp", "telegram", "web_widget", "facebook", "instagram", "tiktok"]);
});

test("un canal sin inboxes queda 'no conectado'", () => {
    const model = buildChannelCardModel(findChannelEntry("whatsapp"), snapshot(), "paid", NOW);
    assert.equal(model.health.status, "no_conectado");
    assert.equal(model.channels.length, 0);
});

test("si CUALQUIER inbox del canal pide reconexión, la tarjeta lo refleja", () => {
    const model = buildChannelCardModel(
        findChannelEntry("telegram"),
        snapshot({
            channels: [
                channel({ id: 1, channelType: "telegram", reauthorizationRequired: false }),
                channel({ id: 2, channelType: "telegram", reauthorizationRequired: true }),
            ],
        }),
        "paid",
        NOW,
    );
    assert.equal(model.health.status, "requiere_reconexion");
});

test("la actividad del canal es la del inbox más reciente", () => {
    const model = buildChannelCardModel(
        findChannelEntry("telegram"),
        snapshot({
            channels: [
                channel({ id: 1, channelType: "telegram", lastInboundAt: agoMs(30 * DAY) }),
                channel({ id: 2, channelType: "telegram", lastInboundAt: agoMs(1 * MINUTE) }),
            ],
        }),
        "paid",
        NOW,
    );
    // Uno lleva un mes callado, pero el canal funciona porque el otro no.
    assert.equal(model.health.status, "operativo");
});

test("una caída del proveedor solo afecta al canal que le corresponde", () => {
    const state = snapshot({
        channels: [channel({ id: 1, channelType: "whatsapp" }), channel({ id: 2, channelType: "telegram" })],
        providerStatusBySlug: { whatsapp: "downtime" },
    });
    assert.equal(buildChannelCardModel(findChannelEntry("whatsapp"), state, "paid", NOW).health.status, "incidencia_proveedor");
    assert.equal(buildChannelCardModel(findChannelEntry("telegram"), state, "paid", NOW).health.status, "operativo");
});

test("en trial se bloquea todo menos Telegram, y Telegram tras el primero", () => {
    const models = buildChannelCardModels(
        snapshot({ planTier: "trial", channels: [channel({ id: 1, channelType: "telegram" })] }),
        "trial",
        NOW,
    );
    const bySlug = Object.fromEntries(models.map((m) => [m.entry.slug, m]));
    assert.equal(bySlug.telegram.locked, false);
    assert.equal(bySlug.telegram.quotaReached, true);
    assert.equal(bySlug.whatsapp.locked, true);
    assert.equal(bySlug.facebook.locked, true);
});

test("una solicitud asistida abierta se asocia a su canal", () => {
    const models = buildChannelCardModels(
        snapshot({ requests: [{ slug: "facebook", ticketNumber: "SUP-000123", status: "new", createdAt: null }] }),
        "paid",
        NOW,
    );
    const bySlug = Object.fromEntries(models.map((m) => [m.entry.slug, m]));
    assert.equal(bySlug.facebook.openRequest.ticketNumber, "SUP-000123");
    assert.equal(bySlug.instagram.openRequest, null);
});

test("el tier del backend manda sobre el de AuthContext", () => {
    // El backend es la fuente de verdad; el de AuthContext solo cubre el rato
    // en que aún no ha respondido.
    assert.equal(resolveEffectiveTier(snapshot({ planTier: "trial" }), "paid"), "trial");
    assert.equal(resolveEffectiveTier(snapshot({ planTier: null }), "trial"), "trial");
});

test("etiquetas y módulo del ticket de conexión asistida", () => {
    assert.equal(channelLabel("whatsapp"), "WhatsApp");
    assert.equal(channelLabel("otro"), "Otros canales");
    assert.equal(channelRequestModule("facebook"), "integraciones:facebook");
    const description = buildChannelRequestDescription("facebook", "facebook.com/mi-negocio");
    assert.match(description, /Facebook/);
    assert.match(description, /facebook\.com\/mi-negocio/);
    // Sin detalle sigue siendo un texto válido para el ticket.
    assert.match(buildChannelRequestDescription("instagram", "   "), /no añadió datos/);
});

test("el snippet del widget usa la instancia real del negocio", () => {
    const snippet = buildWebsiteWidgetSnippet("https://chatwoot.minegocio.com", "tok_123");
    assert.match(snippet, /https:\/\/chatwoot\.minegocio\.com/);
    assert.match(snippet, /tok_123/);
    assert.ok(!snippet.includes("app.chatwoot.com"));
});
