// Reglas de las bandejas y las aprobaciones (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5-§6, decisiones P-1 a P-3).
// Copia EXACTA en src/domain/lead/leadWorkflowRules.ts, salvo el nombre del archivo de la política que importa
// (leadWorkflowRules.test.mjs las compara). Cambia las dos juntas.
//
// Todo aquí es puro y sin red: decide QUIÉN va directo y QUIÉN a aprobación, qué etiqueta queda, qué se escribe en
// el Historial, y si una solicitud sigue aplicando cuando un administrador la revisa. La Edge Function
// `lead-workflow-api` solo lee el estado del lead, llama a estas funciones y ejecuta el plan.
import { dominantLabel, inboxForLabels, POLICY_LABELS, type LeadInbox } from "./label-policy.ts";

/** Administrador de leads: Propietario, Administrador y Administrador de proyecto (más Simplia en view-as). */
export const LEAD_ADMIN_ROLES = ["company_owner", "company_admin", "project_admin"] as const;

export const isLeadAdminRole = (role: unknown): boolean =>
    typeof role === "string" && (LEAD_ADMIN_ROLES as readonly string[]).includes(role);

// --- Acciones ------------------------------------------------------------------------------------------

export const LEAD_WORKFLOW_ACTIONS = [
    "send_to_listado",
    "send_to_advisor",
    "assign_from_listado",
    "request_lead",
    "resolve",
    "return_to_attend",
    "register_sale",
    "mark_sale_lost",
    "request_follow_up",
    "assign_follow_up",
    "send_to_my_tray",
] as const;

export type LeadWorkflowAction = typeof LEAD_WORKFLOW_ACTIONS[number];

export const isLeadWorkflowAction = (value: unknown): value is LeadWorkflowAction =>
    typeof value === "string" && (LEAD_WORKFLOW_ACTIONS as readonly string[]).includes(value);

/** Las etiquetas con las que una persona cierra un lead en «Resuelto». */
export const RESOLVE_LABELS = ["solicita_informacion", "interesado", "desinteresado", "cita_agendada_humano"] as const;
export type ResolveLabel = typeof RESOLVE_LABELS[number];

/**
 * Las que RESUELVEN la conversación en Chatwoot (P-2). Si el lead vuelve a escribir, Chatwoot abre otra
 * conversación (el «lead extra»): ninguna bandeja lo reabre. Con las demás, la conversación sigue abierta y el
 * lead regresa a «Leads por atender» del mismo asesor.
 */
export const RESOLVING_LABELS = ["cita_agendada_humano", "venta_exitosa", "venta_perdida"] as const;

export const resolvesConversation = (label: unknown): boolean =>
    typeof label === "string" && (RESOLVING_LABELS as readonly string[]).includes(label);

/**
 * Qué pasa cuando el lead de un Historial vuelve a escribir (docs/operacion/BANDEJAS_Y_APROBACIONES.md §6):
 *   - `duplicate`: salió con cita humana, venta exitosa o venta perdida. NO se reabre (sus KPI no se tocan): la
 *     conversación está resuelta y Chatwoot abre otra, el «lead extra», que empieza en el Listado.
 *   - `return_to_listado`: salió con otra etiqueta y una persona lo inscribió en el seguimiento automático, que sigue
 *     vigente. Responde gracias a ese recordatorio: vuelve al Listado y el asistente lo retoma.
 *   - `return_to_attend`: cualquier otro caso. Regresa a «Leads por atender» de su asesor con `gestion_humana`.
 */
export type NewMessageBehavior = "duplicate" | "return_to_listado" | "return_to_attend";

/** `followupEnrolled`: el lead tiene una inscripción vigente en el seguimiento automático. */
export const newMessageBehavior = (exitLabel: unknown, followupEnrolled = false): NewMessageBehavior => {
    if (resolvesConversation(exitLabel)) return "duplicate";
    return followupEnrolled ? "return_to_listado" : "return_to_attend";
};

/** Con estas etiquetas de salida se puede inscribir un lead del Historial en el seguimiento automático. */
export const FOLLOWUP_ENROLLABLE_LABELS = ["solicita_informacion", "interesado"] as const;

export const isFollowupEnrollableLabel = (label: unknown): boolean =>
    typeof label === "string" && (FOLLOWUP_ENROLLABLE_LABELS as readonly string[]).includes(label);

export type HistoryOrigin = "resolved" | "sale" | "lost" | "migration" | "sent_to_history";

