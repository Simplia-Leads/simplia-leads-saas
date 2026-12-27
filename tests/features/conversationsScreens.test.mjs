/**
 * Bandejas y aprobaciones, fase 5 (pantallas de Conversaciones, docs/operacion/BANDEJAS_Y_APROBACIONES.md §5):
 *   1. Las vistas por rol: el asesor también tiene el Listado (solo lectura) y abre en su bandeja.
 *   2. Qué se ofrece en cada vista (`resolveLeadViewCapabilities`): el asesor no escribe ni cambia etiquetas en el
 *      Listado; el administrador cambia SOLO la escalera y asigna; el Historial no tiene caja para escribir.
 *   3. «Resuelto» exige fecha, hora y responsable si es cita; la venta pide monto y fecha; nunca se manda `""`.
 *   4. El filtro del Historial por etiqueta de salida.
 *   5. Guardas de código: la UI no usa `supabase.from`, el selector «a nombre de» solo lo ve Simplia cuando el
 *      servidor lo pide, y lo viejo que se reemplazó ya no está.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const { resolveLeadViewCapabilities, leadActionNotice, exitLabelOfHistoryLead } = jiti("../../src/domain/conversation/leadViewActions.ts");
const { buildResolveRequest, buildSaleRequest, resolveLabelOptions } = jiti("../../src/domain/conversation/leadActionForms.ts");
const { matchesHistoryExitFilter, LEAD_HISTORY_EXIT_FILTERS } = jiti("../../src/domain/lead/leadHistoryFilters.ts");
const { BOT_LADDER_LABELS } = jiti("../../src/domain/lead/labelPolicy.ts");

const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const exists = (...parts) => fs.existsSync(path.join(root, ...parts));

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

const ADVISOR = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const ADMIN = "33333333-3333-4333-8333-333333333333";

const base = { enHistorial: false, historyExitLabel: null, ownerUserId: null, labels: [] };
const advisor = { ...base, userId: ADVISOR, isLeadAdmin: false };
const admin = { ...base, userId: ADMIN, isLeadAdmin: true };
const offered = (caps) => Object.entries(caps.actions).filter(([, item]) => item.available).map(([action]) => action).sort();

test("Listado: el asesor lo ve en solo lectura y solo puede pedir el lead, con aprobación", () => {
    const caps = resolveLeadViewCapabilities({ ...advisor, surface: "listado", labels: ["interesado"] });
    assert.equal(caps.canWrite, false, "no hay caja de respuesta ni «Seguimiento manual»");
    assert.equal(caps.canChangeLabel, false, "no cambia etiquetas");
    assert.deepEqual(offered(caps), ["request_lead"]);
    assert.deepEqual(caps.actions.request_lead, { available: true, mode: "approval" });
});

test("Listado: el administrador cambia solo la escalera y asigna (también a sí mismo), sin escribir", () => {
    const caps = resolveLeadViewCapabilities({ ...admin, surface: "listado", labels: ["solicita_informacion"] });
    assert.equal(caps.canWrite, false);
    assert.equal(caps.canChangeLabel, true);
    assert.deepEqual([...caps.labelOptions], [...BOT_LADDER_LABELS]);
    assert.deepEqual(new Set(caps.labelOptions), new Set(["bienvenida", "solicita_informacion", "desinteresado", "interesado"]));
    for (const forbidden of ["cita_agendada", "cita_agendada_humano", "venta_exitosa", "venta_perdida", "tiene_dudas", "gestion_humana", "seguimiento_humano", "fuera_de_horario"]) {
        assert.ok(!caps.labelOptions.includes(forbidden), `${forbidden} no es de la escalera`);
    }
    assert.deepEqual(offered(caps), ["assign_from_listado"]);
    assert.deepEqual(caps.actions.assign_from_listado, { available: true, mode: "direct" });
});

test("Listado: un lead que ya no está en el Listado no se reasigna ni se pide ni cambia de etiqueta", () => {
    for (const labels of [["gestion_humana"], ["tiene_dudas"], ["cita_agendada"], ["venta_exitosa"], ["seguimiento_humano"]]) {
        for (const who of [advisor, admin]) {
            const caps = resolveLeadViewCapabilities({ ...who, surface: "listado", labels });
            assert.deepEqual(offered(caps), [], `${labels} / ${who.isLeadAdmin ? "admin" : "asesor"}`);
            assert.equal(caps.canChangeLabel, false);
        }
    }
    const marked = resolveLeadViewCapabilities({ ...admin, surface: "listado", labels: ["interesado"], enHistorial: true });
    assert.equal(marked.inbox, "historial", "el espejo en_historial manda aunque la etiqueta sea de la escalera");
    assert.deepEqual(offered(marked), []);
});

test("Leads por atender: el asesor escribe y resuelve directo; enviar al Listado o a otro asesor, con aprobación", () => {
    const caps = resolveLeadViewCapabilities({ ...advisor, surface: "atender", ownerUserId: ADVISOR });
    assert.equal(caps.canWrite, true);
    assert.deepEqual(offered(caps), ["resolve", "send_to_advisor", "send_to_listado"]);
    assert.equal(caps.actions.resolve.mode, "direct");
    assert.equal(caps.actions.send_to_listado.mode, "approval");
    assert.equal(caps.actions.send_to_advisor.mode, "approval");
});

test("Leads por atender: el administrador lo hace todo directo; un asesor no toca lo ajeno", () => {
    const caps = resolveLeadViewCapabilities({ ...admin, surface: "atender", ownerUserId: ADVISOR });
    assert.deepEqual(Object.values(caps.actions).filter((item) => item.available).map((item) => item.mode), ["direct", "direct", "direct"]);
    const foreign = resolveLeadViewCapabilities({ ...advisor, surface: "atender", ownerUserId: OTHER });
    assert.deepEqual(offered(foreign), [], "el lead de otro asesor no ofrece nada");
});

test("Historial: nunca hay caja para escribir ni cambio de etiqueta; regresar siempre, y el resto solo con cita humana", () => {
    const withAppointment = resolveLeadViewCapabilities({ ...advisor, surface: "historial", ownerUserId: ADVISOR, historyExitLabel: "cita_agendada_humano" });
    assert.equal(withAppointment.canWrite, false);
    assert.equal(withAppointment.canChangeLabel, false);
    assert.deepEqual(offered(withAppointment), ["mark_sale_lost", "register_sale", "return_to_attend", "send_to_advisor"]);
    assert.equal(withAppointment.actions.return_to_attend.mode, "direct");
    assert.equal(withAppointment.actions.register_sale.mode, "direct");
    assert.equal(withAppointment.actions.send_to_advisor.mode, "approval", "el asesor pide el envío a otro asesor");

    for (const label of ["venta_exitosa", "venta_perdida", "interesado", "solicita_informacion", "desinteresado"]) {
        const caps = resolveLeadViewCapabilities({ ...advisor, surface: "historial", ownerUserId: ADVISOR, historyExitLabel: label });
        assert.deepEqual(offered(caps), ["return_to_attend"], label);
    }
    const adminCaps = resolveLeadViewCapabilities({ ...admin, surface: "historial", ownerUserId: ADVISOR, historyExitLabel: "cita_agendada_humano" });
    assert.equal(adminCaps.actions.send_to_advisor.mode, "direct");
    // El asesor no regresa el lead de otro.
    assert.deepEqual(offered(resolveLeadViewCapabilities({ ...advisor, surface: "historial", ownerUserId: OTHER, historyExitLabel: "cita_agendada_humano" })), []);
});

test("la etiqueta de salida sale de la entrada, o del resultado de lo que escribió la pantalla vieja", () => {
    assert.equal(exitLabelOfHistoryLead({ exitLabel: "interesado", outcome: "resolved" }), "interesado");
    assert.equal(exitLabelOfHistoryLead({ exitLabel: null, outcome: "appointment" }), "cita_agendada_humano");
    assert.equal(exitLabelOfHistoryLead({ exitLabel: null, outcome: "sale" }), "venta_exitosa");
    assert.equal(exitLabelOfHistoryLead({ exitLabel: null, outcome: "lost" }), "venta_perdida");
});

test("«Resuelto» ofrece las cuatro etiquetas y pide fecha, hora y responsable solo con cita", () => {
    assert.deepEqual(resolveLabelOptions().map((option) => option.value),
        ["solicita_informacion", "interesado", "desinteresado", "cita_agendada_humano"]);

    for (const label of ["solicita_informacion", "interesado", "desinteresado"]) {
        const built = buildResolveRequest({ label, eventDate: "", eventTime: "", responsibleUserId: "", fallbackResponsibleUserId: null });
        assert.deepEqual(built, { ok: true, input: { label } }, "sin cita no se manda nada más");
    }
    const none = buildResolveRequest({ label: "", eventDate: "", eventTime: "", responsibleUserId: "", fallbackResponsibleUserId: null });
    assert.equal(none.ok, false, "sin etiqueta no se resuelve");

    const noDate = buildResolveRequest({ label: "cita_agendada_humano", eventDate: "", eventTime: "10:30", responsibleUserId: ADVISOR, fallbackResponsibleUserId: null });
    assert.equal(noDate.ok, false);
    assert.match(noDate.error, /fecha/);
    const noTime = buildResolveRequest({ label: "cita_agendada_humano", eventDate: "2026-12-20", eventTime: "", responsibleUserId: ADVISOR, fallbackResponsibleUserId: null });
    assert.equal(noTime.ok, false);
    assert.match(noTime.error, /hora/);
    const badDate = buildResolveRequest({ label: "cita_agendada_humano", eventDate: "2026-02-31", eventTime: "10:30", responsibleUserId: ADVISOR, fallbackResponsibleUserId: null });
    assert.equal(badDate.ok, false);
    const noResponsible = buildResolveRequest({ label: "cita_agendada_humano", eventDate: "2026-12-20", eventTime: "10:30", responsibleUserId: "", fallbackResponsibleUserId: null });
    assert.equal(noResponsible.ok, false);
    assert.match(noResponsible.error, /responsable/);
});

test("el responsable de la cita queda prellenado con quien registra y nunca se manda vacío", () => {
    const built = buildResolveRequest({
        label: "cita_agendada_humano", eventDate: "2026-12-20", eventTime: "10:30", responsibleUserId: "  ", fallbackResponsibleUserId: ADVISOR,
    });
    assert.deepEqual(built, { ok: true, input: { label: "cita_agendada_humano", eventDate: "2026-12-20", eventTime: "10:30", responsibleUserId: ADVISOR } });
    const chosen = buildResolveRequest({
        label: "cita_agendada_humano", eventDate: "2026-12-20", eventTime: "10:30", responsibleUserId: OTHER, fallbackResponsibleUserId: ADVISOR,
    });
    assert.equal(chosen.input.responsibleUserId, OTHER, "el que se eligió gana sobre el prellenado");
    for (const request of [built.input, chosen.input]) {
        for (const value of Object.values(request)) assert.notEqual(value, "", "ningún campo vacío viaja");
    }
});

test("«Registrar venta» pide monto mayor que cero y fecha, y el responsable solo si se eligió", () => {
    assert.equal(buildSaleRequest({ amount: "", eventDate: "2026-12-20", responsibleUserId: "" }).ok, false);
    assert.equal(buildSaleRequest({ amount: "0", eventDate: "2026-12-20", responsibleUserId: "" }).ok, false);
    assert.equal(buildSaleRequest({ amount: "-5", eventDate: "2026-12-20", responsibleUserId: "" }).ok, false);
    assert.equal(buildSaleRequest({ amount: "100", eventDate: "", responsibleUserId: "" }).ok, false);
    assert.deepEqual(buildSaleRequest({ amount: "1250,50", eventDate: "2026-12-20", responsibleUserId: "" }),
        { ok: true, input: { amount: 1250.5, eventDate: "2026-12-20" } });
    assert.equal(buildSaleRequest({ amount: "99", eventDate: "2026-12-20", responsibleUserId: OTHER }).input.responsibleUserId, OTHER);
});

test("el aviso dice si quedó hecho o en aprobación, y repetir el pedido no lo duplica", () => {
    assert.match(leadActionNotice("send_to_listado", { mode: "approval", alreadyPending: false }), /aprobación/);
    assert.match(leadActionNotice("request_lead", { mode: "approval", alreadyPending: true }), /Ya tenías una solicitud pendiente/);
    assert.match(leadActionNotice("resolve", { mode: "direct" }), /Historial/);
});

test("el filtro del Historial cubre cita, venta, venta perdida, resueltas y migración", () => {
    assert.deepEqual(LEAD_HISTORY_EXIT_FILTERS.map((option) => option.value), [
        "all", "cita_agendada_humano", "venta_exitosa", "venta_perdida", "solicita_informacion", "interesado", "desinteresado", "migration", "sent_to_history",
        "product_change",
    ]);
    const entries = [
        { id: 1, exitLabel: "cita_agendada_humano", outcome: "appointment", origin: "resolved" },
        { id: 2, exitLabel: "venta_exitosa", outcome: "sale", origin: "sale" },
        { id: 3, exitLabel: "venta_perdida", outcome: "lost", origin: "lost" },
        { id: 4, exitLabel: "interesado", outcome: "resolved", origin: "resolved" },
        { id: 5, exitLabel: "solicita_informacion", outcome: "migration", origin: "migration" },
        { id: 6, exitLabel: null, outcome: "appointment", origin: null },
        { id: 7, exitLabel: "cambio_de_producto", outcome: "product_change", origin: "product_change" },
    ];
    const ids = (filter) => entries.filter((entry) => matchesHistoryExitFilter(entry, filter)).map((entry) => entry.id);
    assert.deepEqual(ids("all"), [1, 2, 3, 4, 5, 6, 7]);
    assert.deepEqual(ids("cita_agendada_humano"), [1, 6], "lo que escribió la pantalla vieja también cuenta");
    assert.deepEqual(ids("venta_exitosa"), [2]);
    assert.deepEqual(ids("venta_perdida"), [3]);
    assert.deepEqual(ids("interesado"), [4]);
    assert.deepEqual(ids("migration"), [5]);
    assert.deepEqual(ids("solicita_informacion"), [], "lo migrado es «Migrado», no un Resuelto");
    assert.deepEqual(ids("product_change"), [7], "«Cambió de producto» es un origen propio");
    assert.deepEqual(ids("interesado").concat(ids("cita_agendada_humano")), [4, 1, 6], "y no se mezcla con ninguna etiqueta de salida");
});

test("«Cambió de producto» es solo lectura para quien perdió el lead, y no ofrece nada que el servidor rechazaría", () => {
    const base = {
        surface: "historial", userId: "ga", isLeadAdmin: false, labels: ["gestion_humana"], enHistorial: false,
        ownerUserId: "ga", historyExitLabel: "cambio_de_producto",
    };
    const readOnly = resolveLeadViewCapabilities({ ...base, historyReadOnly: true });
    assert.equal(readOnly.canWrite, false);
    assert.equal(readOnly.canFollowUp, false);
    assert.equal(readOnly.canChangeLabel, false);
    for (const [action, availability] of Object.entries(readOnly.actions)) {
        assert.equal(availability.available, false, `${action} no se ofrece sobre el rastro de un cambio de producto`);
    }
    // El mismo lead visto como un cierre real sí ofrece acciones: la marca es lo que las quita.
    const closed = resolveLeadViewCapabilities({ ...base, historyExitLabel: "interesado", enHistorial: true, labels: ["interesado"] });
    assert.ok(Object.values(closed.actions).some((availability) => availability.available));
});

// --- Guardas de código -----------------------------------------------------------------------------------

const CONVERSATION_SOURCES = [
    ["src", "features", "conversations", "components", "ConversationsLayer.tsx"],
    ["src", "features", "conversations", "components", "LeadWorkflowActionsPanel.tsx"],
    ["src", "features", "conversations", "components", "LeadActionDialogs.tsx"],
    ["src", "features", "conversations", "components", "LeadConversationDialog.tsx"],
    ["src", "features", "conversations", "components", "LeadHistoryTable.tsx"],
    ["src", "features", "conversations", "components", "OtherAdvisorAppointmentsPanel.tsx"],
    ["src", "features", "conversations", "components", "AdvisorViewBand.tsx"],
    ["src", "features", "conversations", "hooks", "useLeadWorkflowActions.ts"],
    ["src", "features", "conversations", "hooks", "usePreviousLead.ts"],
    ["src", "features", "conversations", "hooks", "useOtherAdvisorAppointments.ts"],
];

test("la UI no usa `supabase.from` ni importa el cliente de Supabase: todo pasa por hooks y puertos", () => {
    for (const parts of CONVERSATION_SOURCES) {
        const source = read(...parts);
        assert.doesNotMatch(source, /supabase\s*\.\s*(from|rpc)\s*\(/, parts.join("/"));
        assert.doesNotMatch(source, /from ["']@\/lib\/supabase["']/, parts.join("/"));
    }
});

test("las acciones de un lead van por el puerto y el hook, no por el cliente viejo de asignaciones", () => {
    const layer = read("src", "features", "conversations", "components", "ConversationsLayer.tsx");
    assert.match(layer, /useLeadWorkflowActions\(/);
    assert.doesNotMatch(layer, /LeadAssignmentsClient|sendLeadToHistory|assignLeadToMember/);
    const hook = read("src", "features", "conversations", "hooks", "useLeadWorkflowActions.ts");
    assert.match(hook, /leadWorkflowClient\.performLeadAction/);
});

test("ConversationsLayer no pinta el selector «a nombre de»; el panel lo muestra solo si Simplia debe elegir", () => {
    const layer = read("src", "features", "conversations", "components", "ConversationsLayer.tsx");
    assert.doesNotMatch(layer, /ActingForMemberSelect/, "un administrador del negocio nunca ve «Registrar mis cambios a nombre de»");
    assert.match(layer, /const showActingForSelector = isAdminViewingAs && actingForRequired;/);
    const panel = read("src", "features", "conversations", "components", "LeadWorkflowActionsPanel.tsx");
    assert.match(panel, /showActingForSelector && \(/);
    assert.match(panel, /<ActingForMemberSelect \/>/);
    // El servidor decide: la pantalla no exige de antemano elegir un miembro.
    assert.doesNotMatch(layer, /ensureActingForMember/);
    const hook = read("src", "features", "conversations", "hooks", "useLeadWorkflowActions.ts");
    assert.match(hook, /acting_for_required/);
});

test("el helper de funciones conserva el `code` del error sin romper a quien solo lee el mensaje", () => {
    const client = read("src", "infrastructure", "supabase", "EdgeFunctionClient.ts");
    assert.match(client, /export class EdgeFunctionError extends Error/);
    assert.match(client, /payload\?\.code/);
    const leadClient = read("src", "infrastructure", "supabase", "LeadWorkflowClient.ts");
    assert.match(leadClient, /new EdgeFunctionError\(result\?\.error \|\| fallback, \{ code: result\?\.code \}\)/);
});

test("el Historial no tiene caja para escribir ni «Seguimiento manual»", () => {
    const layer = read("src", "features", "conversations", "components", "ConversationsLayer.tsx");
    assert.match(layer, /composer=\{viewingLead && viewingCapabilities\?\.canWrite \? \(/);
    const dialog = read("src", "features", "conversations", "components", "LeadConversationDialog.tsx");
    assert.doesNotMatch(dialog, /ConversationComposer/, "el diálogo solo recibe el compositor ya armado");
    const table = read("src", "features", "conversations", "components", "LeadHistoryTable.tsx");
    assert.doesNotMatch(table, /ConversationComposer|Seguimiento manual/);
});

test("«Regresar a Leads por atender» pide doble confirmación", () => {
    const panel = read("src", "features", "conversations", "components", "LeadWorkflowActionsPanel.tsx");
    const block = panel.slice(panel.indexOf('dialog === "return"'));
    assert.match(block, /secondStep=\{\{/);
    const dialogs = read("src", "features", "conversations", "components", "LeadActionDialogs.tsx");
    assert.match(dialogs, /setStep\(2\)/);
});

test("«Resuelto» valida con las reglas del servidor antes de llamar", () => {
    const dialogs = read("src", "features", "conversations", "components", "LeadActionDialogs.tsx");
    assert.match(dialogs, /buildResolveRequest\(/);
    assert.match(dialogs, /buildSaleRequest\(/);
    const forms = read("src", "domain", "conversation", "leadActionForms.ts");
    assert.match(forms, /validateResolveInput\(/);
    assert.match(forms, /validateSaleInput\(/);
});

test("lo reemplazado ya no existe: el panel viejo, las pastillas de asesor y los textos de las salidas directas", () => {
    assert.equal(exists("src", "features", "conversations", "components", "LeadAttendActionsPanel.tsx"), false);
    assert.equal(exists("src", "shared", "ui", "dashboard", "AdvisorSwitcher.tsx"), false);
    for (const parts of CONVERSATION_SOURCES) {
        const source = read(...parts);
        assert.doesNotMatch(source, /AdvisorSwitcher|LeadAttendActionsPanel/, parts.join("/"));
        assert.doesNotMatch(source, /Enviar al historial/, `${parts.join("/")}: «Enviar al historial» ya no es una acción directa`);
    }
    const layer = read("src", "features", "conversations", "components", "ConversationsLayer.tsx");
    assert.doesNotMatch(layer, /Marcar cita agendada|Confirmar operación/, "las ventanas de cita y venta del Listado se fueron");
});

test("la banda de asesor usa el desplegable de responsable con «grupo · nombre · correo»", () => {
    const band = read("src", "features", "conversations", "components", "AdvisorViewBand.tsx");
    assert.match(band, /Viendo los leads de:/);
    assert.match(band, /ResponsableSelect/);
    const layer = read("src", "features", "conversations", "components", "ConversationsLayer.tsx");
    assert.match(layer, /responsableOptions=\{responsableOptions\}/);
});

test("el Historial ofrece la consulta de otro asesor solo a un asesor, y su única acción es pedir el lead", () => {
    const table = read("src", "features", "conversations", "components", "LeadHistoryTable.tsx");
    assert.match(table, /!seesEverything && \(/);
    assert.match(table, /Consultar citas agendadas de otro asesor/);
    const panel = read("src", "features", "conversations", "components", "OtherAdvisorAppointmentsPanel.tsx");
    assert.match(panel, /Pedir este lead/);
    assert.doesNotMatch(panel, /onOpen|Abrir|Ver historial/);
    const layer = read("src", "features", "conversations", "components", "ConversationsLayer.tsx");
    assert.match(layer, /runLeadAction\('request_lead'/);
});

test("el Listado de un asesor no escribe: sin compositor y con «Pedir este lead»", () => {
    const panel = read("src", "features", "conversations", "components", "LeadWorkflowActionsPanel.tsx");
    assert.match(panel, /Pedir este lead/);
    assert.match(panel, /Asignar a un asesor/);
    const rows = read("src", "features", "conversations", "components", "ConversationsLayer.tsx");
    assert.match(rows, /canChangeListadoLabel\(lead\) && \(/, "el botón de etiqueta solo sale si el administrador puede cambiarla");
    assert.match(rows, /BOT_LADDER_LABELS\.map\(/, "solo las etiquetas de la escalera");
});

// La consulta de citas de otro asesor y las pantallas de las otras vistas se registran aquí porque package.json no se toca.
await import("./searchHumanAppointmentsSql.test.mjs");
await import("./leadTablesUi.test.mjs");
