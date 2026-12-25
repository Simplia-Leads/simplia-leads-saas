/**
 * De dónde vino una asignación (`lead_assignments.origin`), para el recordatorio al asesor (2026-12-24).
 *
 * `admin`, `transfer` y `claim` los pone la base sola: el disparador `lead_assignments_fill_origin` los lee de
 * `assigned_by` (migración 20261225100000). Lo que `assigned_by` no distingue lo pone quien asigna, justo después:
 *   - `assistant_handoff`: la derivación del asistente (`assignLeadOnHandoff`), que reparte con `assigned_by = 'auto'`;
 *   - `followup_queue`: lo que sale de Seguimiento (Cola, campañas, importación de Excel), que asigna como `admin`.
 *
 * Así ninguna función SQL cambia de firma. Es MEJOR ESFUERZO: si esto falla, la asignación ya quedó hecha y el
 * recordatorio lee el origen por `assigned_by` (`lead_assignment_effective_origin`); un lead nunca se queda sin asesor
 * por no saber de dónde vino.
 */
import type { AttendReminderOrigin } from "./attend-reminder.ts";

// Lo usan módulos con clientes tipados y sin tipar (LeadWorkflowDb): solo toca `lead_assignments`.
// deno-lint-ignore no-explicit-any
type AnyClient = any;

export interface MarkAssignmentOriginOptions {
    /** Solo si la base no lo llenó (asignaciones `auto`): la derivación nunca pisa un traspaso o un envío. */
    onlyIfUnset?: boolean;
    /** Solo si la asignación abierta es de esta persona: nunca se marca la asignación de otro. */
    assignedUserId?: string | null;
}

export const markAssignmentOrigin = async (
    supabase: AnyClient,
    organizationId: string,
    conversationId: string,
    origin: AttendReminderOrigin,
    options: MarkAssignmentOriginOptions = {},
): Promise<void> => {
    try {
        let query = supabase.from("lead_assignments")
            .update({ origin })
            .eq("organization_id", organizationId)
            .eq("conversation_id", conversationId)
            .eq("status", "open");
        if (options.onlyIfUnset) query = query.is("origin", null);
        if (options.assignedUserId) query = query.eq("assigned_user_id", options.assignedUserId);
        const { error } = await query;
        if (error) console.error("markAssignmentOrigin (no bloqueante):", conversationId, error.message);
    } catch (error) {
        console.error("markAssignmentOrigin (no bloqueante):", conversationId, error instanceof Error ? error.message : String(error));
    }
};