// --- Aprobaciones --------------------------------------------------------------------------------------

export const APPROVAL_TYPES = [
    "listado_request",
    "send_to_listado",
    "send_to_advisor",
    "follow_up_request",
    "history_send_to_advisor",
    "history_request",
    "sale_won",
    "sale_lost",
    "manual_sale",
    "import_leads",
    "availability",
] as const;
export type ApprovalType = typeof APPROVAL_TYPES[number];

export type ApprovalStatus = "pending" | "approved" | "rejected" | "obsolete";

/** Una pestaña del módulo «Aprobaciones». */
export const APPROVAL_CATEGORIES = [
    "listado",
    "leads_por_atender",
    "historial",
    "cola",
    "citas_agendadas",
    "venta_manual",
    "importar_leads",
    "disponibilidad",
] as const;
export type ApprovalCategory = typeof APPROVAL_CATEGORIES[number];

export const APPROVAL_CATEGORY_OF_TYPE: Record<ApprovalType, ApprovalCategory> = {
    listado_request: "listado",
    send_to_listado: "leads_por_atender",
    send_to_advisor: "leads_por_atender",
    follow_up_request: "cola",
    history_send_to_advisor: "historial",
    history_request: "historial",
    sale_won: "citas_agendadas",
    sale_lost: "citas_agendadas",
    manual_sale: "venta_manual",
    import_leads: "importar_leads",
    availability: "disponibilidad",
};

export const approvalCategoryLabel = (category: ApprovalCategory): string => {
    switch (category) {
        case "listado": return "Listado";
        case "leads_por_atender": return "Leads por atender";
        case "historial": return "Historial";
        case "cola": return "Cola de Trabajo";
        case "citas_agendadas": return "Citas Agendadas";
        case "venta_manual": return "Venta manual";
        case "importar_leads": return "Importar leads";
        case "disponibilidad": return "Disponibilidad";
    }
};

export const approvalTypeLabel = (type: ApprovalType): string => {
    switch (type) {
        case "listado_request": return "Pide un lead del Listado";
        case "send_to_listado": return "Quiere enviar un lead al Listado";
        case "send_to_advisor": return "Quiere enviar un lead a otro asesor";
        case "follow_up_request": return "Pide el seguimiento de un lead de la Cola";
        case "history_send_to_advisor": return "Quiere enviar una cita del Historial a otro asesor";
        case "history_request": return "Pide un lead del Historial";
        case "sale_won": return "Registra una venta exitosa";
        case "sale_lost": return "Registra una venta perdida";
        case "manual_sale": return "Registra una venta manual";
        case "import_leads": return "Quiere importar leads";
        case "availability": return "Quiere dejar de recibir leads";
    }
};

export const isApprovalType = (value: unknown): value is ApprovalType =>
    typeof value === "string" && (APPROVAL_TYPES as readonly string[]).includes(value);

export const isApprovalCategory = (value: unknown): value is ApprovalCategory =>
    typeof value === "string" && (APPROVAL_CATEGORIES as readonly string[]).includes(value);

/** Los tipos de una categoría, para filtrar la lista de una pestaña. */
export const approvalTypesOfCategory = (category: ApprovalCategory): ApprovalType[] =>
    APPROVAL_TYPES.filter((type) => APPROVAL_CATEGORY_OF_TYPE[type] === category);

// --- Dónde está un lead --------------------------------------------------------------------------------

export interface LeadWorkflowSnapshot {
    /** Etiquetas VIVAS de Chatwoot. */
    labels: readonly string[];
    enHistorial: boolean;
    /** Dueño: el asesor de la asignación abierta o, en el Historial, el de la entrada abierta. */
    ownerUserId: string | null;
    /** Hay una entrada abierta en `lead_history_entries`. */
    historyOpen: boolean;
    historyExitLabel: string | null;
}

export const leadInbox = (snapshot: LeadWorkflowSnapshot): LeadInbox =>
    snapshot.historyOpen ? "historial" : inboxForLabels(snapshot.labels, snapshot.enHistorial);

/** La etiqueta con la que un lead del Historial salió: la de la entrada o, sin ella, la viva. */
export const historyExitLabelOf = (snapshot: LeadWorkflowSnapshot): string | null =>
    snapshot.historyExitLabel ?? dominantLabel(snapshot.labels);

