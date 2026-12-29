// Seguimiento con bandejas y aprobaciones, fase 6 (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5): las dos tablas de
// Seguimiento solo piden o ejecutan acciones de `lead-workflow-api`. Datos sintéticos.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@": path.resolve("src") } });
const {
    FOLLOWUP_ACTION_LABELS,
    FOLLOWUP_QUEUE_COLUMNS,
    NO_CAMPAIGN_LABEL,
    buildSaleResultRequest,
    describeLeadActionResult,
    findResponsibleMember,
    followupRowActions,
    isActingForRequiredError,
    isFollowupLeadAdmin,
    responsibleNameOf,
    validateSaleResultForm,
} = jiti("../../src/features/followup/model/followupActionsModel.ts");
const { DEFAULT_TAG_CONFIG, normalizeTagConfig } = jiti("../../src/domain/dashboard/tagConfig.ts");
const {
    LOCAL_ATTRIBUTE_DEFINITIONS,
    buildWorkflowFieldPayload,
    getFieldTypeLabel,
    isResponsibleField,
} = jiti("../../src/features/followup/model/leadActionQueueModel.ts");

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

const read = (file) => fs.readFileSync(path.resolve(file), "utf8");

// --- Columnas ---------------------------------------------------------------------------------------------

test("las dos tablas tienen Campaña y ya no tienen Número ni Cambiar estado", () => {
    assert.ok(FOLLOWUP_QUEUE_COLUMNS.includes("Campaña"));
    for (const column of ["Nombre del lead", "Canal", "Producto", "Historial de mensajes", "URL", "Acciones", "Fecha de ingreso", "Última interacción"]) {
        assert.ok(FOLLOWUP_QUEUE_COLUMNS.includes(column), `falta la columna ${column}`);
    }
    assert.ok(!FOLLOWUP_QUEUE_COLUMNS.some((column) => /^n[uú]mero$/i.test(column)), "el teléfono va bajo el nombre y en la URL");
    assert.ok(!FOLLOWUP_QUEUE_COLUMNS.includes("Cambiar estado"));
});

test("la campaña sale solo del anuncio por el que llegó (2026-12-26), como en Conversaciones", () => {
    const table = read("src/features/followup/components/FollowupQueueTable.tsx");
    assert.match(table, /const campaign = campaignOf\(lead\.id\) \|\| NO_CAMPAIGN_LABEL;/);
    assert.doesNotMatch(table, /getAttrs\(lead\)\.(campana|utm_campaign|origen)/);
    assert.equal(NO_CAMPAIGN_LABEL, "Sin campaña");
    // La barra liviana: canal, campaña y producto; sin etiquetas (cada tabla ya es una etiqueta).
    assert.match(table, /<LeadFilterBar[\s\S]*showListadoChecks=\{false\}[\s\S]*showLabels=\{false\}/);
});

// --- Acciones por rol -------------------------------------------------------------------------------------

test("quién es administrador de leads en Seguimiento", () => {
    for (const role of ["company_owner", "company_admin", "project_admin"]) assert.equal(isFollowupLeadAdmin(role, false), true, role);
    for (const role of ["operator", "marketing", "viewer", null, undefined]) assert.equal(isFollowupLeadAdmin(role, false), false, String(role));
    assert.equal(isFollowupLeadAdmin("platform_admin", true), true, "Simplia en «Entrar como administrador» decide como administrador");
    assert.equal(isFollowupLeadAdmin("operator", true), true);
});

test("Cola de Trabajo Diaria: el asesor solo pide y el administrador se queda el lead o lo asigna", () => {
    assert.deepEqual(followupRowActions("cola", false), ["request_follow_up"]);
    assert.deepEqual(followupRowActions("cola", true), ["send_to_my_tray", "assign_follow_up"]);
    assert.equal(FOLLOWUP_ACTION_LABELS.request_follow_up, "Solicitar seguimiento del lead");
    assert.equal(FOLLOWUP_ACTION_LABELS.send_to_my_tray, "Enviar a mi bandeja");
    assert.equal(FOLLOWUP_ACTION_LABELS.assign_follow_up, "Asignar seguimiento");
});

test("ninguna fila ofrece «Cita agendada» ni «Cambiar estado»", () => {
    for (const kind of ["cola", "citas"]) {
        for (const admin of [true, false]) {
            const actions = followupRowActions(kind, admin);
            assert.ok(!actions.includes("change_status"));
            assert.ok(!actions.includes("schedule_appointment"));
        }
    }
    assert.deepEqual(followupRowActions("citas", true), ["sale_result", "mark_completed", "mark_no_show"]);
    assert.deepEqual(followupRowActions("citas", false), ["sale_result", "mark_completed", "mark_no_show"]);
    assert.ok(!Object.values(FOLLOWUP_ACTION_LABELS).some((label) => /cambiar estado|cita agendada/i.test(label)));
});

// --- Citas Agendadas --------------------------------------------------------------------------------------

