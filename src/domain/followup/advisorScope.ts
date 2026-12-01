/**
 * De quién son los leads que estoy viendo. Puro: lo comparten la cola de Seguimiento y el listado de
 * Conversaciones, y una feature no puede importar de otra.
 *
 * **Esto es solo el filtro de pantalla de quien ve todo el negocio.** Las pastillas «Viendo los leads de…» las
 * tienen los administradores y Simplia. Un asesor ve únicamente lo suyo (decisión del dueño, 2026-12-01, que
 * revirtió la del 2026-11-27), y eso no lo decide esta función: lo recortan en el servidor `leads_to_attend` y
 * `lead_history` (migración 20261201150000). Límite conocido: `cw.conversations_current_v2` tiene una sola política
 * por organización, así que el Listado se le oculta al asesor en la interfaz, no en la base.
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
