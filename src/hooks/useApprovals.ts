import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/useAuth';
import { leadWorkflowClient } from '@/infrastructure/supabase/LeadWorkflowClient';
import type { ApprovalDecision } from '@/application/lead-workflow/ports';
import type { ApprovalCategory } from '@/domain/lead/leadWorkflowRules';
import {
    APPROVALS_PAGE_SIZE,
    approvalsOffsetForPage,
    type ApprovalStatusFilter,
} from '@/features/approvals/model/approvalsModel';

/**
 * Módulo «Aprobaciones» (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5). Todo pasa por `lead-workflow-api`, nunca por
 * `supabase.from`. El contador de la barra lateral se refresca cada 2 minutos y solo con la pestaña a la vista
 * (el mismo cuidado de `DashboardDataContext`: una pestaña oculta no consulta); al decidir una solicitud se
 * invalida al instante.
 */
const COUNTS_STALE_MS = 60 * 1000;
const COUNTS_REFRESH_MS = 2 * 60 * 1000;

export const APPROVALS_QUERY_KEY = 'lead-approvals';

const isTabVisible = () => typeof document === 'undefined' || document.visibilityState === 'visible';

export const useApprovalCounts = (enabled: boolean) => {
    const { organizationId } = useAuth();
    const query = useQuery({
        queryKey: [APPROVALS_QUERY_KEY, 'counts', organizationId],
        queryFn: () => leadWorkflowClient.getApprovalCounts(),
        enabled: enabled && Boolean(organizationId),
        staleTime: COUNTS_STALE_MS,
        refetchInterval: () => (isTabVisible() ? COUNTS_REFRESH_MS : false),
        refetchIntervalInBackground: false,
    });
    return { counts: query.data ?? null, loading: query.isLoading, reload: () => query.refetch() };
};

export const useApprovalList = (params: {
    category: ApprovalCategory;
    status: ApprovalStatusFilter;
    page: number;
    enabled?: boolean;
}) => {
    const { organizationId } = useAuth();
    const { category, status, page, enabled = true } = params;
    return useQuery({
        queryKey: [APPROVALS_QUERY_KEY, 'list', organizationId, category, status, page],
        queryFn: () => leadWorkflowClient.listApprovals({
            category,
            status,
            limit: APPROVALS_PAGE_SIZE,
            offset: approvalsOffsetForPage(page),
        }),
        enabled: enabled && Boolean(organizationId),
        staleTime: 30 * 1000,
        placeholderData: keepPreviousData,
    });
};

/** Aprobar o rechazar. El servidor revalida y puede devolver «Ya no aplica» con su motivo. */
export const useDecideApproval = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (input: { requestId: string; decision: ApprovalDecision; reason?: string }) =>
            leadWorkflowClient.decideApproval(input.requestId, input.decision, input.reason),
        onSettled: () => {
            void queryClient.invalidateQueries({ queryKey: [APPROVALS_QUERY_KEY] });
        },
    });
};
