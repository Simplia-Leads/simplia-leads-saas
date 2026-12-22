/**
 * Qué se puede hacer con un lead desde la ventana de Conversaciones, según la vista, el rol y dónde está el lead
 * (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5). Puro: la pantalla solo pinta lo que esto responde.
 *
 * No inventa reglas: cada acción pasa por `decideLeadWorkflowRoute`, la MISMA función que usa
 * `lead-workflow-api` en el servidor, así que un botón nunca se ofrece para algo que el servidor rechazaría y
 * «a aprobación» o «directo» se dice igual en los dos lados. El servidor sigue decidiendo: esto solo evita ofrecer
 * lo que no va a funcionar.
 */
// Rutas relativas a propósito: varios tests cargan este archivo con jiti sin el alias `@/`.
import { BOT_LADDER_LABELS, inboxForLabels, type LeadInbox } from "../lead/labelPolicy";
import {
    decideLeadWorkflowRoute,
    historyExitLabelOf,
    isFollowupEnrollableLabel,
    type LeadWorkflowAction,
    type LeadWorkflowSnapshot,
} from "../lead/leadWorkflowRules";

export type ConversationSurface = "listado" | "atender" | "historial";

export interface LeadViewContext {
    surface: ConversationSurface;
    /** Quien tiene la sesión (o, en view-as, el miembro a cuyo nombre registra). */
    userId: string | null;
    /** Administrador de leads, o Simplia en view-as. */
    isLeadAdmin: boolean;
    /** Etiquetas VIVAS del lead; vacías si la lista no las trae. */
    labels: readonly string[];
    /** Atributo de conversación `en_historial`. */
    enHistorial: boolean;
    /** Dueño del lead: el de la asignación abierta o, en el Historial, el de la entrada. */
    ownerUserId: string | null;
    /** Etiqueta con la que salió, en el Historial. */
    historyExitLabel: string | null;
    /**
     * La fila del Historial es solo el rastro de un «Cambió de producto»: el lead sigue abierto con otro asesor, así
     * que quien lo perdió lo lee y nada más (no hay entrada abierta que regresar ni cerrar).
     */
    historyReadOnly?: boolean;
}

export type ActionAvailability =
    | { available: false }
    | { available: true; mode: "direct" | "approval" };

const NOT_AVAILABLE: ActionAvailability = { available: false };

/** Las acciones que la ventana ofrece, con su disponibilidad. */
export type OfferedAction = Extract<
    LeadWorkflowAction,
    "send_to_listado" | "send_to_advisor" | "assign_from_listado" | "request_lead" | "resolve"
    | "return_to_attend" | "register_sale" | "mark_sale_lost"
>;

export const OFFERED_ACTIONS: readonly OfferedAction[] = [
    "send_to_listado", "send_to_advisor", "assign_from_listado", "request_lead", "resolve",
    "return_to_attend", "register_sale", "mark_sale_lost",
];

export interface LeadViewCapabilities {
    /** Dónde está el lead de verdad (por su etiqueta y su entrada de Historial). */
    inbox: LeadInbox;
    /** La caja para escribir y el checkbox «Seguimiento manual». Solo en «Leads por atender». */
    canWrite: boolean;
    /** Cambiar la etiqueta entre las de la escalera: solo un administrador, sobre un lead del Listado. */
    canChangeLabel: boolean;
    labelOptions: readonly string[];
    actions: Record<OfferedAction, ActionAvailability>;
    /**
     * «Seguimiento automático» en la ventana de un lead del Historial: solo con «solicita información» o
     * «interesado», y solo para su dueño o un administrador. La pantalla pregunta al servidor si se puede y por qué.
     */
    canFollowUp: boolean;
}

const snapshotFor = (context: LeadViewContext): LeadWorkflowSnapshot => {
    switch (context.surface) {
        case "historial":
            return {
                labels: context.labels,
                enHistorial: true,
                ownerUserId: context.ownerUserId,
                historyOpen: true,
                historyExitLabel: context.historyExitLabel,
            };
        case "atender":
            // La bandeja ya dice dónde está el lead; la etiqueta de la lista puede estar atrasada unos segundos.
            return { labels: ["gestion_humana"], enHistorial: false, ownerUserId: context.ownerUserId, historyOpen: false, historyExitLabel: null };
        case "listado":
            return {
                labels: context.labels,
                enHistorial: context.enHistorial,
                ownerUserId: context.ownerUserId,
                historyOpen: false,
                historyExitLabel: null,
            };
    }
};

