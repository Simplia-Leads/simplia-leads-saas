import { memberGroupLabel } from "../../../domain/team/memberGroups";
import type {
    LeadActionInput,
    LeadActionResult,
} from "../../../application/lead-workflow/ports";
import { NO_CAMPAIGN_LABEL, conversationCampaign } from "../../../domain/conversation/conversationListFilters";
import {
    isLeadAdminRole,
    isValidIsoDate,
    parseSaleAmount,
    type LeadWorkflowAction,
} from "../../../domain/lead/leadWorkflowRules";

/**
 * Seguimiento con bandejas y aprobaciones (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5, fase 6).
 *
 * Las dos tablas de Seguimiento solo piden o ejecutan acciones de `lead-workflow-api`: aquí vive lo que se
 * puede probar sin React (qué columnas hay, quién ve qué botón, cómo se arma el pedido y cómo se lee la
 * respuesta). Imports relativos a propósito: los tests lo cargan con jiti, sin el alias `@/`.
 */

export type FollowupQueueKind = "cola" | "citas";

/**
 * Las columnas de las dos tablas, en orden. «Número» ya no existe: el teléfono va bajo el nombre y en la URL.
 * El orden es el del dueño (2026-12-26): nombre, canal (logo), campaña, producto, historial, URL, fecha de ingreso y
 * última interacción; los botones van al final, después de los datos.
 */
export const FOLLOWUP_QUEUE_COLUMNS = [
    "Nombre del lead",
    "Canal",
    "Campaña",
    "Producto",
    "Historial de mensajes",
    "URL",
    "Fecha de ingreso",
    "Última interacción",
    "Acciones",
] as const;

/** Lo que dice la columna «Campaña» cuando el lead no trae ninguna (el mismo texto en Conversaciones). */
export { NO_CAMPAIGN_LABEL };

/** La campaña de un lead: `campana`, luego `utm_campaign` y luego `origen` (el mismo orden que el Listado). */
export const followupLeadCampaign = (attrs: Record<string, unknown>): string =>
    conversationCampaign(attrs) || NO_CAMPAIGN_LABEL;

/** Administrador de leads: Propietario, Administrador y Administrador de proyecto, más Simplia en «Entrar como administrador». */
export const isFollowupLeadAdmin = (role: string | null | undefined, isAdminViewingAs: boolean): boolean =>
    isAdminViewingAs || isLeadAdminRole(role);

export type FollowupRowAction =
    | "request_follow_up"
    | "send_to_my_tray"
    | "assign_follow_up"
    | "sale_result"
    | "mark_completed"
    | "mark_no_show";

/**
 * Los botones de cada fila, por tabla y por rol. El asesor solo PIDE (con aprobación); el administrador decide.
 * Ninguna fila lleva «Cambiar estado» ni «Cita agendada»: una cita la registra la persona desde «Leads por
 * atender» con «Resuelto», y cada lead se mueve con las acciones del servidor.
 */
export const followupRowActions = (kind: FollowupQueueKind, isLeadAdmin: boolean): FollowupRowAction[] => {
    if (kind === "cola") {
        return isLeadAdmin ? ["send_to_my_tray", "assign_follow_up"] : ["request_follow_up"];
    }
    return ["sale_result", "mark_completed", "mark_no_show"];
};

/** Etiquetas de los botones: una sola fuente para la pantalla y para las pruebas. */
export const FOLLOWUP_ACTION_LABELS: Record<FollowupRowAction, string> = {
    request_follow_up: "Solicitar seguimiento del lead",
    send_to_my_tray: "Enviar a mi bandeja",
    assign_follow_up: "Asignar seguimiento",
    sale_result: "Resultado de la venta",
    mark_completed: "Completada",
    mark_no_show: "No se presentó",
};

export const PENDING_APPROVAL_LABEL = "Enviado a aprobación";

// --- Resultado de la venta (Citas Agendadas) ----------------------------------------------------------------

export type SaleOutcome = "won" | "lost";

export const SALE_OUTCOME_LABELS: Record<SaleOutcome, string> = {
    won: "Venta exitosa",
    lost: "Venta perdida",
};

export interface SaleResultForm {
    outcome: SaleOutcome;
    amount: string;
    eventDate: string;
    /** Solo lo elige un administrador. Vacío = quien registra. */
    responsibleUserId: string;
    note: string;
}

/** `null` si el formulario sirve; si no, el texto que se le muestra a la persona. */
export const validateSaleResultForm = (form: SaleResultForm): string | null => {
    if (form.outcome === "lost") return null;
    if (parseSaleAmount(form.amount) === null) return "Escribe el monto de la venta, un número mayor que cero.";
    if (!isValidIsoDate(form.eventDate)) return "Elige la fecha de la venta.";
    return null;
};

