/**
 * Bandejas, parte 2 (2026-12-26): reglas puras de la ventana de 24 h en «Leads por atender» y de la campaña del anuncio.
 *   1. Ventana: verde con más de 6 h, ámbar con 6 h o menos, gris cerrada, «—» si el canal no tiene ventana; la misma
 *      regla de canales que Campañas (TikTok 48 h, Telegram no cierra, el widget no aplica).
 *   2. Orden: la prioridad manda; dentro de ella, la ventana que cierra antes va primero; las cerradas al final.
 *   3. Campaña: solo de la atribución; el cruce con Meta suma el gasto por campaña sin contar dos veces los leads.
 */
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(here, "..", "..", "src") } });
const { describeAttendWindow, sortLeadsToAttendByWindow, ATTEND_WINDOW_WARNING_HOURS } = jiti("../../src/domain/lead/attendWindow.ts");
const ads = jiti("../../src/domain/meta/leadAdAttribution.ts");
const { latestShownMessageAt } = jiti("../../src/domain/conversation/readMarker.ts");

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

const NOW = Date.parse("2026-12-26T15:00:00Z");
const hoursAgo = (hours) => new Date(NOW - hours * 3_600_000).toISOString();

test("ventana de WhatsApp: verde, ámbar desde 6 h, cerrada a las 24 h", () => {
    const wa = (hours) => describeAttendWindow({ channelType: "Channel::Whatsapp", lastIncomingAt: hoursAgo(hours) }, NOW);
    assert.equal(ATTEND_WINDOW_WARNING_HOURS, 6);
    assert.equal(wa(1).tone, "open");
    assert.equal(wa(1).label, "Quedan 23 h");
    assert.equal(wa(18).tone, "closing", "quedan 6 h exactas: ámbar");
    assert.equal(wa(23.5).tone, "closing");
    const closed = wa(25);
    assert.equal(closed.tone, "closed");
    assert.equal(closed.label, "Cerrada");
    assert.match(closed.detail, /plantilla aprobada/);
});

test("cada canal con su regla: Instagram cerrado no admite plantilla, TikTok 48 h, Telegram y el widget sin ventana", () => {
    assert.match(describeAttendWindow({ channelType: "Channel::Instagram", lastIncomingAt: hoursAgo(30) }, NOW).detail, /Meta no permite/);
    assert.equal(describeAttendWindow({ channelType: "Channel::Tiktok", lastIncomingAt: hoursAgo(30) }, NOW).tone, "open");
    assert.equal(describeAttendWindow({ channelType: "Channel::Telegram", lastIncomingAt: hoursAgo(30) }, NOW).tone, "none");
    assert.equal(describeAttendWindow({ channelType: "Channel::WebWidget", lastIncomingAt: hoursAgo(1) }, NOW).label, "—");
    // Sin mensaje del cliente no hay reloj.
    assert.equal(describeAttendWindow({ channelType: "Channel::Whatsapp", lastIncomingAt: null }, NOW).tone, "none");
    assert.equal(describeAttendWindow({ channelType: "Channel::Whatsapp", lastIncomingAt: "no es fecha" }, NOW).tone, "none");
});

test("orden: prioridad primero; dentro, la que cierra antes; sin ventana después y cerradas al final; estable", () => {
    const lead = (id, priority, channelType, hours) => ({ id, priority, channelType, lastIncomingAt: hours === null ? null : hoursAgo(hours) });
    const leads = [
        lead("cerrada", 2, "Channel::Whatsapp", 30),
        lead("web", 2, "Channel::WebWidget", 1),
        lead("abierta", 2, "Channel::Whatsapp", 2),
        lead("por-cerrar", 2, "Channel::Whatsapp", 20),
        lead("urgente-cerrada", 1, "Channel::Whatsapp", 40),
        lead("web-2", 2, "Channel::WebWidget", 5),
    ];
    assert.deepEqual(sortLeadsToAttendByWindow(leads, NOW).map((item) => item.id),
        ["urgente-cerrada", "por-cerrar", "abierta", "web", "web-2", "cerrada"]);
    assert.equal(leads[0].id, "cerrada", "no muta la lista original");
});

test("campaña: solo la atribución; sin atribución no hay campaña", () => {
    const map = ads.campaignByConversation([
        { conversationId: "10", campaignName: " Seguros Vida ", campaignId: "238", adId: null, channel: "whatsapp", nameSource: "graph", firstSeenAt: "" },
        { conversationId: "11", campaignName: "", campaignId: null, adId: null, channel: "whatsapp", nameSource: "headline", firstSeenAt: "" },
    ]);
    assert.equal(map.get("10"), "Seguros Vida");
    assert.equal(map.has("11"), false);
    assert.equal(ads.parseLeadAdNameSource("graph"), "graph");
    assert.equal(ads.parseLeadAdNameSource("otra cosa"), "source_id");
    assert.equal(ads.parseLeadAdCampaignOutcome({ campaign_id: "", leads: 3 }), null);
    assert.deepEqual(ads.parseLeadAdCampaignOutcome({ campaign_id: "238", campaign_name: null, leads: "3", appointments: -1, sales: 1.7 }),
        { campaignId: "238", campaignName: "238", leads: 3, appointments: 0, sales: 1 });
});

test("cruce con Meta: suma el gasto de los conjuntos de una campaña y no cuenta dos veces sus leads", () => {
    const results = ads.buildCampaignLeadResults(
        [
            { campaignId: "238", campaignName: "Vida (Meta)", spend: 30 },
            { campaignId: "238", campaignName: "Vida (Meta)", spend: 20 },
            { campaignId: "999", campaignName: "Sin leads", spend: 10 },
            { campaignId: "", campaignName: "Sin id", spend: 5 },
            { campaignId: "777", campaignName: "Apagada", spend: 0 },
        ],
        [
            { campaignId: "238", campaignName: "Vida (guardada)", leads: 5, appointments: 2, sales: 1 },
            { campaignId: "555", campaignName: "Solo leads", leads: 2, appointments: 0, sales: 0 },
        ],
    );
    assert.deepEqual(results.map((row) => row.campaignId), ["238", "555", "999"], "primero las que trajeron leads, después por gasto");
    const vida = results[0];
    assert.equal(vida.campaignName, "Vida (Meta)", "el nombre de Meta manda");
    assert.equal(vida.spend, 50);
    assert.equal(vida.leads, 5);
    assert.equal(vida.costPerLead, 10);
    assert.equal(vida.costPerAppointment, 25);
    assert.equal(results[1].costPerLead, null, "sin gasto no hay costo por lead");
    assert.equal(results[2].costPerLead, null, "sin leads no hay costo por lead");
});

test("leído hasta el último mensaje mostrado: ISO tal cual, segundos cubren su segundo, sin mensajes nada", () => {
    assert.equal(latestShownMessageAt([]), null, "sin mensajes no se marca");
    assert.equal(latestShownMessageAt([
        { created_at_chatwoot: "2026-12-26T10:00:00.123456+00:00" },
        { created_at_chatwoot: "2026-12-26T09:00:00+00:00" },
    ]), "2026-12-26T10:00:00.123456+00:00", "la base compara con sus microsegundos");
    // Chatwoot en vivo: segundos Unix. El mensaje ocurrió dentro de ese segundo.
    assert.equal(latestShownMessageAt([{ created_at: 1798279200 }]), "2026-12-26T10:00:00.999Z");
    assert.equal(latestShownMessageAt([{ created_at: "1798279200" }, { timestamp: "no es fecha" }]), "2026-12-26T10:00:00.999Z");
    assert.equal(latestShownMessageAt([{ content: "sin hora" }]), null);
});
