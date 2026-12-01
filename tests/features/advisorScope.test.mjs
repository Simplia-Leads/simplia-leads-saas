/**
 * Guarda del selector de asesor y del registro de quién actuó sobre un lead.
 *
 * Qué se protege:
 *  1. Que «Todas» NUNCA esconda un lead sin asignar. Un lead sin fila de asignación puede ser una
 *     conversación anterior al reparto o una venta de ingreso manual (que no crea asignación);
 *     esconderla sería perderla.
 *  2. Que el acote por asesor sea un filtro y no un candado: el mismo predicado sirve para «mis
 *     leads» y para «los de Paolo», sin ramas por rol. El candado anterior (`restrictToUserId`)
 *     aparentaba un permiso que la base nunca tuvo — `cw.conversations_current_v2` tiene una sola
 *     política por organización.
 *  3. Que `chatwoot-proxy` sepa clasificar cada escritura sobre un lead, porque es el único punto que
 *     conoce a la persona que hizo clic: aguas abajo todo sale con el token del negocio.
 *  4. Que el resumen que se guarda NUNCA lleve el contenido del mensaje ni los valores de los campos
 *     del cliente, solo sus nombres (regla de `organization_action_log`).
 */
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(here, "..", "..", "src") } });
const {
    ADVISOR_SCOPE_ALL,
    ADVISOR_SCOPE_UNASSIGNED,
    isLeadInAdvisorScope,
} = jiti("../../src/domain/followup/advisorScope.ts");
const { describeLeadAction, LEAD_ACTION_LABEL } =
    jiti("../../supabase/functions/chatwoot-proxy/leadActions.ts");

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

const LUKAS = "11111111-1111-4111-8111-111111111111";
const PAOLO = "22222222-2222-4222-8222-222222222222";
const deLukas = { advisorUserId: LUKAS, productValue: "Vehicular" };
const dePaolo = { advisorUserId: PAOLO, productValue: "Hogar" };
const sinAsignar = { advisorUserId: null, productValue: null };

test("«Todas» incluye todo, incluidos los leads sin asesor", () => {
    assert.equal(isLeadInAdvisorScope(deLukas, ADVISOR_SCOPE_ALL), true);
    assert.equal(isLeadInAdvisorScope(sinAsignar, ADVISOR_SCOPE_ALL), true);
    // Una venta de ingreso manual no crea asignación: si «Todas» la escondiera, desaparecería para
    // todo el mundo, incluida la persona que la registró.
    assert.equal(isLeadInAdvisorScope(undefined, ADVISOR_SCOPE_ALL), true);
});

test("elegir a una persona deja solo sus leads", () => {
    assert.equal(isLeadInAdvisorScope(deLukas, LUKAS), true);
    assert.equal(isLeadInAdvisorScope(dePaolo, LUKAS), false);
    assert.equal(isLeadInAdvisorScope(sinAsignar, LUKAS), false);
});

test("el filtro de pantalla no tiene ramas por rol: el alcance del asesor lo pone el servidor", () => {
    // Las pastillas son del administrador. Que un asesor vea solo lo suyo lo deciden `leads_to_attend` y
    // `lead_history` en la base (2026-12-01; lo vigila leadHistoryScope.test.mjs), no este predicado.
    assert.equal(isLeadInAdvisorScope(dePaolo, PAOLO), true);
});

test("«Sin asignar» es la bandeja de nadie, no un id de usuario", () => {
    assert.equal(isLeadInAdvisorScope(sinAsignar, ADVISOR_SCOPE_UNASSIGNED), true);
    assert.equal(isLeadInAdvisorScope(undefined, ADVISOR_SCOPE_UNASSIGNED), true);
    assert.equal(isLeadInAdvisorScope(deLukas, ADVISOR_SCOPE_UNASSIGNED), false);
    assert.notEqual(ADVISOR_SCOPE_UNASSIGNED, ADVISOR_SCOPE_ALL);
});

// --- Clasificación de la acción sobre el lead -------------------------------------------------------

test("responder a un lead se reconoce y no guarda el texto del mensaje", () => {
    const descriptor = describeLeadAction("POST", "/conversations/115/messages", {
        content: "Buenas tardes, le cuento sobre el seguro",
    });
    assert.equal(descriptor.action, "reply_to_lead");
    assert.equal(descriptor.conversationId, "115");
    // Solo la longitud: el contenido es del cliente y no va a un log de auditoría.
    assert.equal(descriptor.summary.caracteres, 40);
    assert.equal(JSON.stringify(descriptor).includes("seguro"), false);
});

