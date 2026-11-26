/**
 * Guarda del checkbox "Seguimiento manual" (`agente`).
 *
 * El bug que motivó este test (2026-11-26): el toast decía "activado" y el checkbox
 * seguía apagado (y al revés). Dos causas, las dos cubiertas acá:
 *
 *   1. resolveLeadAttributes() lee tres fuentes con precedencia
 *      snapshot < contacto < conversación, pero el write-back solo escribía
 *      `custom_attributes` (la de MENOR precedencia). La copia vieja del contacto
 *      ganaba en la lectura y el panel pintaba el valor de ANTES del click.
 *   2. isAgentHandoffEnabled() leía la mezcla de las tres fuentes, donde
 *      `agente` de la CONVERSACIÓN puede ser el NOMBRE del responsable de una venta
 *      manual (cw.save_manual_sale_v2), tapando el booleano real del contacto.
 */
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(here, "..", "..", "src") } });
const { isAgentHandoffEnabled } = jiti("../../src/shared/conversation/composerModel.ts");
const {
    buildLeadWorkflowAttributeState,
    buildPatchedConversationAttributes,
} = jiti("../../src/features/followup/model/leadWorkflowModel.ts");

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

const SENDER = { id: 77, name: "Ana Pérez" };

/** Las tres formas reales en que llega un lead a los paneles de historial. */
const leadShapes = {
    "vivo de Chatwoot (meta.sender, sin columnas separadas)": (agente) => ({
        id: 1,
        source: "api",
        labels: ["interesado"],
        custom_attributes: { ciudad: "Quito" },
        meta: { sender: { ...SENDER, custom_attributes: { agente, nombre_completo: "Ana Pérez" } } },
    }),
    "snapshot _v2 con columnas separadas": (agente) => ({
        id: 2,
        source: "supabase",
        labels: ["interesado"],
        custom_attributes: { ciudad: "Quito", agente },
        resolved_custom_attributes: { ciudad: "Quito", agente },
        contact_custom_attributes: { agente, nombre_completo: "Ana Pérez" },
        conversation_custom_attributes: { ciudad: "Quito" },
        meta: { sender: SENDER },
    }),
    "snapshot viejo aplanado (sin columnas separadas)": (agente) => ({
        id: 3,
        source: "supabase",
        labels: ["interesado"],
        custom_attributes: { ciudad: "Quito", agente },
        meta: { sender: SENDER },
    }),
};

/** Reproduce lo que hace applyLeadWorkflowUpdate al guardar el toggle. */
const applyToggle = (lead, enabled) => {
    const state = buildLeadWorkflowAttributeState(lead, { agente: enabled }, undefined);
    const patch = buildPatchedConversationAttributes(lead, state);
    return { ...lead, ...patch };
};

for (const [shapeName, buildLead] of Object.entries(leadShapes)) {
    test(`${shapeName}: el lead arranca con el valor que trae`, () => {
        assert.equal(isAgentHandoffEnabled(buildLead(false)), false);
        assert.equal(isAgentHandoffEnabled(buildLead(true)), true);
    });

    test(`${shapeName}: tras activarlo, la UI lee true (no el valor viejo)`, () => {
        const saved = applyToggle(buildLead(false), true);
        assert.equal(isAgentHandoffEnabled(saved), true);
    });

    test(`${shapeName}: tras desactivarlo, la UI lee false (no el valor viejo)`, () => {
        const saved = applyToggle(buildLead(true), false);
        assert.equal(isAgentHandoffEnabled(saved), false);
    });
}

test("el `agente` de la conversación (nombre del responsable de una venta manual) no tapa al del contacto", () => {
    // Así deja la fila cw.save_manual_sale_v2: en la conversación, `agente` es el
    // NOMBRE del responsable, no el checkbox.
    const manualSaleLead = {
        id: 4,
        source: "supabase",
        labels: ["venta_exitosa"],
        custom_attributes: { agente: "Carlos Asesor" },
        contact_custom_attributes: { agente: true, nombre_completo: "Ana Pérez" },
        conversation_custom_attributes: { agente: "Carlos Asesor", monto_operacion: "15000" },
        meta: { sender: SENDER },
    };

    assert.equal(isAgentHandoffEnabled(manualSaleLead), true);
});

test("se aceptan las formas de texto que traen los snapshots viejos", () => {
    const withValue = (agente) => ({ id: 5, source: "api", meta: { sender: { ...SENDER, custom_attributes: { agente } } } });
    assert.equal(isAgentHandoffEnabled(withValue("true")), true);
    assert.equal(isAgentHandoffEnabled(withValue("1")), true);
    assert.equal(isAgentHandoffEnabled(withValue("sí")), true);
    assert.equal(isAgentHandoffEnabled(withValue("false")), false);
    assert.equal(isAgentHandoffEnabled(withValue("")), false);
    assert.equal(isAgentHandoffEnabled({ id: 6, source: "api", meta: { sender: SENDER } }), false);
});

test("el parche no inventa columnas separadas en un lead que no las traía", () => {
    const live = leadShapes["vivo de Chatwoot (meta.sender, sin columnas separadas)"](false);
    const state = buildLeadWorkflowAttributeState(live, { agente: true }, undefined);
    const patch = buildPatchedConversationAttributes(live, state);

    assert.equal("contact_custom_attributes" in patch, false);
    assert.equal("conversation_custom_attributes" in patch, false);
    assert.equal("resolved_custom_attributes" in patch, false);
    // …pero sí actualiza la fuente que ese lead SÍ usa para el contacto.
    assert.equal(patch.meta.sender.custom_attributes.agente, true);
});

test("en un snapshot con columnas separadas, el parche actualiza las tres fuentes a la vez", () => {
    const snapshot = leadShapes["snapshot _v2 con columnas separadas"](false);
    const state = buildLeadWorkflowAttributeState(snapshot, { agente: true }, undefined);
    const patch = buildPatchedConversationAttributes(snapshot, state);

    assert.equal(patch.custom_attributes.agente, true);
    assert.equal(patch.resolved_custom_attributes.agente, true);
    assert.equal(patch.contact_custom_attributes.agente, true);
    // La conversación no llevaba `agente`: se conserva tal cual, sin inventarlo.
    assert.equal("agente" in patch.conversation_custom_attributes, false);
    assert.equal(patch.conversation_custom_attributes.ciudad, "Quito");
});
