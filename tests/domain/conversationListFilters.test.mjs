/**
 * Guarda de los filtros del «Listado de Conversaciones» (2026-12-01).
 *
 * Se pidieron «como en Chatwoot»: sin respuesta, campaña, etiquetas (alguna / todas / solo estas) y producto. Lo que
 * más fácil se rompe es «solo estas» (no es lo mismo que «todas») y que un filtro vacío esconda algo.
 *
 * 2026-12-26 (dueño): sin filtro de estado de la conversación, y las etiquetas que se ofrecen son solo las que traen
 * las filas de la sección.
 */
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(here, "..", "..", "src") } });
const filtersModule = jiti("../../src/domain/conversation/conversationListFilters.ts");
const {
    CAMPAIGN_NONE,
    PRODUCT_NONE,
    EMPTY_CONVERSATION_LIST_FILTERS,
    collectConversationFilterOptions,
    conversationCampaign,
    hasConversationListFilters,
    matchesConversationListFilters,
} = filtersModule;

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

const rows = [
    { id: "1", labels: ["interesado"], lastMessageRole: "incoming", campaign: "Black Friday", product: "Vehicular" },
    { id: "2", labels: ["interesado", "tiene_dudas"], lastMessageRole: "outgoing", campaign: "", product: "Hogar" },
    { id: "3", labels: ["tiene_dudas"], lastMessageRole: null, campaign: "black friday", product: "" },
    { id: "4", labels: [], lastMessageRole: "incoming", campaign: "Navidad", product: "vehicular" },
];

const ids = (overrides) => rows
    .filter((row) => matchesConversationListFilters(row, { ...EMPTY_CONVERSATION_LIST_FILTERS, ...overrides }))
    .map((row) => row.id);

test("sin filtros pasa todo, también lo que no tiene etiqueta, campaña ni producto", () => {
    assert.deepEqual(ids({}), ["1", "2", "3", "4"]);
    assert.equal(hasConversationListFilters(EMPTY_CONVERSATION_LIST_FILTERS), false);
});

test("«sin respuesta» deja solo las que terminan en un mensaje del cliente", () => {
    assert.deepEqual(ids({ unansweredOnly: true }), ["1", "4"]);
});

test("«sin etiqueta» deja solo lo que el asistente todavía no clasificó, y apagarlo lo devuelve todo", () => {
    assert.deepEqual(ids({ withoutLabel: true }), ["4"]);
    assert.equal(hasConversationListFilters({ ...EMPTY_CONVERSATION_LIST_FILTERS, withoutLabel: true }), true);
    assert.deepEqual(ids({ withoutLabel: true, unansweredOnly: true }), ["4"], "se combina con los demás filtros");
    assert.deepEqual(ids({ withoutLabel: true, labels: ["interesado"] }), [], "sin etiqueta excluye a «tiene alguna de estas»");
    assert.deepEqual(ids({ withoutLabel: false }), ["1", "2", "3", "4"]);
});

test("etiquetas: «tiene alguna» es O", () => {
    assert.deepEqual(ids({ labels: ["interesado", "tiene_dudas"], labelMode: "any" }), ["1", "2", "3"]);
});

test("etiquetas: «tiene todas» es Y, y admite etiquetas de más", () => {
    assert.deepEqual(ids({ labels: ["interesado", "tiene_dudas"], labelMode: "all" }), ["2"]);
    assert.deepEqual(ids({ labels: ["interesado"], labelMode: "all" }), ["1", "2"]);
});

test("etiquetas: «solo estas» exige exactamente esas, ni una más", () => {
    assert.deepEqual(ids({ labels: ["interesado"], labelMode: "only" }), ["1"]);
    assert.deepEqual(ids({ labels: ["tiene_dudas", "interesado"], labelMode: "only" }), ["2"]);
});

test("una etiqueta repetida en el filtro no rompe «solo estas»", () => {
    assert.deepEqual(ids({ labels: ["interesado", "INTERESADO"], labelMode: "only" }), ["1"]);
});

test("campaña y producto no distinguen mayúsculas, y «sin campaña» / «sin producto» eligen las vacías", () => {
    assert.deepEqual(ids({ campaign: "Black Friday" }), ["1", "3"]);
    assert.deepEqual(ids({ campaign: CAMPAIGN_NONE }), ["2"]);
    assert.deepEqual(ids({ product: "Vehicular" }), ["1", "4"]);
    assert.deepEqual(ids({ product: PRODUCT_NONE }), ["3"]);
});

test("ya no existe el filtro de estado de la conversación (2026-12-26)", () => {
    assert.equal("status" in EMPTY_CONVERSATION_LIST_FILTERS, false);
    assert.equal(filtersModule.CONVERSATION_STATUS_OPTIONS, undefined);
    // Un `status` viejo guardado en algún lado no filtra nada.
    assert.deepEqual(ids({ status: "resolved" }), ["1", "2", "3", "4"]);
});

test("los filtros se combinan", () => {
    assert.deepEqual(ids({ unansweredOnly: true, product: "vehicular", campaign: "Black Friday" }), ["1"]);
});

test("la campaña usa la misma precedencia que los reportes: campana, utm_campaign, origen", () => {
    assert.equal(conversationCampaign({ campana: " Navidad ", utm_campaign: "x", origen: "y" }), "Navidad");
    assert.equal(conversationCampaign({ campana: "", utm_campaign: "utm", origen: "y" }), "utm");
    assert.equal(conversationCampaign({ origen: "Feria" }), "Feria");
    assert.equal(conversationCampaign({ campana: { raro: true } }), "");
    assert.equal(conversationCampaign({}), "");
});

test("las opciones salen de lo que hay, sin duplicar por mayúsculas, y avisan si hay vacías", () => {
    // Una etiqueta del negocio que ninguna fila trae («venta_exitosa») ya no se ofrece.
    const options = collectConversationFilterOptions(rows, ["venta_exitosa"]);
    assert.deepEqual(options.campaigns, ["Black Friday", "Navidad"]);
    assert.deepEqual(options.products, ["Hogar", "Vehicular"]);
    assert.deepEqual(options.labels, ["interesado", "tiene_dudas"]);
    assert.equal(options.hasWithoutCampaign, true);
    assert.equal(options.hasWithoutProduct, true);
});