test("una nota privada no es atención al cliente y no se registra", () => {
    assert.equal(describeLeadAction("POST", "/conversations/115/messages", { content: "ojo", private: true }), null);
});

test("cambiar la etapa se reconoce con las etiquetas resultantes", () => {
    const descriptor = describeLeadAction("POST", "/conversations/115/labels", {
        labels: ["interesado", "seguimiento_humano"],
    });
    assert.equal(descriptor.action, "change_lead_stage");
    assert.equal(descriptor.conversationId, "115");
    assert.deepEqual(descriptor.summary.etiquetas, ["interesado", "seguimiento_humano"]);
});

test("el checkbox de seguimiento manual se distingue de editar el contacto", () => {
    // `agente` EN EL CONTACTO es el checkbox que silencia al asistente; en la CONVERSACIÓN es el
    // nombre del responsable de una venta manual. Confundirlos registraría una cosa por otra.
    const toggle = describeLeadAction("PUT", "/contacts/55", { custom_attributes: { agente: true } });
    assert.equal(toggle.action, "toggle_agent_handoff");
    assert.equal(toggle.summary.seguimiento_manual, true);

    const edicion = describeLeadAction("PUT", "/contacts/55", { custom_attributes: { ciudad: "Quito" } });
    assert.equal(edicion.action, "update_lead_contact");
    assert.deepEqual(edicion.summary.campos, ["ciudad"]);
});

test("editar datos del lead guarda los NOMBRES de los campos, nunca sus valores", () => {
    const descriptor = describeLeadAction("POST", "/conversations/115/custom_attributes", {
        custom_attributes: { monto_operacion: "12500", celular: "0995657852" },
    });
    assert.equal(descriptor.action, "update_lead_attributes");
    assert.deepEqual(descriptor.summary.campos, ["monto_operacion", "celular"]);
    assert.equal(JSON.stringify(descriptor).includes("0995657852"), false);
    assert.equal(JSON.stringify(descriptor).includes("12500"), false);
});

test("las lecturas y lo que no toca a un lead no se registran", () => {
    assert.equal(describeLeadAction("GET", "/conversations/115/messages", null), null);
    assert.equal(describeLeadAction("GET", "/contacts/search", null), null);
    assert.equal(describeLeadAction("POST", "/inboxes", { name: "x" }), null);
    assert.equal(describeLeadAction("PUT", "/conversations/115", { status: "open" }), null);
});

// Fase 2 del rediseño (2026-12-01): registrar una cita o una venta es la acción que cuenta en Operación, no un
// «cambió la etapa» más. Antes «Agendó cita» no quedaba en ninguna parte (LabelEventClient fallaba siempre).
test("la etiqueta de cita o de venta de una persona se registra como esa acción", () => {
    assert.equal(describeLeadAction("POST", "/conversations/115/labels", { labels: ["cita_agendada_humano"] }).action,
        "schedule_human_appointment");
    assert.equal(describeLeadAction("POST", "/conversations/115/labels", { labels: ["venta_exitosa"] }).action, "register_sale");
    assert.equal(describeLeadAction("POST", "/conversations/115/labels", { labels: ["cita_agendada_humano", "venta_exitosa"] }).action,
        "register_sale", "la venta es el resultado final");
    assert.equal(describeLeadAction("POST", "/conversations/115/labels", { labels: ["interesado"] }).action, "change_lead_stage");
});

test("una escritura de contacto lleva la conversación desde la que se hizo, y nada más", () => {
    const withContext = describeLeadAction("PUT", "/contacts/9", { custom_attributes: { agente: true } }, "115");
    assert.equal(withContext.conversationId, "115");
    assert.equal(describeLeadAction("PUT", "/contacts/9", { custom_attributes: { agente: true } }).conversationId, null);
    assert.equal(describeLeadAction("PUT", "/contacts/9", { custom_attributes: {} }, "115; drop table").conversationId, null,
        "un id que no es número se descarta");
});

test("toda acción reconocida tiene su texto para Actividad", () => {
    const acciones = ["reply_to_lead", "change_lead_stage", "schedule_human_appointment", "register_sale",
        "toggle_agent_handoff", "update_lead_attributes", "update_lead_contact"];
    for (const accion of acciones) {
        assert.equal(typeof LEAD_ACTION_LABEL[accion], "string", accion);
        assert.ok(LEAD_ACTION_LABEL[accion].length > 8, accion);
    }
});
