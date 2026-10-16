import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@": fileURLToPath(new URL("../../src", import.meta.url)) } });
const { buildCatalogConversationPreview } = jiti("../../src/features/onboarding-bre/model/catalogConversationPreview.ts");

const example = buildCatalogConversationPreview([]);
assert.equal(example.isExample, true);
assert.match(example.messages[1].text, /Seguro vehicular/);
assert.match(example.messages[3].text, /USD 25/);

const actual = buildCatalogConversationPreview([
    { name: "Auditoría tributaria", kind: "servicio", description: "Revisión de obligaciones y riesgos.", priceAmount: 120, priceCurrency: "USD", isActive: true },
    { name: "Plan contable", kind: "servicio", priceAmount: null, priceCurrency: "USD", isActive: true },
    { name: "Servicio archivado", kind: "servicio", priceAmount: 1, priceCurrency: "USD", isActive: false },
]);

assert.equal(actual.isExample, false);
assert.match(actual.messages[1].text, /Auditoría tributaria — USD 120/);
assert.match(actual.messages[1].text, /Plan contable/);
assert.doesNotMatch(actual.messages[1].text, /Servicio archivado/);
assert.equal(actual.messages[2].text, "¿Qué incluye Auditoría tributaria?");
assert.match(actual.messages[3].text, /Revisión de obligaciones y riesgos/);
assert.match(actual.messages[3].text, /Precio: USD 120/);

const missingData = buildCatalogConversationPreview([{ name: "Diagnóstico", kind: "servicio" }]);
assert.match(missingData.messages[3].text, /precio está disponible por consulta/i);

console.log("onboardingCatalogPreview: deterministic catalog conversations OK");