test("Citas Agendadas solo lista lo que agendó el asistente", () => {
    assert.deepEqual(DEFAULT_TAG_CONFIG.humanSalesQueueTags, ["cita_agendada"]);
    // Un [] guardado en la base cae al estándar (la trampa de CLAUDE.md), no a «Sin estados configurados».
    assert.deepEqual(normalizeTagConfig({ humanSalesQueueTags: [] }).humanSalesQueueTags, ["cita_agendada"]);
    assert.deepEqual(normalizeTagConfig({}).humanSalesQueueTags, ["cita_agendada"]);
    // La cita de una persona sigue contando en el embudo por `appointmentTags`.
    assert.ok(DEFAULT_TAG_CONFIG.appointmentTags.includes("cita_agendada_humano"));
});

const baseForm = { outcome: "won", amount: "1500", eventDate: "2026-12-14", responsibleUserId: "", note: "" };

test("venta exitosa: pide monto y fecha; venta perdida no pide nada", () => {
    assert.equal(validateSaleResultForm(baseForm), null);
    assert.match(validateSaleResultForm({ ...baseForm, amount: "" }), /monto/i);
    assert.match(validateSaleResultForm({ ...baseForm, amount: "0" }), /monto/i);
    assert.match(validateSaleResultForm({ ...baseForm, amount: "abc" }), /monto/i);
    assert.match(validateSaleResultForm({ ...baseForm, eventDate: "" }), /fecha/i);
    assert.match(validateSaleResultForm({ ...baseForm, eventDate: "2026-02-31" }), /fecha/i);
    assert.equal(validateSaleResultForm({ ...baseForm, outcome: "lost", amount: "", eventDate: "" }), null);
});

test("el pedido de venta exitosa lleva monto y fecha, y nunca un responsable vacío", () => {
    const { action, input } = buildSaleResultRequest(115, baseForm, true);
    assert.equal(action, "register_sale");
    assert.deepEqual(input, { conversationId: "115", amount: 1500, eventDate: "2026-12-14" });
    assert.ok(!("responsibleUserId" in input), "vacío no se manda como \"\"");
    assert.ok(!("note" in input));
});

test("solo el administrador manda responsable: el asesor siempre registra a su nombre", () => {
    const withResponsible = { ...baseForm, responsibleUserId: "11111111-1111-4111-8111-111111111111" };
    assert.equal(buildSaleResultRequest(115, withResponsible, true).input.responsibleUserId, withResponsible.responsibleUserId);
    assert.ok(!("responsibleUserId" in buildSaleResultRequest(115, withResponsible, false).input));
    assert.equal(buildSaleResultRequest(115, { ...baseForm, responsibleUserId: "   " }, true).input.responsibleUserId, undefined);
});

test("venta perdida: mark_sale_lost, con el motivo solo si lo escribieron y sin monto", () => {
    const lost = buildSaleResultRequest(115, { ...baseForm, outcome: "lost", note: "  Compró en otro lado  " }, true);
    assert.equal(lost.action, "mark_sale_lost");
    assert.deepEqual(lost.input, { conversationId: "115", note: "Compró en otro lado" });
    const noNote = buildSaleResultRequest("115", { ...baseForm, outcome: "lost" }, false);
    assert.deepEqual(noNote.input, { conversationId: "115" });
});

// --- Lo que se le dice a la persona ----------------------------------------------------------------------

test("el aviso distingue acción directa, enviada a aprobación y ya enviada", () => {
    assert.match(describeLeadActionResult("request_follow_up", { mode: "approval", requestId: "r1", type: "follow_up_request", alreadyPending: false }), /^Enviado a aprobación/);
    assert.match(describeLeadActionResult("request_follow_up", { mode: "approval", requestId: "r1", type: "follow_up_request", alreadyPending: true }), /Ya la enviaste/);
    assert.match(describeLeadActionResult("send_to_my_tray", { mode: "direct", labels: ["gestion_humana"], assignedUserId: "u", historyEntryId: null, conversationResolved: false, conversationReopened: false }), /Leads por atender/);
    assert.match(describeLeadActionResult("register_sale", { mode: "direct", labels: ["venta_exitosa"], assignedUserId: null, historyEntryId: "h", conversationResolved: true, conversationReopened: false }), /Historial/);
});

test("el 409 acting_for_required se reconoce por su código o por el mensaje del servidor", () => {
    assert.equal(isActingForRequiredError(Object.assign(new Error("x"), { code: "acting_for_required" })), true);
    assert.equal(isActingForRequiredError(new Error("Elige arriba a nombre de qué miembro del negocio registras los cambios sobre este lead.")), true);
    assert.equal(isActingForRequiredError(new Error("Elige a un administrador activo del negocio: esa persona no lo es.")), false);
    assert.equal(isActingForRequiredError(Object.assign(new Error("x"), { code: "acting_for_invalid" })), false);
    assert.equal(isActingForRequiredError(null), false);
    assert.equal(isActingForRequiredError("texto"), false);
});

// --- Responsable como desplegable -------------------------------------------------------------------------

const members = [
    { userId: "u1", displayName: "Lukas Prueba", email: "lukas@negocio.test" },
    { userId: "u2", displayName: "", email: "sin.nombre@negocio.test" },
];

