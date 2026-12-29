import { useCallback, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/context/useAuth";
import { leadWorkflowClient } from "@/infrastructure/supabase/LeadWorkflowClient";
import type { LeadActionInput, LeadActionResult } from "@/application/lead-workflow/ports";
import type { LeadWorkflowAction } from "@/domain/lead/leadWorkflowRules";
import { describeMetaSaleOutcome } from "@/domain/lead/metaSaleNotice";
import { describeLeadNoticeOutcome } from "@/domain/lead/leadAssignmentNotice";
import { showToastNotice } from "@/shared/ui/toastNotice";
import {
    describeLeadActionResult,
    isActingForRequiredError,
    type FollowupQueueKind,
} from "../model/followupActionsModel";

const PENDING_QUERY_KEY = "followup-pending-approvals";

/** Qué categoría del módulo Aprobaciones corresponde a cada tabla de Seguimiento. */
const CATEGORY_OF_QUEUE = { cola: "cola", citas: "citas_agendadas" } as const;

/**
 * Los leads de una tabla que ya tienen una solicitud esperando a un administrador, para pintar «Enviado a
 * aprobación» aunque se recargue la página. Un asesor ve solo lo que pidió él; un administrador, todo el negocio
 * (a él no se le ofrece pedir, así que para él no se usa).
 */
export const usePendingFollowupApprovals = (kind: FollowupQueueKind, enabled: boolean) => {
    const { organizationId } = useAuth();
    const query = useQuery({
        queryKey: [PENDING_QUERY_KEY, organizationId, kind],
        queryFn: async () => {
            const result = await leadWorkflowClient.listApprovals({ status: "pending", category: CATEGORY_OF_QUEUE[kind], limit: 100 });
            return new Set(result.items.map((item) => String(item.conversationId ?? "")).filter(Boolean));
        },
        enabled: enabled && Boolean(organizationId),
        staleTime: 30 * 1000,
    });
    return query.data ?? new Set<string>();
};

export type FollowupActionRequest = {
    action: LeadWorkflowAction;
    input: LeadActionInput;
};

type UseFollowupLeadActionsParams = {
    /** Se llama cuando una acción directa movió al lead: la tabla se refresca sola. No debe lanzar. */
    onChanged: () => void | Promise<unknown>;
};

/** What runs after an action succeeds (closing its dialog, the Meta CAPI event of an appointment…). */
export type FollowupActionSuccess = (result: LeadActionResult) => void;

type PendingRetry = { request: FollowupActionRequest; onSuccess?: FollowupActionSuccess };

/**
 * Las acciones de las tablas de Seguimiento (fase 6, docs/operacion/BANDEJAS_Y_APROBACIONES.md §5). Todas pasan por
 * `lead-workflow-api`: el servidor decide si van directo o a aprobación. Si Simplia mira el negocio y el lead no
 * tiene dueño, el servidor pide elegir a nombre de quién; aquí se guarda la acción para repetirla en cuanto elija.
 */
export const useFollowupLeadActions = ({ onChanged }: UseFollowupLeadActionsParams) => {
    const queryClient = useQueryClient();
    const [busyLeadId, setBusyLeadId] = useState<string | null>(null);
    const [actingForOpen, setActingForOpen] = useState(false);
    const retryRef = useRef<PendingRetry | null>(null);

    const perform = useCallback(async (request: FollowupActionRequest, onSuccess?: FollowupActionSuccess): Promise<LeadActionResult | null> => {
        setBusyLeadId(request.input.conversationId);
        try {
            const result = await leadWorkflowClient.performLeadAction(request.action, request.input);
            toast.success(describeLeadActionResult(request.action, result));
            // The server sends the sale to Meta; here we only report what happened.
            if (result.mode === "direct") showToastNotice(describeMetaSaleOutcome(result.metaSale));
            if (result.mode === "direct") showToastNotice(describeLeadNoticeOutcome(result.emailNotice));
            onSuccess?.(result);
            if (result.mode === "direct") await onChanged();
            void queryClient.invalidateQueries({ queryKey: [PENDING_QUERY_KEY] });
            return result;
        } catch (actionError) {
            if (isActingForRequiredError(actionError)) {
                retryRef.current = { request, onSuccess };
                setActingForOpen(true);
                return null;
            }
            console.error(`Seguimiento: ${request.action} falló`, actionError);
            toast.error(actionError instanceof Error && actionError.message
                ? actionError.message
                : "No se pudo completar la acción. Intenta de nuevo.");
            return null;
        } finally {
            setBusyLeadId(null);
        }
    }, [onChanged, queryClient]);

    const retryAfterActingFor = useCallback(async () => {
        const retry = retryRef.current;
        retryRef.current = null;
        setActingForOpen(false);
        if (retry) await perform(retry.request, retry.onSuccess);
    }, [perform]);

    const cancelActingFor = useCallback(() => {
        retryRef.current = null;
        setActingForOpen(false);
    }, []);

    return { busyLeadId, perform, actingForOpen, retryAfterActingFor, cancelActingFor };
};
