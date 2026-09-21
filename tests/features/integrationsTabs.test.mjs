import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    INTEGRATIONS_TABS,
    INTEGRATIONS_TAB_PARAM,
    parseIntegrationsTab,
    integrationsTabLabel,
} = jiti("../../src/features/integrations/model/integrationsTabs.ts");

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

test("the page exposes the expected tabs, channels first", () => {
    assert.deepEqual(INTEGRATIONS_TABS, ["canales", "correo", "meta", "cobros"]);
    assert.equal(integrationsTabLabel("canales"), "Canales");
    assert.equal(integrationsTabLabel("correo"), "Correo y Calendario");
    assert.equal(integrationsTabLabel("meta"), "Meta Ads y CAPI");
    assert.equal(integrationsTabLabel("cobros"), "Cobros");
});

// El enlace "Configurar en Integraciones" de Tendencias apunta a
// /integraciones?tab=meta, así que el parámetro es parte del contrato público.
test("parseIntegrationsTab reads the query parameter", () => {
    assert.equal(INTEGRATIONS_TAB_PARAM, "tab");
    assert.equal(parseIntegrationsTab("correo"), "correo");
    assert.equal(parseIntegrationsTab("meta"), "meta");
    assert.equal(parseIntegrationsTab("canales"), "canales");
});

// Nunca se rompe la página por un parámetro raro: un valor desconocido, vacío o
// ausente cae a la pestaña de canales, que es la que el negocio usa a diario.
test("parseIntegrationsTab falls back to channels for anything unknown", () => {
    assert.equal(parseIntegrationsTab(null), "canales");
    assert.equal(parseIntegrationsTab(undefined), "canales");
    assert.equal(parseIntegrationsTab(""), "canales");
    assert.equal(parseIntegrationsTab("META"), "canales");
    assert.equal(parseIntegrationsTab("facturacion"), "canales");
});