test("el desplegable de responsable guarda el nombre del miembro, o su correo si no tiene nombre", () => {
    assert.equal(responsibleNameOf(members[0]), "Lukas Prueba");
    assert.equal(responsibleNameOf(members[1]), "sin.nombre@negocio.test");
    assert.equal(responsibleNameOf(null), "");
    assert.equal(findResponsibleMember(members, " lukas prueba ")?.userId, "u1");
    assert.equal(findResponsibleMember(members, "sin.nombre@negocio.test")?.userId, "u2");
    assert.equal(findResponsibleMember(members, "Texto libre de antes"), null);
    assert.equal(findResponsibleMember(members, ""), null);
});

test("«Responsable» es un desplegable, y vacío nunca viaja como \"\"", () => {
    const responsable = LOCAL_ATTRIBUTE_DEFINITIONS.find((definition) => definition.key === "responsable");
    assert.equal(isResponsibleField(responsable), true);
    assert.equal(getFieldTypeLabel(responsable), "lista");
    assert.equal(isResponsibleField({ key: "responsable", options: ["A", "B"] }), false, "con opciones propias manda su lista");
    assert.equal(isResponsibleField({ key: "fecha_visita", options: [] }), false);
    const fecha = { key: "fecha_visita", label: "Fecha", displayType: "date", valueType: "date", options: [] };
    assert.deepEqual(buildWorkflowFieldPayload([fecha, responsable], { fecha_visita: "2026-12-14", responsable: "" }, null), { fecha_visita: "2026-12-14" });
    assert.deepEqual(
        buildWorkflowFieldPayload([fecha, responsable], { fecha_visita: "2026-12-14", responsable: "Lukas Prueba" }, "Otra Persona"),
        { fecha_visita: "2026-12-14", responsable: "Lukas Prueba" },
    );
});

// --- La pantalla ------------------------------------------------------------------------------------------

const FOLLOWUP_UI = [
    "src/features/followup/components/FollowupQueueTable.tsx",
    "src/features/followup/components/FollowupRowActions.tsx",
    "src/features/followup/components/FollowupActionDialogs.tsx",
    "src/features/followup/components/LeadActionQueue.tsx",
    "src/features/followup/components/WorkflowField.tsx",
    "src/features/followup/hooks/useFollowupLeadActions.ts",
];

test("la UI de Seguimiento no usa supabase.from ni el cliente de Supabase", () => {
    for (const file of FOLLOWUP_UI) {
        const source = read(file);
        assert.ok(!/supabase\s*\.\s*from\s*\(/.test(source), `${file} llama supabase.from`);
        assert.ok(!/from ["']@\/lib\/supabase["']/.test(source), `${file} importa el cliente de Supabase`);
    }
});

test("las acciones salen por lead-workflow-api y la tabla no pinta Cambiar estado ni Número", () => {
    const hook = read("src/features/followup/hooks/useFollowupLeadActions.ts");
    assert.match(hook, /leadWorkflowClient\.performLeadAction/);
    const screen = read("src/features/followup/components/LeadActionQueue.tsx");
    for (const action of ["request_follow_up", "send_to_my_tray", "assign_follow_up"]) {
        assert.ok(screen.includes(action) || read("src/features/followup/components/FollowupRowActions.tsx").includes(action) || read("src/features/followup/model/followupActionsModel.ts").includes(action), action);
    }
    assert.ok(!/Cambiar estado/.test(screen), "LeadActionQueue ya no tiene «Cambiar estado»");
    assert.ok(!/schedule_human_appointment|confirm_operation|change_followup_status/.test(screen), "los botones directos viejos se quitaron");
    assert.ok(!/applyLeadWorkflowUpdate\(\{/.test(screen), "ninguna etiqueta se cambia desde el navegador");
    const table = read("src/features/followup/components/FollowupQueueTable.tsx");
    assert.ok(!/Cambiar estado|N\\u00famero|Número/.test(table));
    assert.match(table, /campaignOf\(lead\.id\)/);
});

test("el asesor no ve el desplegable de responsable de la venta", () => {
    const dialog = read("src/features/followup/components/FollowupActionDialogs.tsx");
    assert.match(dialog, /\{isLeadAdmin && \(\s*<div className="space-y-2">\s*<Label>\s*Responsable/);
});

test("el responsable de los formularios es un desplegable, no un campo de texto", () => {
    const field = read("src/features/followup/components/WorkflowField.tsx");
    assert.match(field, /isResponsibleField\(field\)/);
    assert.match(field, /ResponsableSelect/);
    assert.match(field, /useOrganizationMembers/);
});

test("los fallbacks de Citas Agendadas coinciden con el estándar", () => {
    for (const file of ["src/features/dashboard/hooks/useDashboardData.ts", "src/features/reporting/model/reportWorkbookBuilders.ts"]) {
        const source = read(file);
        assert.ok(!/humanSalesQueueTags \|\| \[["']cita_agendada["'], ["']cita_agendada_humano["']\]/.test(source), `${file} conserva el fallback viejo`);
    }
});
