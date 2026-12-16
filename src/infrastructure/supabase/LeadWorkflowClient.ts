import { supabase } from '@/lib/supabase';
import { invokeAuthenticatedFunction } from '@/infrastructure/supabase/EdgeFunctionClient';
import type {
    ApprovalCounts,
    ApprovalDecision,
    ApprovalDecisionResult,
    ApprovalListQuery,
    ApprovalListResult,
    HistoryMirrorResult,
    LeadActionInput,
    LeadActionResult,
    LeadWorkflowPort,
} from '@/application/lead-workflow/ports';
import type { LeadWorkflowAction } from '@/domain/lead/leadWorkflowRules';

/**
 * Cliente de `lead-workflow-api` (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5). Sin pantallas: la UI de la
 * fase 5 usa este adaptador a través de un hook. El encabezado `x-acting-for-user` (Simplia en «Entrar como
 * administrador») lo agrega `src/lib/supabase.ts`, porque la función está en `ACTING_FOR_EDGE_FUNCTIONS`.
 */
const FUNCTION_NAME = 'lead-workflow-api';

type ActionResponse = { ok: boolean; error?: string };

const ensureOk = <T extends ActionResponse>(result: T, fallback: string): T => {
    if (!result?.ok) throw new Error(result?.error || fallback);
    return result;
};

export const leadWorkflowClient: LeadWorkflowPort = {
    async performLeadAction(action: LeadWorkflowAction, input: LeadActionInput): Promise<LeadActionResult> {
        const result = ensureOk(
            await invokeAuthenticatedFunction<ActionResponse & Record<string, unknown>>(FUNCTION_NAME, { action, ...input }),
            'No se pudo completar la acción.',
        );
        if (result.mode === 'approval') {
            return {
                mode: 'approval',
                requestId: (result.requestId as string | null) ?? null,
                type: String(result.type ?? ''),
                alreadyPending: result.alreadyPending === true,
            };
        }
        return {
            mode: 'direct',
            labels: Array.isArray(result.labels) ? (result.labels as string[]) : [],
            assignedUserId: (result.assignedUserId as string | null) ?? null,
            historyEntryId: (result.historyEntryId as string | null) ?? null,
            conversationResolved: result.conversationResolved === true,
            conversationReopened: result.conversationReopened === true,
        };
    },

    async listApprovals(query: ApprovalListQuery = {}): Promise<ApprovalListResult> {
        const result = ensureOk(
            await invokeAuthenticatedFunction<ActionResponse & ApprovalListResult>(FUNCTION_NAME, { action: 'list_approvals', ...query }),
            'No se pudieron leer las solicitudes.',
        );
        return { items: result.items ?? [], total: result.total ?? 0, limit: result.limit, offset: result.offset };
    },

    async getApprovalCounts(): Promise<ApprovalCounts> {
        const result = ensureOk(
            await invokeAuthenticatedFunction<ActionResponse & ApprovalCounts>(FUNCTION_NAME, { action: 'approval_counts' }),
            'No se pudo leer el conteo de solicitudes.',
        );
        return { scope: result.scope, total: result.total, byCategory: result.byCategory };
    },

    async decideApproval(requestId: string, decision: ApprovalDecision, reason?: string): Promise<ApprovalDecisionResult> {
        const result = ensureOk(
            await invokeAuthenticatedFunction<ActionResponse & Record<string, unknown>>(FUNCTION_NAME, {
                action: 'decide_approval',
                requestId,
                decision,
                ...(reason ? { reason } : {}),
            }),
            'No se pudo decidir la solicitud.',
        );
        if (result.status === 'rejected') return { status: 'rejected' };
        if (result.status === 'obsolete') return { status: 'obsolete', reason: String(result.reason ?? '') };
        return {
            status: 'approved',
            labels: Array.isArray(result.labels) ? (result.labels as string[]) : [],
            assignedUserId: (result.assignedUserId as string | null) ?? null,
        };
    },

    async syncHistoryMirror(limit?: number): Promise<HistoryMirrorResult> {
        const result = ensureOk(
            await invokeAuthenticatedFunction<ActionResponse & HistoryMirrorResult>(FUNCTION_NAME, {
                action: 'sync_history_mirror',
                ...(limit ? { limit } : {}),
            }),
            'No se pudo reflejar el Historial.',
        );
        return { synced: result.synced ?? 0, failed: result.failed ?? 0, remaining: result.remaining ?? 0 };
    },
};

/**
 * El lead anterior de la misma persona (la ficha del «lead extra»): la conversación más reciente de ese contacto
 * que una persona cerró con cita, venta o venta perdida. RPC `lead_previous_lead`; el servidor valida la membresía.
 */
export async function fetchPreviousLead(
    organizationId: string,
    conversationId: string,
): Promise<{ previousConversationId: string; exitLabel: string; closedAt: string } | null> {
    const { data, error } = await supabase.rpc('lead_previous_lead' as never, {
        p_organization_id: organizationId,
        p_conversation_id: conversationId,
    } as never);
    if (error) throw new Error(error.message);
    const row = ((data as unknown as Array<{ previous_conversation_id: string; exit_label: string; closed_at: string }> | null) || [])[0];
    return row
        ? { previousConversationId: row.previous_conversation_id, exitLabel: row.exit_label, closedAt: row.closed_at }
        : null;
}
