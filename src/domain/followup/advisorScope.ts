/**
 * De quién son los leads que estoy viendo. Puro: lo comparten la cola de Seguimiento y el listado de
 * Conversaciones, y una feature no puede importar de otra.
 *
 * **No es un permiso, es una vista.** Cualquier miembro del negocio puede cambiar de asesor y
 * atender un lead ajeno (decisión del dueño, 2026-11-27); lo que haga queda registrado a su nombre en
 * `organization_action_log`, estampado del lado del servidor en `chatwoot-proxy`. El acote por asesor
 * nunca fue una protección real: `cw.conversations_current_v2` tiene una sola política por
 * organización, así que cualquier miembro activo ya podía leer todas las conversaciones.
 */

export const ADVISOR_SCOPE_ALL = "all";

/**
 * Sentinela de «Sin asignar». No es un id de usuario: es la bandeja de los leads que no cubre ningún
 * asesor, que es lo que le dice al dueño a quién le falta asignar productos.
 */
export const ADVISOR_SCOPE_UNASSIGNED = "__sin_asignar__";

export interface LeadAssignmentRef {
    advisorUserId: string | null;
    productValue: string | null;
}

/**
 * ¿Entra este lead en la vista elegida?
 *
 * Un lead sin fila de asignación cuenta como «Sin asignar» y **nunca se esconde en «Todas»**: puede
 * ser una conversación que entró antes de que existiera el reparto, o una venta de ingreso manual
 * (que no crea asignación), y esconderla sería perderla.
 */
export const isLeadInAdvisorScope = (
    assignment: LeadAssignmentRef | undefined,
    scope: string,
): boolean => {
    if (scope === ADVISOR_SCOPE_ALL) return true;
    const advisorUserId = assignment?.advisorUserId ?? null;
    if (scope === ADVISOR_SCOPE_UNASSIGNED) return !advisorUserId;
    return advisorUserId === scope;
};
