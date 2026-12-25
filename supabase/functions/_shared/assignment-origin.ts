/**
 * Where an assignment came from (`lead_assignments.origin`), for the advisor reminder (2026-12-24).
 *
 * The database sets `admin`, `transfer` and `claim` by itself: the `lead_assignments_fill_origin` trigger reads them
 * from `assigned_by` (migration 20261225100000). What `assigned_by` cannot tell apart is set by the assigner, right
 * after:
 *   - `assistant_handoff`: the assistant's handoff (`assignLeadOnHandoff`), which routes with `assigned_by = 'auto'`;
 *   - `followup_queue`: whatever comes from Seguimiento (queue, campaigns, Excel import), which assigns as `admin`.
 *
 * This way no SQL function changes its signature. It is BEST EFFORT: if this fails, the assignment is already done and
 * the reminder reads the origin from `assigned_by` (`lead_assignment_effective_origin`); a lead is never left without
 * an advisor for not knowing where it came from.
 */
import type { AttendReminderOrigin } from "./attend-reminder.ts";

// Used by modules with typed and untyped clients (LeadWorkflowDb): it only touches `lead_assignments`.
// deno-lint-ignore no-explicit-any
type AnyClient = any;

export interface MarkAssignmentOriginOptions {
    /** Only if the database did not fill it (`auto` assignments): a handoff never overwrites a transfer or a send. */
    onlyIfUnset?: boolean;
    /** Only if the open assignment belongs to this person: never marks someone else's assignment. */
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
