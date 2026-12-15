// «Ajustes avanzados» de Meta Conversions API es una herramienta de Simplia (dueño, 2026-12-15):
// el negocio, sea cual sea su rol, no ve el botón. Mismo criterio que «Ver parámetros» del panel
// de prueba (`isAdminViewingAs`). Prueba de fuente: la pantalla no se monta en Node.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../../src/features/integrations/ui/MetaCapiConfigCard.tsx", import.meta.url), "utf8");

const button = source.indexOf('"Ajustes avanzados"');
assert.ok(button > 0, "el botón «Ajustes avanzados» existe");
const gate = source.lastIndexOf("isAdminViewingAs ? (", button);
assert.ok(gate > 0, "el botón está dentro de una condición isAdminViewingAs");
assert.ok(!source.slice(gate, button).includes(") : null}"), "la condición no se cierra antes del botón");
assert.ok(!/AccordionTrigger[^>]*>\s*Ajustes avanzados/.test(source), "ya no es un acordeón de texto: es un botón");
assert.match(source.slice(gate, button), /<Button/, "es un botón");
assert.match(source, /const \{ isAdminViewingAs \} = useAuth\(\)/, "lee el rol desde useAuth");
// Los campos no se pintan nunca fuera del panel de Simplia.
for (const id of ["meta-capi-event-name", "meta-capi-source", "meta-capi-action-source", "meta-capi-client-user-agent"]) {
    assert.ok(source.indexOf(id) > gate, `${id} solo existe dentro del panel de Simplia`);
}
console.log("ok - metaCapiAdvancedGate: «Ajustes avanzados» es un botón solo de Simplia");