/**
 * El pedido a `lead-workflow-api`. Un campo vacío nunca se manda como `""` (el servidor lo leería como un valor), y
 * el responsable solo viaja si lo eligió un administrador: el asesor siempre registra a su nombre.
 */
export const buildSaleResultRequest = (
    conversationId: string | number,
    form: SaleResultForm,
    isLeadAdmin: boolean,
): { action: Extract<LeadWorkflowAction, "register_sale" | "mark_sale_lost">; input: LeadActionInput } => {
    const input: LeadActionInput = { conversationId: String(conversationId) };
    const responsibleUserId = form.responsibleUserId.trim();
    if (isLeadAdmin && responsibleUserId) input.responsibleUserId = responsibleUserId;

    if (form.outcome === "lost") {
        const note = form.note.trim();
        if (note) input.note = note;
        return { action: "mark_sale_lost", input };
    }

    const amount = parseSaleAmount(form.amount);
    if (amount !== null) input.amount = amount;
    const eventDate = form.eventDate.trim();
    if (eventDate) input.eventDate = eventDate;
    return { action: "register_sale", input };
};

// --- Respuesta del servidor ---------------------------------------------------------------------------------

const DIRECT_MESSAGES: Record<string, string> = {
    request_follow_up: "El lead quedó en tu bandeja de «Leads por atender».",
    send_to_my_tray: "El lead quedó en tu bandeja de «Leads por atender».",
    assign_follow_up: "El lead pasó a «Leads por atender» del asesor elegido.",
    register_sale: "Venta exitosa registrada. El lead pasó a su Historial.",
    mark_sale_lost: "Venta perdida registrada. El lead pasó a su Historial.",
};

/** El aviso que se muestra al terminar una acción: directa, enviada a aprobación o ya enviada antes. */
export const describeLeadActionResult = (action: LeadWorkflowAction, result: LeadActionResult): string => {
    if (result.mode === "approval") {
        return result.alreadyPending
            ? `Ya la enviaste antes: sigue esperando la aprobación de un administrador.`
            : `${PENDING_APPROVAL_LABEL}. Un administrador la revisará.`;
    }
    return DIRECT_MESSAGES[action] ?? "Listo.";
};

/**
 * ¿Es el 409 de «Simplia mirando el negocio sin haber elegido a nombre de quién»? El servidor manda
 * `code: acting_for_required`; mientras el cliente de funciones solo conserve el texto, se reconoce también por
 * el mensaje fijo de `_shared/lead-actor.ts`.
 */
export const isActingForRequiredError = (error: unknown): boolean => {
    if (!error || typeof error !== "object") return false;
    const code = (error as { code?: unknown }).code;
    if (code === "acting_for_required") return true;
    const message = (error as { message?: unknown }).message;
    return typeof message === "string" && message.includes("a nombre de qué miembro");
};

// --- Responsable como desplegable ---------------------------------------------------------------------------

export interface ResponsibleMemberLike {
    userId: string;
    displayName?: string | null;
    email?: string | null;
    groupName?: string | null;
    status?: string | null;
}

const foldName = (value: unknown) => String(value ?? "").trim().toLocaleLowerCase("es");

/**
 * Lo que se guarda en `responsable`: el grupo del miembro («Operador 1»), y sin grupo su nombre o su correo
 * (decisión del dueño, 2026-12-23: todo con el nombre del grupo). Es lo que leen Operación y los reportes.
 */
export const responsibleNameOf = (member: ResponsibleMemberLike | null | undefined): string =>
    member ? memberGroupLabel(member) ?? "" : "";

/**
 * El miembro del texto guardado en `responsable`, o `null` si es texto libre. Reconoce el grupo y también el nombre o
 * el correo de la persona: así se guardaba hasta el 2026-12-23, y esas citas y ventas siguen siendo de alguien.
 */
export const findResponsibleMember = <T extends ResponsibleMemberLike>(members: readonly T[], value: unknown): T | null => {
    const wanted = foldName(value);
    if (!wanted) return null;
    // Quien dejó su grupo («Actualizar contacto») lo conserva: el grupo es de quien lo ocupa hoy.
    const isActive = (member: T) => !member.status || member.status === "active";
    const ordered = [...members.filter(isActive), ...members.filter((member) => !isActive(member))];
    return ordered.find((member) => foldName(responsibleNameOf(member)) === wanted)
        ?? ordered.find((member) => [member.displayName, member.email].some((candidate) => foldName(candidate) === wanted))
        ?? null;
};
