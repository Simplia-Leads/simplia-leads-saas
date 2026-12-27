import { supabase } from '@/lib/supabase';
import { EdgeFunctionError, invokeAuthenticatedFunction } from '@/infrastructure/supabase/EdgeFunctionClient';
import type {
    ApprovalCounts,
    ApprovalDecision,
    ApprovalDecisionResult,
    ApprovalListQuery,
    ApprovalListResult,
    FollowupEligibilityView,
    BulkSubmitResult,
    HistoryMirrorResult,
    LeadActionInput,
    LeadActionResult,
    LeadImportSubmitRow,
    LeadWorkflowPort,
    ManualSaleSubmitRow,
} from '@/application/lead-workflow/ports';
import type { BulkRowOutcome, BulkSummary } from '@/domain/lead/leadBulkRules';
import { readMetaSaleOutcome } from '@/domain/lead/metaSaleNotice';
import { readLeadNoticeOutcome } from '@/domain/lead/leadAssignmentNotice';
import type { LeadWorkflowAction } from '@/domain/lead/leadWorkflowRules';

/**
 * Cliente de `lead-workflow-api` (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5). Sin pantallas: la UI de la
 * fase 5 usa este adaptador a través de un hook. El encabezado `x-acting-for-user` (Simplia en «Entrar como
 * administrador») lo agrega `src/lib/supabase.ts`, porque la función está en `ACTING_FOR_EDGE_FUNCTIONS`.
 */
const FUNCTION_NAME = 'lead-workflow-api';

type ActionResponse = { ok: boolean; error?: string; code?: string };

const ensureOk = <T extends ActionResponse>(result: T, fallback: string): T => {
    if (!result?.ok) throw new EdgeFunctionError(result?.error || fallback, { code: result?.code });
    return result;
};

const readEligibility = (raw: Record<string, unknown>): FollowupEligibilityView => ({
    eligible: raw.eligible === true,
    canEnroll: raw.canEnroll === true,
    deliveryAvailable: raw.deliveryAvailable === true,
    headline: typeof raw.headline === 'string' ? raw.headline : '',
    reasons: Array.isArray(raw.reasons) ? (raw.reasons as unknown[]).filter((reason): reason is string => typeof reason === 'string') : [],
    steps: Array.isArray(raw.steps) ? (raw.steps as FollowupEligibilityView['steps']) : [],
});

const readFollowup = (raw: unknown): (FollowupEligibilityView & { enrolled: boolean }) | null =>
    raw && typeof raw === 'object' ? { ...readEligibility(raw as Record<string, unknown>), enrolled: (raw as { enrolled?: unknown }).enrolled === true } : null;
const readBulkResult = (raw: ActionResponse & Record<string, unknown>, fallback: string): BulkSubmitResult => {
    const result = ensureOk(raw, fallback);
    if (result.mode === 'approval') {
        return {
            mode: 'approval',
            requestId: (result.requestId as string | null) ?? null,
            rowCount: Number(result.rowCount ?? 0),
            rejected: Array.isArray(result.rejected) ? (result.rejected as BulkRowOutcome[]) : [],
        };
    }
    return {
        mode: 'direct',
        outcomes: Array.isArray(result.outcomes) ? (result.outcomes as BulkRowOutcome[]) : [],
        summary: result.summary as BulkSummary,
        metaSale: readMetaSaleOutcome(result.metaSale),
    };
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
            followup: readFollowup(result.followup),
            metaSale: readMetaSaleOutcome(result.metaSale),
            emailNotice: readLeadNoticeOutcome(result.emailNotice),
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
            ...(result.summary ? { summary: result.summary as BulkSummary } : {}),
            metaSale: readMetaSaleOutcome(result.metaSale),
            emailNotice: readLeadNoticeOutcome(result.emailNotice),
        };
    },

    async submitManualSales(rows: ManualSaleSubmitRow[]): Promise<BulkSubmitResult> {
        return readBulkResult(await invokeAuthenticatedFunction<ActionResponse & Record<string, unknown>>(FUNCTION_NAME, {
            action: 'manual_sale',
            rows,
        }), 'No se pudieron registrar las ventas.');
    },

    async submitLeadImport(rows: LeadImportSubmitRow[], options: { defaultCallingCode?: string } = {}): Promise<BulkSubmitResult> {
        return readBulkResult(await invokeAuthenticatedFunction<ActionResponse & Record<string, unknown>>(FUNCTION_NAME, {
            action: 'import_leads',
            rows,
            ...(options.defaultCallingCode ? { defaultCallingCode: options.defaultCallingCode } : {}),
        }), 'No se pudieron importar los leads.');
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

    async getFollowupEligibility(conversationId: string, label?: string) {
        const result = ensureOk(
            await invokeAuthenticatedFunction<ActionResponse & Record<string, unknown>>(FUNCTION_NAME, {
                action: 'followup_eligibility',
                conversationId,
                ...(label ? { label } : {}),
            }),
            'No se pudo leer el seguimiento automático de este lead.',
        );
        return { ...readEligibility(result), inHistory: result.inHistory === true };
    },

    async enrollFollowup(conversationId: string) {
        const result = ensureOk(
            await invokeAuthenticatedFunction<ActionResponse & Record<string, unknown>>(FUNCTION_NAME, {
                action: 'enroll_followup',
                conversationId,
            }),
            'No se pudo inscribir el lead en el seguimiento automático.',
        );
        return { ...readEligibility(result), enrollmentId: (result.enrollmentId as string | null) ?? null };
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

/** Una cita agendada por una persona que lleva otro asesor (la consulta del Historial, solo para pedirla). */
export interface OtherAdvisorAppointment {
    conversationId: string;
    leadName: string | null;
    contact: string | null;
    product: string | null;
    ownerUserId: string | null;
    ownerName: string | null;
    eventDate: string | null;
    eventTime: string | null;
    closedAt: string;
}

/**
 * «Consultar citas agendadas de otro asesor»: busca por nombre, celular, id o fecha entre las citas que una persona
 * agendó y siguen en el Historial de otros asesores. RPC `search_human_appointments`: pide al menos 3 caracteres y
 * devuelve como mucho 20, para que no sirva de listado de los leads ajenos. Lo único que se puede hacer con un
 * resultado es «Pedir este lead» (`request_lead`).
 */
export async function searchOtherAdvisorAppointments(
    organizationId: string,
    query: string,
): Promise<OtherAdvisorAppointment[]> {
    const { data, error } = await supabase.rpc('search_human_appointments' as never, {
        p_organization_id: organizationId,
        p_query: query,
    } as never);
    if (error) throw new Error(error.message);
    type Row = {
        conversation_id: string; lead_name: string | null; contact: string | null; product: string | null;
        owner_user_id: string | null; owner_name: string | null; event_date: string | null; event_time: string | null;
        closed_at: string;
    };
    return ((data as unknown as Row[] | null) || []).map((row) => ({
        conversationId: row.conversation_id,
        leadName: row.lead_name ?? null,
        contact: row.contact ?? null,
        product: row.product ?? null,
        ownerUserId: row.owner_user_id ?? null,
        ownerName: row.owner_name ?? null,
        eventDate: row.event_date ?? null,
        eventTime: row.event_time ? String(row.event_time).slice(0, 5) : null,
        closedAt: row.closed_at,
    }));
}
