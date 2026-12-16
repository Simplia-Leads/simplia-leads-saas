/**
 * Bandejas y aprobaciones, fase 4 (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5). Lo que protege esta prueba:
 *   1. Las reglas puras tienen UNA copia en el navegador y otra en Deno, idénticas salvo la ruta del import.
 *   2. Quién va directo y quién a aprobación, por bandeja (la tabla de §5), sin que un asesor toque lo ajeno.
 *   3. Cada acción escribe UNA etiqueta de la política, el espejo `en_historial`, apaga «Seguimiento manual» al
 *      pasar al Historial y resuelve la conversación solo con cita humana, venta exitosa o venta perdida (P-2).
 *   4. Una solicitud se revalida al aprobarla: si el lead cambió, queda «Ya no aplica».
 *   5. Un administrador que actúa sobre el lead de un asesor cuenta para ese asesor (`decideLeadActorForLead`).
 *   6. El parche de la fila de `cw.conversations_current_v2` toca cada fuente que el lead ya traía.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const rules = jiti("../../supabase/functions/_shared/lead-workflow-rules.ts");
const webRules = jiti("../../src/domain/lead/leadWorkflowRules.ts");
const { POLICY_LABELS } = jiti("../../supabase/functions/_shared/label-policy.ts");
const actor = jiti("../../supabase/functions/_shared/lead-actor.ts");
const chatwoot = jiti("../../supabase/functions/_shared/lead-workflow-chatwoot.ts");

const test = async (name, fn) => {
    try {
        await fn();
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
const admin = { userId: ADMIN, isLeadAdmin: true, isAdvisor: false };
const advisor = { userId: ADVISOR, isLeadAdmin: false, isAdvisor: true };
const nobody = { userId: OTHER, isLeadAdmin: false, isAdvisor: false };

const at = (inbox, extra = {}) => {
    switch (inbox) {
        case "listado": return { labels: ["interesado"], enHistorial: false, ownerUserId: null, historyOpen: false, historyExitLabel: null, ...extra };
        case "lpa": return { labels: ["gestion_humana"], enHistorial: false, ownerUserId: ADVISOR, historyOpen: false, historyExitLabel: null, ...extra };
        case "cola": return { labels: ["seguimiento_humano"], enHistorial: false, ownerUserId: null, historyOpen: false, historyExitLabel: null, ...extra };
        case "citas": return { labels: ["cita_agendada"], enHistorial: false, ownerUserId: null, historyOpen: false, historyExitLabel: null, ...extra };
        case "cita_humana": return { labels: ["cita_agendada_humano"], enHistorial: true, ownerUserId: ADVISOR, historyOpen: true, historyExitLabel: "cita_agendada_humano", ...extra };
        case "historial_info": return { labels: ["interesado"], enHistorial: true, ownerUserId: ADVISOR, historyOpen: true, historyExitLabel: "interesado", ...extra };
        default: throw new Error(inbox);
    }
};
const route = (action, caller, inbox, extra) => rules.decideLeadWorkflowRoute(action, caller, at(inbox, extra));

await test("la copia del navegador es idéntica a la de Deno (salvo la ruta del import)", () => {
    const norm = (file, importPath) => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n").replace(importPath, "<label-policy>");
    const deno = norm(path.join(root, "supabase/functions/_shared/lead-workflow-rules.ts"), '"./label-policy.ts"');
    const web = norm(path.join(root, "src/domain/lead/leadWorkflowRules.ts"), '"./labelPolicy.ts"');
    assert.equal(web, deno);
    assert.ok(deno.includes("<label-policy>"), "el import de la política existe en las dos");
});

await test("los administradores de leads son dueño, administrador del negocio y administrador del asistente", () => {
    assert.deepEqual([...rules.LEAD_ADMIN_ROLES], ["company_owner", "company_admin", "project_admin"]);
    assert.equal(rules.isLeadAdminRole("company_owner"), true);
    assert.equal(rules.isLeadAdminRole("marketing"), false);
    assert.equal(rules.isLeadAdminRole("viewer"), false);
    assert.equal(rules.isLeadAdminRole(null), false);
});

await test("Leads por atender: el administrador va directo; el dueño pide; otro asesor no puede", () => {
    for (const action of ["send_to_listado", "send_to_advisor"]) {
        assert.deepEqual(route(action, admin, "lpa"), { kind: "direct" });
        assert.deepEqual(route(action, advisor, "lpa"), { kind: "approval", type: action });
        assert.equal(route(action, { ...advisor, userId: OTHER }, "lpa").kind, "denied");
    }
    assert.deepEqual(route("resolve", advisor, "lpa"), { kind: "direct" });
    assert.deepEqual(route("resolve", admin, "lpa"), { kind: "direct" });
    const foreign = route("resolve", { ...advisor, userId: OTHER }, "lpa");
    assert.equal(foreign.kind, "denied");
    assert.equal(foreign.status, 403);
});

await test("Listado: el administrador asigna; el asesor pide el lead (no lo toma)", () => {
    assert.deepEqual(route("assign_from_listado", admin, "listado"), { kind: "direct" });
    assert.equal(route("assign_from_listado", advisor, "listado").kind, "denied");
    assert.deepEqual(route("request_lead", admin, "listado"), { kind: "direct" });
    assert.deepEqual(route("request_lead", advisor, "listado"), { kind: "approval", type: "listado_request" });
});

await test("Historial: cita humana se envía, se pide o pasa a venta; la demás solo regresa", () => {
    assert.deepEqual(route("send_to_advisor", advisor, "cita_humana"), { kind: "approval", type: "history_send_to_advisor" });
    assert.deepEqual(route("send_to_advisor", admin, "cita_humana"), { kind: "direct" });
    assert.deepEqual(route("request_lead", { ...advisor, userId: OTHER }, "cita_humana"), { kind: "approval", type: "history_request" });
    assert.equal(route("request_lead", advisor, "cita_humana").kind, "denied", "ya es suyo");
    assert.deepEqual(route("register_sale", advisor, "cita_humana"), { kind: "direct" });
    assert.deepEqual(route("mark_sale_lost", advisor, "cita_humana"), { kind: "direct" });
    assert.equal(route("register_sale", { ...advisor, userId: OTHER }, "cita_humana").kind, "denied");
    // Una salida que no es cita humana: ni se pide, ni se envía, ni pasa a venta.
    for (const action of ["send_to_advisor", "request_lead", "register_sale", "mark_sale_lost"]) {
        const decision = route(action, admin, "historial_info");
        assert.equal(decision.kind, "denied", action);
        assert.equal(decision.status, 409, action);
    }
    assert.deepEqual(route("return_to_attend", advisor, "historial_info"), { kind: "direct" });
    assert.deepEqual(route("return_to_attend", admin, "historial_info"), { kind: "direct" });
    assert.equal(route("return_to_attend", { ...advisor, userId: OTHER }, "historial_info").kind, "denied");
});

await test("Citas Agendadas: el asesor pide venta ganada o perdida; el administrador las registra", () => {
    assert.deepEqual(route("register_sale", admin, "citas"), { kind: "direct" });
    assert.deepEqual(route("register_sale", advisor, "citas"), { kind: "approval", type: "sale_won" });
    assert.deepEqual(route("mark_sale_lost", advisor, "citas"), { kind: "approval", type: "sale_lost" });
});

await test("Cola de Trabajo: el asesor pide el lead; asignar y mandar a una bandeja es del administrador", () => {
    assert.deepEqual(route("request_follow_up", advisor, "cola"), { kind: "approval", type: "follow_up_request" });
    assert.deepEqual(route("request_follow_up", admin, "cola"), { kind: "direct" });
    assert.deepEqual(route("assign_follow_up", admin, "cola"), { kind: "direct" });
    assert.equal(route("assign_follow_up", advisor, "cola").kind, "denied");
    assert.equal(route("send_to_my_tray", advisor, "cola").kind, "denied");
});

await test("una acción en la bandeja equivocada es un 409 y sin rol no se puede nada (403)", () => {
    const wrong = route("send_to_listado", admin, "listado");
    assert.equal(wrong.kind, "denied");
    assert.equal(wrong.status, 409);
    assert.equal(route("resolve", nobody, "lpa").status, 403);
    for (const action of rules.LEAD_WORKFLOW_ACTIONS) {
        assert.equal(rules.decideLeadWorkflowRoute(action, nobody, at("lpa")).kind, "denied", action);
    }
});

await test("cada acción de la tabla tiene una decisión en cada bandeja (sin excepciones sin cubrir)", () => {
    for (const action of rules.LEAD_WORKFLOW_ACTIONS) {
        for (const inbox of ["listado", "lpa", "cola", "citas", "cita_humana", "historial_info"]) {
            for (const caller of [admin, advisor]) {
                const decision = rules.decideLeadWorkflowRoute(action, caller, at(inbox));
                assert.ok(["direct", "approval", "denied"].includes(decision.kind), `${action}/${inbox}`);
            }
        }
    }
});

await test("las categorías de aprobación cubren todos los tipos y sus etiquetas están en español", () => {
    for (const type of rules.APPROVAL_TYPES) {
        const category = rules.APPROVAL_CATEGORY_OF_TYPE[type];
        assert.ok(rules.APPROVAL_CATEGORIES.includes(category), type);
        assert.ok(rules.approvalTypesOfCategory(category).includes(type), type);
        assert.match(rules.approvalTypeLabel(type), /\S/);
    }
    for (const category of rules.APPROVAL_CATEGORIES) assert.match(rules.approvalCategoryLabel(category), /\S/);
    // Toda solicitud que se aprueba desde aquí tiene la acción que la ejecuta.
    for (const type of ["listado_request", "send_to_listado", "send_to_advisor", "follow_up_request", "history_send_to_advisor", "history_request", "sale_won", "sale_lost"]) {
        assert.ok(rules.ACTION_OF_APPROVAL[type], type);
    }
});

await test("solo cita humana, venta exitosa y venta perdida resuelven la conversación (P-2)", () => {
    for (const label of ["cita_agendada_humano", "venta_exitosa", "venta_perdida"]) assert.equal(rules.resolvesConversation(label), true);
    for (const label of ["interesado", "solicita_informacion", "desinteresado", "gestion_humana", null]) assert.equal(rules.resolvesConversation(label), false);
    // Si el lead escribe otra vez: lo resuelto nace de nuevo; lo demás vuelve a Leads por atender.
    assert.equal(rules.newMessageBehavior("cita_agendada_humano"), "duplicate");
    assert.equal(rules.newMessageBehavior("venta_exitosa"), "duplicate");
    assert.equal(rules.newMessageBehavior("venta_perdida"), "duplicate");
    assert.equal(rules.newMessageBehavior("interesado"), "return_to_attend");
    assert.equal(rules.newMessageBehavior("solicita_informacion"), "return_to_attend");
});

await test("Enviar al Listado: etiqueta única, cierra la asignación, suelta el traspaso y apaga el Seguimiento manual", () => {
    const plan = rules.planLeadEffect("send_to_listado", { creditedUserId: ADVISOR, fromHistory: false });
    assert.equal(plan.label, "solicita_informacion");
    assert.equal(plan.enHistorial, false);
    assert.equal(plan.agenteOff, true);
    assert.equal(plan.releaseHandoff, true);
    assert.deepEqual(plan.assignment, { kind: "close" });
    assert.equal(plan.history.kind, "none");
});

await test("Enviar o asignar: gestion_humana al destino; desde el Historial regresa la entrada y reabre la conversación", () => {
    const live = rules.planLeadEffect("send_to_advisor", { targetUserId: OTHER, creditedUserId: ADMIN, fromHistory: false });
    assert.equal(live.label, "gestion_humana");
    assert.deepEqual(live.assignment, { kind: "assign", userId: OTHER, assignedBy: "admin" });
    assert.equal(live.conversation, "keep");
    assert.equal(live.history.kind, "none");
    const fromHistory = rules.planLeadEffect("send_to_advisor", { targetUserId: OTHER, creditedUserId: ADMIN, fromHistory: true });
    assert.equal(fromHistory.conversation, "reopen");
    assert.deepEqual(fromHistory.history, { kind: "return" });
    // Sin destino explícito, quien lo pide se lo queda.
    const own = rules.planLeadEffect("request_lead", { creditedUserId: ADVISOR, fromHistory: false });
    assert.deepEqual(own.assignment, { kind: "assign", userId: ADVISOR, assignedBy: "admin" });
});

await test("Resuelto: una cita humana resuelve la conversación y lleva fecha, hora y responsable; las otras no", () => {
    const cita = rules.planLeadEffect("resolve", {
        resolveLabel: "cita_agendada_humano", creditedUserId: ADVISOR, fromHistory: false,
        eventDate: "2026-12-20", eventTime: "15:30", responsibleName: "Asesor Uno",
    });
    assert.equal(cita.label, "cita_agendada_humano");
    assert.equal(cita.enHistorial, true);
    assert.equal(cita.agenteOff, true);
    assert.equal(cita.conversation, "resolve");
    assert.deepEqual(cita.assignment, { kind: "close" });
    assert.deepEqual(cita.attributes, { fecha_visita: "2026-12-20", hora_visita: "15:30", responsable: "Asesor Uno" });
    assert.equal(cita.history.kind, "open");
    assert.equal(cita.history.origin, "resolved");
    assert.equal(cita.history.exitLabel, "cita_agendada_humano");
    assert.equal(cita.history.ownerUserId, ADVISOR);

    for (const label of ["solicita_informacion", "interesado", "desinteresado"]) {
        const plan = rules.planLeadEffect("resolve", { resolveLabel: label, creditedUserId: ADVISOR, fromHistory: false, eventDate: "2026-12-20" });
        assert.equal(plan.label, label);
        assert.equal(plan.conversation, "keep", label);
        assert.equal(plan.enHistorial, true);
        assert.equal(plan.agenteOff, true);
        assert.deepEqual(plan.attributes, {}, "ni fecha ni hora fuera de una cita");
        assert.equal(plan.history.eventDate, null);
    }
});

await test("Registrar venta y venta perdida: etiqueta propia, conversación resuelta, entrada de Historial con su origen", () => {
    const won = rules.planLeadEffect("register_sale", { creditedUserId: ADVISOR, fromHistory: true, amount: 1250.5, eventDate: "2026-12-21", responsibleName: "Asesor Uno", historyOwnerUserId: ADVISOR });
    assert.equal(won.label, "venta_exitosa");
    assert.equal(won.conversation, "resolve");
    assert.equal(won.history.origin, "sale");
    assert.equal(won.history.amount, 1250.5);
    assert.deepEqual(won.attributes, { monto_operacion: "1250.5", fecha_monto_operacion: "2026-12-21", responsable: "Asesor Uno" });
    const lost = rules.planLeadEffect("mark_sale_lost", { creditedUserId: ADVISOR, fromHistory: true });
    assert.equal(lost.label, "venta_perdida");
    assert.equal(lost.conversation, "resolve");
    assert.equal(lost.history.origin, "lost");
    assert.equal(lost.history.amount, null);
});

await test("Regresar a Leads por atender: al dueño con `transfer`; sin dueño, la escalera automática", () => {
    const toOwner = rules.planLeadEffect("return_to_attend", { creditedUserId: ADMIN, fromHistory: true, historyOwnerUserId: ADVISOR });
    assert.equal(toOwner.label, "gestion_humana");
    assert.equal(toOwner.enHistorial, false);
    assert.equal(toOwner.conversation, "reopen");
    assert.deepEqual(toOwner.assignment, { kind: "assign", userId: ADVISOR, assignedBy: "transfer" });
    assert.deepEqual(toOwner.history, { kind: "return" });
    assert.deepEqual(
        rules.planLeadEffect("return_to_attend", { creditedUserId: ADMIN, fromHistory: true }).assignment,
        { kind: "assign_auto" },
    );
});

await test("todo plan deja UNA etiqueta de la política y las del negocio se conservan detrás", () => {
    for (const action of rules.LEAD_WORKFLOW_ACTIONS) {
        const plan = rules.planLeadEffect(action, { creditedUserId: ADVISOR, fromHistory: false, resolveLabel: "interesado" });
        const labels = rules.withExplicitLabel(["gestion_humana", "interesado", "vip", "region_norte"], plan.label);
        assert.equal(labels[0], plan.label, action);
        assert.deepEqual(labels.slice(1), ["vip", "region_norte"], action);
        assert.equal(labels.filter((label) => POLICY_LABELS.includes(label)).length, 1, action);
    }
});

await test("el espejo de los datos migrados refleja la etiqueta de salida sin tocar asignación ni entrada", () => {
    const mirror = rules.planHistoryMirror("venta_exitosa");
    assert.equal(mirror.label, "venta_exitosa");
    assert.equal(mirror.enHistorial, true);
    assert.equal(mirror.agenteOff, true);
    assert.equal(mirror.conversation, "resolve");
    assert.deepEqual(mirror.assignment, { kind: "keep" });
    assert.deepEqual(mirror.history, { kind: "none" });
    assert.equal(rules.planHistoryMirror("solicita_informacion").conversation, "keep");
});

await test("validaciones: fecha real, hora real, monto positivo, cita con responsable", () => {
    assert.equal(rules.isValidIsoDate("2026-12-20"), true);
    assert.equal(rules.isValidIsoDate("2026-02-30"), false);
    assert.equal(rules.isValidIsoDate("20/12/2026"), false);
    assert.equal(rules.isValidTime("09:05"), true);
    assert.equal(rules.isValidTime("24:00"), false);
    assert.equal(rules.parseSaleAmount("1200,50"), 1200.5);
    assert.equal(rules.parseSaleAmount(0), null);
    assert.equal(rules.parseSaleAmount(-5), null);
    assert.equal(rules.parseSaleAmount("abc"), null);
    assert.equal(rules.validateSaleInput({ amount: 100, eventDate: "2026-12-20" }), null);
    assert.match(rules.validateSaleInput({ amount: null, eventDate: "2026-12-20" }), /monto/);
    assert.match(rules.validateSaleInput({ amount: 100, eventDate: "mañana" }), /fecha/);
    assert.match(rules.validateResolveInput({ label: "desconocida" }), /Elige/);
    assert.equal(rules.validateResolveInput({ label: "interesado" }), null);
    assert.match(rules.validateResolveInput({ label: "cita_agendada_humano" }), /fecha/);
    assert.match(rules.validateResolveInput({ label: "cita_agendada_humano", eventDate: "2026-12-20" }), /hora/);
    assert.match(rules.validateResolveInput({ label: "cita_agendada_humano", eventDate: "2026-12-20", eventTime: "10:00" }), /responsable/);
    assert.equal(rules.validateResolveInput({ label: "cita_agendada_humano", eventDate: "2026-12-20", eventTime: "10:00", responsibleUserId: ADVISOR }), null);
});

await test("una solicitud se revalida al aprobarla: el lead cambió de bandeja o de dueño, queda «Ya no aplica»", () => {
    const ctx = { requesterUserId: ADVISOR, ownerAtRequest: ADVISOR, targetIsActiveMember: true };
    assert.deepEqual(rules.revalidateApproval("send_to_listado", ctx, at("lpa")), { valid: true });
    const moved = rules.revalidateApproval("send_to_listado", ctx, at("listado"));
    assert.equal(moved.valid, false);
    assert.match(moved.reason, /Leads por atender/);
    const newOwner = rules.revalidateApproval("send_to_listado", ctx, at("lpa", { ownerUserId: OTHER }));
    assert.equal(newOwner.valid, false);
    assert.match(newOwner.reason, /otra persona/);
    assert.equal(rules.revalidateApproval("send_to_advisor", { ...ctx, targetIsActiveMember: false }, at("lpa")).valid, false);
    assert.equal(rules.revalidateApproval("listado_request", { ...ctx, ownerAtRequest: null }, at("listado")).valid, true);
    assert.equal(rules.revalidateApproval("listado_request", ctx, at("lpa")).valid, false);
    assert.equal(rules.revalidateApproval("history_request", ctx, at("cita_humana")).valid, true);
    assert.equal(rules.revalidateApproval("history_request", ctx, at("historial_info")).valid, false);
    assert.equal(rules.revalidateApproval("history_send_to_advisor", ctx, at("cita_humana")).valid, true);
    assert.equal(rules.revalidateApproval("follow_up_request", ctx, at("cola")).valid, true);
    assert.equal(rules.revalidateApproval("follow_up_request", ctx, at("lpa")).valid, false);
    assert.equal(rules.revalidateApproval("sale_won", ctx, at("citas")).valid, true);
    assert.equal(rules.revalidateApproval("sale_lost", ctx, at("cola")).valid, false);
    assert.equal(rules.canDecideApproval(admin), true);
    assert.equal(rules.canDecideApproval(advisor), false);
});

await test("a nombre de quién cuenta: un administrador sobre el lead de un asesor cuenta para el asesor", () => {
    const base = {
        realUserId: ADMIN, isPlatformAdmin: false, viewingAs: false, actingForHeader: null, actingForIsActiveMember: false,
        isLeadWrite: true, callerIsLeadAdmin: true, leadOwnerUserId: ADVISOR, leadOwnerIsActiveMember: true,
    };
    assert.deepEqual(actor.decideLeadActorForLead(base), { ok: true, actorUserId: ADMIN, creditedUserId: ADVISOR, onBehalfOfUserId: ADVISOR });
    // El dueño actuando sobre lo suyo: nadie actúa «a nombre de».
    assert.deepEqual(
        actor.decideLeadActorForLead({ ...base, realUserId: ADVISOR, callerIsLeadAdmin: true }),
        { ok: true, actorUserId: ADVISOR, creditedUserId: ADVISOR, onBehalfOfUserId: null },
    );
    // Un asesor sobre lo suyo cuenta para sí mismo.
    assert.deepEqual(
        actor.decideLeadActorForLead({ ...base, realUserId: ADVISOR, callerIsLeadAdmin: false }),
        { ok: true, actorUserId: ADVISOR, creditedUserId: ADVISOR, onBehalfOfUserId: null },
    );
    // Simplia en view-as sobre un lead con dueño actúa como el dueño, sin elegir miembro.
    const simplia = actor.decideLeadActorForLead({ ...base, realUserId: OTHER, isPlatformAdmin: true, viewingAs: true });
    assert.equal(simplia.ok, true);
    assert.equal(simplia.creditedUserId, ADVISOR);
    // Sin dueño, Simplia tiene que elegir miembro (409), y con encabezado lo elige.
    const noOwner = { ...base, realUserId: OTHER, isPlatformAdmin: true, viewingAs: true, leadOwnerUserId: null };
    assert.equal(actor.decideLeadActorForLead(noOwner).status, 409);
    const chosen = actor.decideLeadActorForLead({ ...noOwner, actingForHeader: ADVISOR, actingForIsActiveMember: true });
    assert.deepEqual(chosen, { ok: true, actorUserId: OTHER, creditedUserId: ADVISOR, onBehalfOfUserId: ADVISOR });
    // Un dueño que ya no está activo cae en la regla de siempre.
    assert.equal(actor.decideLeadActorForLead({ ...noOwner, leadOwnerUserId: ADVISOR, leadOwnerIsActiveMember: false }).status, 409);
    // El encabezado de quien no es Simplia es un 403.
    const forged = actor.decideLeadActorForLead({ ...base, actingForHeader: ADVISOR });
    assert.equal(forged.ok, false);
    assert.equal(forged.status, 403);
});

await test("el parche de la fila parcha cada fuente que el lead ya traía y ninguna que no", () => {
    const row = {
        labels: ["gestion_humana"],
        custom_attributes: { agente: true, producto: "A" },
        contact_custom_attributes: { agente: true },
        conversation_custom_attributes: { en_historial: false },
        meta: { sender: { custom_attributes: { agente: true, otro: 1 } }, canal: "x" },
    };
    const update = chatwoot.buildSnapshotUpdate(row, {
        labels: ["venta_exitosa"],
        conversation: { en_historial: true },
        contact: { agente: false },
    });
    assert.deepEqual(update.labels, ["venta_exitosa"]);
    assert.deepEqual(update.custom_attributes, { agente: false, producto: "A", en_historial: true });
    assert.deepEqual(update.contact_custom_attributes, { agente: false });
    assert.deepEqual(update.conversation_custom_attributes, { en_historial: true });
    assert.deepEqual(update.meta.sender.custom_attributes, { agente: false, otro: 1 });
    assert.equal(update.meta.canal, "x");
    assert.equal(update.agente, false);
    // Una fila sin copias por fuente no las inventa.
    const bare = chatwoot.buildSnapshotUpdate({ labels: [], custom_attributes: null }, { labels: ["interesado"], conversation: {}, contact: {} });
    assert.deepEqual(Object.keys(bare).sort(), ["custom_attributes", "labels"]);
    assert.equal(webRules.LEAD_WORKFLOW_ACTIONS.length, rules.LEAD_WORKFLOW_ACTIONS.length);
});