export const resolveLeadViewCapabilities = (context: LeadViewContext): LeadViewCapabilities => {
    if (context.surface === "historial" && context.historyReadOnly) {
        return {
            inbox: "historial",
            canWrite: false,
            canChangeLabel: false,
            labelOptions: BOT_LADDER_LABELS,
            actions: Object.fromEntries(OFFERED_ACTIONS.map((action) => [action, NOT_AVAILABLE])) as Record<OfferedAction, ActionAvailability>,
            canFollowUp: false,
        };
    }
    const snapshot = snapshotFor(context);
    const caller = { userId: context.userId ?? "", isLeadAdmin: context.isLeadAdmin, isAdvisor: !context.isLeadAdmin };
    const inbox: LeadInbox = context.surface === "historial"
        ? "historial"
        : context.surface === "atender" ? "leads_por_atender" : inboxForLabels(context.labels, context.enHistorial);

    const availabilityOf = (action: OfferedAction): ActionAvailability => {
        const route = decideLeadWorkflowRoute(action, caller, snapshot);
        if (route.kind === "denied") return NOT_AVAILABLE;
        return { available: true, mode: route.kind === "approval" ? "approval" : "direct" };
    };

    // Qué acción se ofrece en cada vista. Lo demás existe en el servidor, pero no es de esa pantalla.
    const offeredHere: Record<ConversationSurface, readonly OfferedAction[]> = {
        // Un administrador asigna; un asesor pide. El administrador se queda el lead asignándoselo a sí mismo.
        listado: context.isLeadAdmin ? ["assign_from_listado"] : ["request_lead"],
        atender: ["send_to_listado", "send_to_advisor", "resolve"],
        historial: ["return_to_attend", "register_sale", "mark_sale_lost", "send_to_advisor"],
    };

    const actions = Object.fromEntries(OFFERED_ACTIONS.map((action) => [
        action,
        offeredHere[context.surface].includes(action) ? availabilityOf(action) : NOT_AVAILABLE,
    ])) as Record<OfferedAction, ActionAvailability>;

    return {
        inbox,
        canWrite: context.surface === "atender",
        canChangeLabel: context.surface === "listado" && context.isLeadAdmin && inbox === "listado",
        labelOptions: BOT_LADDER_LABELS,
        actions,
        canFollowUp: context.surface === "historial"
            && isFollowupEnrollableLabel(context.historyExitLabel)
            && (context.isLeadAdmin || (Boolean(context.userId) && context.ownerUserId === context.userId)),
    };
};

/** La etiqueta con la que salió un lead del Historial, para decidir qué acciones se le ofrecen. */
export const exitLabelOfHistoryLead = (
    entry: { exitLabel?: string | null; outcome?: string | null },
    liveLabels: readonly string[] = [],
): string | null => {
    if (entry.exitLabel) return entry.exitLabel;
    // Lo que escribió la pantalla vieja y todavía no es una entrada trae solo el resultado.
    if (entry.outcome === "appointment") return "cita_agendada_humano";
    if (entry.outcome === "sale") return "venta_exitosa";
    if (entry.outcome === "lost") return "venta_perdida";
    return historyExitLabelOf({ labels: liveLabels, enHistorial: true, ownerUserId: null, historyOpen: true, historyExitLabel: null });
};

/** El aviso que ve quien pulsó, según el servidor lo haya hecho o lo haya mandado a aprobación. */
export const leadActionNotice = (
    action: LeadWorkflowAction,
    result: { mode: "direct"; followup?: { enrolled: boolean; headline: string } | null } | { mode: "approval"; alreadyPending: boolean },
): string => {
    if (result.mode === "approval") {
        return result.alreadyPending
            ? "Ya tenías una solicitud pendiente para este lead: un administrador la revisará."
            : "Enviado a aprobación. Un administrador lo revisará.";
    }
    switch (action) {
        case "send_to_listado": return "Lead enviado al Listado.";
        case "send_to_advisor": return "Lead enviado al asesor: ya aparece en sus leads por atender.";
        case "assign_from_listado": return "Lead asignado: ya aparece en los leads por atender del asesor.";
        case "request_lead": return "El lead ahora es tuyo: lo ves en tus leads por atender.";
        case "resolve":
            if (result.followup?.enrolled) return "Lead resuelto: quedó en el Historial y entró al seguimiento automático.";
            if (result.followup) return `Lead resuelto: quedó en el Historial. No se inscribió en el seguimiento automático. ${result.followup.headline}`.trim();
            return "Lead resuelto: quedó en el Historial.";
        case "return_to_attend": return "El lead volvió a Leads por atender.";
        case "register_sale": return "Venta registrada.";
        case "mark_sale_lost": return "Venta perdida registrada.";
        default: return "Listo.";
    }
};