export interface LeadWorkflowCaller {
    userId: string;
    /** Administrador de leads, o Simplia en view-as. */
    isLeadAdmin: boolean;
    /** Asesor: rol `operator` o con productos. */
    isAdvisor: boolean;
}

export type RouteDecision =
    | { kind: "direct" }
    | { kind: "approval"; type: ApprovalType }
    | { kind: "denied"; status: 403 | 409; error: string };

const deny = (status: 403 | 409, error: string): RouteDecision => ({ kind: "denied", status, error });
const DIRECT: RouteDecision = { kind: "direct" };
const WHERE: Record<LeadInbox, string> = {
    listado: "el Listado",
    leads_por_atender: "Leads por atender",
    cola: "la Cola de Trabajo",
    citas_agendadas: "Citas Agendadas",
    historial: "el Historial",
};
const wrongPlace = (inbox: LeadInbox, needed: string) =>
    deny(409, `Ese lead está en ${WHERE[inbox]}, y esta acción es de ${needed}.`);
const NOT_YOURS = "Ese lead lo atiende otra persona.";
const ADMIN_ONLY = "Solo un administrador puede hacer esto.";

/**
 * Quién va directo y quién a aprobación (P-1 a P-3 y §5). Un administrador decide solo. Un asesor lo hace directo
 * solo cuando el lead es suyo y la acción es de su bandeja («Resuelto», «Regresar», «Registrar venta» desde el
 * Historial); el resto lo pide.
 */
export const decideLeadWorkflowRoute = (
    action: LeadWorkflowAction,
    caller: LeadWorkflowCaller,
    snapshot: LeadWorkflowSnapshot,
): RouteDecision => {
    if (!caller.isLeadAdmin && !caller.isAdvisor) return deny(403, "Tu rol no puede gestionar leads.");
    const inbox = leadInbox(snapshot);
    const isOwner = Boolean(snapshot.ownerUserId) && snapshot.ownerUserId === caller.userId;
    const exitLabel = inbox === "historial" ? historyExitLabelOf(snapshot) : null;
    const humanAppointmentInHistory = inbox === "historial" && exitLabel === "cita_agendada_humano";

    switch (action) {
        case "send_to_listado":
            if (inbox !== "leads_por_atender") return wrongPlace(inbox, "Leads por atender");
            if (caller.isLeadAdmin) return DIRECT;
            return isOwner ? { kind: "approval", type: "send_to_listado" } : deny(403, NOT_YOURS);

        case "send_to_advisor":
            if (inbox === "leads_por_atender") {
                if (caller.isLeadAdmin) return DIRECT;
                return isOwner ? { kind: "approval", type: "send_to_advisor" } : deny(403, NOT_YOURS);
            }
            if (humanAppointmentInHistory) {
                if (caller.isLeadAdmin) return DIRECT;
                return isOwner ? { kind: "approval", type: "history_send_to_advisor" } : deny(403, NOT_YOURS);
            }
            if (inbox === "historial") return deny(409, "Del Historial solo se puede enviar a otro asesor una cita agendada por una persona.");
            return wrongPlace(inbox, "Leads por atender");

        case "assign_from_listado":
            if (inbox !== "listado") return wrongPlace(inbox, "el Listado");
            return caller.isLeadAdmin ? DIRECT : deny(403, "Un asesor pide el lead: un administrador lo asigna.");

        case "request_lead":
            if (inbox === "listado") {
                return caller.isLeadAdmin ? DIRECT : { kind: "approval", type: "listado_request" };
            }
            if (humanAppointmentInHistory) {
                if (caller.isLeadAdmin) return DIRECT;
                return isOwner ? deny(409, "Ese lead ya es tuyo.") : { kind: "approval", type: "history_request" };
            }
            if (inbox === "historial") return deny(409, "Del Historial solo se puede pedir una cita agendada por una persona.");
            return wrongPlace(inbox, "el Listado o el Historial");

        case "resolve":
            if (inbox !== "leads_por_atender") return wrongPlace(inbox, "Leads por atender");
            return caller.isLeadAdmin || isOwner ? DIRECT : deny(403, NOT_YOURS);

        case "return_to_attend":
            if (inbox !== "historial") return wrongPlace(inbox, "el Historial");
            return caller.isLeadAdmin || isOwner ? DIRECT : deny(403, NOT_YOURS);

        case "register_sale":
            if (humanAppointmentInHistory) return caller.isLeadAdmin || isOwner ? DIRECT : deny(403, NOT_YOURS);
            if (inbox === "citas_agendadas") return caller.isLeadAdmin ? DIRECT : { kind: "approval", type: "sale_won" };
            if (inbox === "historial") return deny(409, "Solo una cita agendada por una persona pasa a venta desde el Historial.");
            return wrongPlace(inbox, "Citas Agendadas o del Historial");

        case "mark_sale_lost":
            if (humanAppointmentInHistory) return caller.isLeadAdmin || isOwner ? DIRECT : deny(403, NOT_YOURS);
            if (inbox === "citas_agendadas") return caller.isLeadAdmin ? DIRECT : { kind: "approval", type: "sale_lost" };
            if (inbox === "historial") return deny(409, "Solo una cita agendada por una persona pasa a venta perdida desde el Historial.");
            return wrongPlace(inbox, "Citas Agendadas o del Historial");

        case "request_follow_up":
            if (inbox !== "cola") return wrongPlace(inbox, "la Cola de Trabajo");
            return caller.isLeadAdmin ? DIRECT : { kind: "approval", type: "follow_up_request" };

        case "assign_follow_up":
        case "send_to_my_tray":
            if (inbox !== "cola") return wrongPlace(inbox, "la Cola de Trabajo");
            return caller.isLeadAdmin ? DIRECT : deny(403, ADMIN_ONLY);
    }
};

