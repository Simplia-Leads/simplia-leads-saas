/**
 * Entorno de la app en el navegador (docs/operacion/ENTORNO_DE_PRUEBAS.md):
 * producción no cambia y en pruebas siempre se nota dónde estás.
 */
import assert from "node:assert/strict";
import test from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    parseAppEnvironment,
    environmentDocumentTitle,
    telemetryEnvironmentLabel,
    STAGING_TITLE_PREFIX,
} = jiti("../../src/domain/environment/appEnvironment.ts");

test("sin VITE_APP_ENV o con production: producción", () => {
    for (const raw of [undefined, null, "", "  ", "production", " PRODUCTION "]) {
        assert.equal(parseAppEnvironment(raw), "production", String(raw));
    }
});

test("staging o un valor desconocido se tratan como pruebas: el error se ve", () => {
    for (const raw of ["staging", "Staging", "pruebas", "prod", "x"]) {
        assert.equal(parseAppEnvironment(raw), "staging", raw);
    }
});

test("el título lleva «[PRUEBAS]» solo en pruebas y nunca dos veces", () => {
    assert.equal(environmentDocumentTitle("SimpliaLeads", "production"), "SimpliaLeads");
    const once = environmentDocumentTitle("SimpliaLeads", "staging");
    assert.equal(once, `${STAGING_TITLE_PREFIX}SimpliaLeads`);
    assert.equal(environmentDocumentTitle(once, "staging"), once);
});

test("Faro: producción conserva el modo de Vite; pruebas reporta «pruebas»", () => {
    assert.equal(telemetryEnvironmentLabel("production", "production"), "production");
    assert.equal(telemetryEnvironmentLabel("staging", "staging"), "pruebas");
});
