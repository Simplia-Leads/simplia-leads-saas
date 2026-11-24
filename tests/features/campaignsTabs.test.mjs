import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    CAMPAIGNS_SECTIONS,
    CAMPAIGNS_TABS,
    CAMPAIGNS_SECTION_TABS,
    CAMPAIGNS_TAB_PARAM,
    campaignsSectionLabel,
    campaignsTabLabel,
    campaignsSectionOf,
    parseCampaignsTab,
    tabForSection,
} = jiti("../../src/features/campaigns/model/campaignsTabs.ts");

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

// Con ocho pestañas en una fila los textos se montaban unos sobre otros: arriba
// solo van cuatro módulos.
test("the page shows four modules on top", () => {
    assert.deepEqual(CAMPAIGNS_SECTIONS, ["seguimiento", "whatsapp", "correo", "historial"]);
    assert.equal(campaignsSectionLabel("seguimiento"), "Seguimiento automático");
    assert.equal(campaignsSectionLabel("whatsapp"), "WhatsApp y chats");
    assert.equal(campaignsSectionLabel("correo"), "Correo");
    assert.equal(campaignsSectionLabel("historial"), "Historial");
});

test("email lives in its own module with Campañas and Plantillas", () => {
    assert.deepEqual(CAMPAIGNS_SECTION_TABS.correo, ["correo", "plantillas-correo"]);
    assert.equal(campaignsTabLabel("correo"), "Campañas");
    assert.equal(campaignsTabLabel("plantillas-correo"), "Plantillas");
    // Costos es solo de WhatsApp: el correo sale del buzón del negocio sin costo por envío.
    assert.deepEqual(CAMPAIGNS_SECTION_TABS.whatsapp, ["ventana", "plantilla", "plantillas", "costos"]);
});

test("every tab belongs to exactly one module", () => {
    const flattened = CAMPAIGNS_SECTIONS.flatMap((section) => CAMPAIGNS_SECTION_TABS[section]);
    assert.deepEqual([...flattened].sort(), [...CAMPAIGNS_TABS].sort());
    assert.equal(new Set(flattened).size, flattened.length);
    for (const tab of CAMPAIGNS_TABS) {
        assert.ok(CAMPAIGNS_SECTION_TABS[campaignsSectionOf(tab)].includes(tab), tab);
    }
});

// Los enlaces /campanas?tab=… que ya circulan (docs, avisos, marcadores) siguen
// abriendo la misma pestaña.
test("the legacy ?tab= values keep working", () => {
    assert.equal(CAMPAIGNS_TAB_PARAM, "tab");
    for (const tab of ["seguimiento", "ventana", "plantilla", "plantillas", "correo", "plantillas-correo", "historial", "costos"]) {
        assert.equal(parseCampaignsTab(tab), tab);
    }
    assert.equal(campaignsSectionOf("plantillas-correo"), "correo");
    assert.equal(campaignsSectionOf("costos"), "whatsapp");
});

test("a module name opens its first sub-tab and anything unknown falls back", () => {
    assert.equal(parseCampaignsTab("whatsapp"), "ventana");
    assert.equal(parseCampaignsTab(null), "seguimiento");
    assert.equal(parseCampaignsTab(""), "seguimiento");
    assert.equal(parseCampaignsTab("CORREO"), "seguimiento");
    assert.equal(parseCampaignsTab("facturacion"), "seguimiento");
});

test("clicking a module returns to the last sub-tab seen in it", () => {
    assert.equal(tabForSection("correo"), "correo");
    assert.equal(tabForSection("correo", { correo: "plantillas-correo" }), "plantillas-correo");
    assert.equal(tabForSection("whatsapp", { whatsapp: "costos" }), "costos");
    // Un recuerdo que no pertenece al módulo se ignora.
    assert.equal(tabForSection("whatsapp", { whatsapp: "plantillas-correo" }), "ventana");
});