// --- Validaciones de lo que se escribe -----------------------------------------------------------------

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const isValidIsoDate = (value: unknown): value is string => {
    if (typeof value !== "string" || !DATE.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

export const isValidTime = (value: unknown): value is string => typeof value === "string" && TIME.test(value);

/** Un monto de venta: mayor que cero, finito y razonable. Devuelve `null` si no sirve. */
export const parseSaleAmount = (value: unknown): number | null => {
    const raw = typeof value === "string" ? value.trim().replace(",", ".") : value;
    const amount = typeof raw === "number" ? raw : typeof raw === "string" && /^\d{1,12}(\.\d{1,4})?$/.test(raw) ? Number(raw) : NaN;
    return Number.isFinite(amount) && amount > 0 && amount < 1e12 ? Math.round(amount * 100) / 100 : null;
};

export interface ResolveInput {
    label: unknown;
    eventDate?: unknown;
    eventTime?: unknown;
    /** Quien queda como responsable de la cita. */
    responsibleUserId?: unknown;
}

/** «Resuelto»: la etiqueta es una de las cuatro, y una cita agendada por una persona exige fecha, hora y responsable. */
export const validateResolveInput = (input: ResolveInput): string | null => {
    if (!(RESOLVE_LABELS as readonly unknown[]).includes(input.label)) {
        return "Elige cómo queda el lead: información solicitada, interesado, desinteresado o cita agendada.";
    }
    if (input.label === "cita_agendada_humano") {
        if (!isValidIsoDate(input.eventDate)) return "Falta la fecha de la cita (AAAA-MM-DD).";
        if (!isValidTime(input.eventTime)) return "Falta la hora de la cita (HH:MM).";
        if (typeof input.responsibleUserId !== "string" || !input.responsibleUserId.trim()) return "Falta el responsable de la cita.";
    }
    return null;
};

export interface SaleInput {
    amount: unknown;
    eventDate: unknown;
}

/** Una venta exitosa pide monto y fecha. */
export const validateSaleInput = (input: SaleInput): string | null => {
    if (parseSaleAmount(input.amount) === null) return "Falta el monto de la venta (un número mayor que cero).";
    if (!isValidIsoDate(input.eventDate)) return "Falta la fecha de la venta (AAAA-MM-DD).";
    return null;
};

// --- Plan de efectos -----------------------------------------------------------------------------------

export type AssignmentEffect =
    | { kind: "assign"; userId: string; assignedBy: "admin" | "transfer" }
    /** Reparte con la escalera de siempre y, sin asesores, cae en el administrador menos cargado. */
    | { kind: "assign_auto" }
    | { kind: "close" }
    | { kind: "keep" };

export type HistoryEffect =
    | {
        kind: "open";
        exitLabel: string;
        origin: HistoryOrigin;
        ownerUserId: string | null;
        amount: number | null;
        eventDate: string | null;
        eventTime: string | null;
    }
    | { kind: "return" }
    | { kind: "none" };

export interface LeadEffectPlan {
    /** La ÚNICA etiqueta de la política que queda (las del negocio se conservan detrás). */
    label: string;
    /** El espejo `en_historial` en Chatwoot. */
    enHistorial: boolean;
    /** «Seguimiento manual» (`agente`) se apaga: el asistente vuelve a responder, o el lead ya está cerrado. */
    agenteOff: boolean;
    conversation: "resolve" | "reopen" | "keep";
    /** Saca la solicitud de calificación del estado `handoff`. */
    releaseHandoff: boolean;
    assignment: AssignmentEffect;
    history: HistoryEffect;
    /** Atributos que se escriben junto con la etiqueta. Los valores del cliente nunca van aquí. */
    attributes: Record<string, string>;
}

export interface PlanParams {
    /** Asesor que recibe el lead (envío, asignación, regreso). */
    targetUserId?: string | null;
    /** Etiqueta elegida en «Resuelto». */
    resolveLabel?: string | null;
    amount?: number | null;
    eventDate?: string | null;
    eventTime?: string | null;
    /** Nombre del responsable de la cita o la venta, tal como se escribe en `responsable`. */
    responsibleName?: string | null;
    /** A quién se le cuenta lo que se cierra. */
    creditedUserId: string;
    /** El lead estaba en el Historial. */
    fromHistory: boolean;
    /** Dueño de la entrada de Historial que vuelve (para devolverle el lead). */
    historyOwnerUserId?: string | null;
}

const baseListed = (label: string): LeadEffectPlan => ({
    label,
    enHistorial: false,
    agenteOff: false,
    conversation: "keep",
    releaseHandoff: false,
    assignment: { kind: "keep" },
    history: { kind: "none" },
    attributes: {},
});

/**
 * Qué se escribe cuando una acción se aplica (directo o ya aprobada). Una etiqueta explícita por acción: las de una
 * persona no pasan por la política del asistente. Al pasar un lead al Historial se apaga «Seguimiento manual»; al
 * sacarlo, se reabre la conversación si estaba resuelta.
 */
export const planLeadEffect = (action: LeadWorkflowAction, params: PlanParams): LeadEffectPlan => {
    const fromHistory = params.fromHistory;
    const reopen: LeadEffectPlan["conversation"] = fromHistory ? "reopen" : "keep";
    switch (action) {
        case "send_to_listado":
            return {
                ...baseListed("solicita_informacion"),
                agenteOff: true,
                releaseHandoff: true,
                assignment: { kind: "close" },
            };

        case "send_to_advisor":
        case "assign_from_listado":
        case "assign_follow_up":
        case "send_to_my_tray":
        case "request_lead":
        case "request_follow_up": {
            const userId = params.targetUserId || params.creditedUserId;
            return {
                ...baseListed("gestion_humana"),
                conversation: reopen,
                assignment: { kind: "assign", userId, assignedBy: "admin" },
                history: fromHistory ? { kind: "return" } : { kind: "none" },
            };
        }

        case "resolve": {
            const label = params.resolveLabel ?? "solicita_informacion";
            const isAppointment = label === "cita_agendada_humano";
            return {
                label,
                enHistorial: true,
                agenteOff: true,
                conversation: resolvesConversation(label) ? "resolve" : "keep",
                releaseHandoff: false,
                assignment: { kind: "close" },
                history: {
                    kind: "open",
                    exitLabel: label,
                    origin: "resolved",
                    ownerUserId: params.creditedUserId,
                    amount: null,
                    eventDate: isAppointment ? params.eventDate ?? null : null,
                    eventTime: isAppointment ? params.eventTime ?? null : null,
                },
                attributes: isAppointment
                    ? {
                        ...(params.eventDate ? { fecha_visita: params.eventDate } : {}),
                        ...(params.eventTime ? { hora_visita: params.eventTime } : {}),
                        ...(params.responsibleName ? { responsable: params.responsibleName } : {}),
                    }
                    : {},
            };
        }

        case "return_to_attend": {
            const userId = params.targetUserId || params.historyOwnerUserId || null;
            return {
                ...baseListed("gestion_humana"),
                conversation: "reopen",
                assignment: userId ? { kind: "assign", userId, assignedBy: "transfer" } : { kind: "assign_auto" },
                history: { kind: "return" },
            };
        }

        case "register_sale":
            return {
                label: "venta_exitosa",
                enHistorial: true,
                agenteOff: true,
                conversation: "resolve",
                releaseHandoff: false,
                assignment: { kind: "close" },
                history: {
                    kind: "open",
                    exitLabel: "venta_exitosa",
                    origin: "sale",
                    ownerUserId: params.historyOwnerUserId ?? params.creditedUserId,
                    amount: params.amount ?? null,
                    eventDate: params.eventDate ?? null,
                    eventTime: null,
                },
                attributes: {
                    ...(params.amount !== null && params.amount !== undefined ? { monto_operacion: String(params.amount) } : {}),
                    ...(params.eventDate ? { fecha_monto_operacion: params.eventDate } : {}),
                    ...(params.responsibleName ? { responsable: params.responsibleName } : {}),
                },
            };

        case "mark_sale_lost":
            return {
                label: "venta_perdida",
                enHistorial: true,
                agenteOff: true,
                conversation: "resolve",
                releaseHandoff: false,
                assignment: { kind: "close" },
                history: {
                    kind: "open",
                    exitLabel: "venta_perdida",
                    origin: "lost",
                    ownerUserId: params.historyOwnerUserId ?? params.creditedUserId,
                    amount: null,
                    eventDate: null,
                    eventTime: null,
                },
                attributes: params.responsibleName ? { responsable: params.responsibleName } : {},
            };
    }
};


/**
 * Refleja en Chatwoot una entrada de Historial que solo existe en la base (datos migrados): la etiqueta de salida,
 * `en_historial` y, si la salida resuelve la conversación, el estado. No toca la base ni la asignación.
 */
export const planHistoryMirror = (exitLabel: string): LeadEffectPlan => ({
    label: exitLabel,
    enHistorial: true,
    agenteOff: true,
    conversation: resolvesConversation(exitLabel) ? "resolve" : "keep",
    releaseHandoff: false,
    assignment: { kind: "keep" },
    history: { kind: "none" },
    attributes: {},
});

/**
 * Un lead del Historial, inscrito en el seguimiento automático, responde: vuelve al Listado con la etiqueta con la
 * que salió, la entrada del Historial se cierra, «Seguimiento manual» se apaga y la solicitud de calificación sale de
 * `handoff`, para que el asistente retome la conversación (docs/operacion/BANDEJAS_Y_APROBACIONES.md §6).
 */
export const planReturnToListado = (exitLabel: string): LeadEffectPlan => ({
    ...baseListed(exitLabel),
    agenteOff: true,
    releaseHandoff: true,
    history: { kind: "return" },
});

// --- Respuestas a una campaña de asesor -----------------------------------------------------------------

export type CampaignReplySkip = "in_history" | "advisor_already_owner" | "kept_owner" | "booked";

export type CampaignReplyRoute = { kind: "assign" } | { kind: "skip"; reason: CampaignReplySkip };

/**
 * Una campaña creada para un asesor: quien responde pasa a SUS «Leads por atender». Nunca le quita el lead a otro
 * asesor, no toca lo que ya está en el Historial (ahí rige §6: vuelve, o abre un lead extra) ni una cita que el
 * asistente ya agendó.
 */
export const decideCampaignReplyRoute = (snapshot: LeadWorkflowSnapshot, advisorUserId: string): CampaignReplyRoute => {
    const inbox = leadInbox(snapshot);
    if (inbox === "historial") return { kind: "skip", reason: "in_history" };
    if (inbox === "citas_agendadas") return { kind: "skip", reason: "booked" };
    if (inbox === "leads_por_atender" && snapshot.ownerUserId) {
        return { kind: "skip", reason: snapshot.ownerUserId === advisorUserId ? "advisor_already_owner" : "kept_owner" };
    }
    return { kind: "assign" };
};

/**
 * Lo que se escribe cuando la respuesta se asigna al asesor de la campaña: lo asigna un administrador (la campaña
 * la armó él), así que queda `assigned_by = 'admin'` y entra a «Leads por atender» como `gestion_humana`. Un lead
 * que ya estaba ahí sin dueño (`tiene_dudas`) conserva su etiqueta: pidió una persona y eso no se pierde.
 */
export const planCampaignReplyAssignment = (snapshot: LeadWorkflowSnapshot, advisorUserId: string): LeadEffectPlan => ({
    ...baseListed(leadInbox(snapshot) === "leads_por_atender" ? dominantLabel(snapshot.labels) ?? "gestion_humana" : "gestion_humana"),
    assignment: { kind: "assign", userId: advisorUserId, assignedBy: "admin" },
});

// --- Revalidar una solicitud al aprobarla --------------------------------------------------------------

export type Revalidation = { valid: true } | { valid: false; reason: string };

export interface RevalidationContext {
    /** Quien pidió (el asesor) y quién era el dueño del lead cuando lo pidió. */
    requesterUserId: string | null;
    ownerAtRequest: string | null;
    /** El asesor destino (envíos) sigue siendo miembro activo. */
    targetIsActiveMember: boolean;
}

const obsolete = (reason: string): Revalidation => ({ valid: false, reason });

/**
 * Una solicitud se revalida al aprobarla (§5): si el lead ya no está donde estaba, o cambió de dueño, no se aplica
 * y queda «Ya no aplica» con el motivo, en vez de pisar lo que otra persona hizo mientras tanto.
 */
export const revalidateApproval = (
    type: ApprovalType,
    context: RevalidationContext,
    snapshot: LeadWorkflowSnapshot,
): Revalidation => {
    const inbox = leadInbox(snapshot);
    const exitLabel = inbox === "historial" ? historyExitLabelOf(snapshot) : null;
    const sameOwner = snapshot.ownerUserId === context.ownerAtRequest;
    switch (type) {
        case "send_to_listado":
            if (inbox !== "leads_por_atender") return obsolete(`El lead ya no está en Leads por atender (ahora está en ${WHERE[inbox]}).`);
            return sameOwner ? { valid: true } : obsolete("El lead ya lo atiende otra persona.");
        case "send_to_advisor":
            if (inbox !== "leads_por_atender") return obsolete(`El lead ya no está en Leads por atender (ahora está en ${WHERE[inbox]}).`);
            if (!sameOwner) return obsolete("El lead ya lo atiende otra persona.");
            return context.targetIsActiveMember ? { valid: true } : obsolete("El asesor elegido ya no está activo.");
        case "history_send_to_advisor":
            if (inbox !== "historial" || exitLabel !== "cita_agendada_humano") return obsolete("El lead ya no está en el Historial como cita agendada.");
            if (!sameOwner) return obsolete("El lead ya lo atiende otra persona.");
            return context.targetIsActiveMember ? { valid: true } : obsolete("El asesor elegido ya no está activo.");
        case "listado_request":
            return inbox === "listado" ? { valid: true } : obsolete(`El lead ya no está en el Listado (ahora está en ${WHERE[inbox]}).`);
        case "history_request":
            return inbox === "historial" && exitLabel === "cita_agendada_humano"
                ? { valid: true }
                : obsolete("El lead ya no está en el Historial como cita agendada.");
        case "follow_up_request":
            return inbox === "cola" ? { valid: true } : obsolete(`El lead ya no está en la Cola de Trabajo (ahora está en ${WHERE[inbox]}).`);
        case "sale_won":
        case "sale_lost":
            return inbox === "citas_agendadas" ? { valid: true } : obsolete(`El lead ya no está en Citas Agendadas (ahora está en ${WHERE[inbox]}).`);
        // Una carga completa (venta manual, importación) no depende de dónde esté un lead: cada fila se vuelve a
        // validar al ejecutarla (responsable activo, datos) y repetirla no duplica nada.
        case "manual_sale":
        case "import_leads":
            return { valid: true };
        case "availability":
            return obsolete("Las solicitudes de disponibilidad se aprueban desde su propia pestaña, con el reparto de los leads.");
    }
};

/** Un asesor pide, un administrador decide: quién puede decidir. */
export const canDecideApproval = (caller: Pick<LeadWorkflowCaller, "isLeadAdmin">): boolean => caller.isLeadAdmin;

/** La acción que ejecuta una solicitud aprobada. */
export const ACTION_OF_APPROVAL: Partial<Record<ApprovalType, LeadWorkflowAction>> = {
    listado_request: "request_lead",
    send_to_listado: "send_to_listado",
    send_to_advisor: "send_to_advisor",
    follow_up_request: "request_follow_up",
    history_send_to_advisor: "send_to_advisor",
    history_request: "request_lead",
    sale_won: "register_sale",
    sale_lost: "mark_sale_lost",
};

/** Las etiquetas de la política que se reemplazan al escribir una; las del negocio se conservan detrás. */
export const withExplicitLabel = (current: readonly string[], target: string): string[] => [
    target,
    ...current.filter((label) => !(POLICY_LABELS as readonly string[]).includes(label) && label !== target),
];
