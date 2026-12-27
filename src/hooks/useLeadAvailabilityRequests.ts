import { useCallback, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/useAuth';
import { useOrganizationMembers } from '@/hooks/useOrganizationMembers';
import type { RedistributionPlan } from '@/domain/assignment/redistribution';
import { describeLeadNoticeSummary } from '@/domain/lead/leadAssignmentNotice';
import { useAdvisorAssignmentNoticeDefault } from '@/hooks/useAdvisorAssignmentNotice';
import { showToastNotice } from '@/shared/ui/toastNotice';
import {
    approveAvailabilityRequest,
    fetchRedistributionPreview,
    listPendingAvailabilityRequests,
    rejectAvailabilityRequest,
    type RedistributionPreview,
} from '@/infrastructure/supabase/LeadAvailabilityClient';

/** Solicitudes pendientes de asesores que quieren dejar de recibir leads (solo quien administra el negocio). */
export const usePendingAvailabilityRequests = (enabled: boolean) => {
    const { organizationId } = useAuth();
    const query = useQuery({
        queryKey: ['lead-availability-requests', organizationId],
        queryFn: listPendingAvailabilityRequests,
        enabled: enabled && Boolean(organizationId),
        staleTime: 60 * 1000,
        refetchInterval: enabled ? 5 * 60 * 1000 : false,
    });
    // Quien pide se muestra por su grupo («Operador 1», decisión del dueño, 2026-12-23).
    const { memberLabel } = useOrganizationMembers();
    const requests = useMemo(
        () => (query.data ?? []).map((request) => ({ ...request, name: memberLabel(request.userId, request.name) ?? request.name })),
        [query.data, memberLabel],
    );
    return { requests, loading: query.isLoading, reload: () => query.refetch() };
};

type Target = { requestId?: string; userId?: string; note?: string | null };

/**
 * El flujo de «Repartir los leads de…» (decisión del dueño, 2026-12-01): abre la vista previa de un asesor, aprueba
 * con un plan (lo deja Ausente y mueve sus leads) o rechaza la solicitud. Lo comparten la revisión de solicitudes en
 * Conversaciones y Ajustes → Equipo; devuelve las props listas para `RedistributeLeadsDialog`.
 */
export const useLeadRedistribution = (onDone?: (result: { moved: number; approved: boolean }) => void) => {
    const queryClient = useQueryClient();
    const [target, setTarget] = useState<Target | null>(null);
    const [preview, setPreview] = useState<RedistributionPreview | null>(null);
    const [loading, setLoading] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const refreshEverything = useCallback(() => {
        void queryClient.invalidateQueries({ queryKey: ['lead-availability-requests'] });
        void queryClient.invalidateQueries({ queryKey: ['lead-availability'] });
        void queryClient.invalidateQueries({ queryKey: ['team'] });
    }, [queryClient]);

    const openFor = useCallback(async (next: Target) => {
        setTarget(next);
        setPreview(null);
        setError(null);
        setLoading(true);
        try {
            setPreview(await fetchRedistributionPreview({ requestId: next.requestId, userId: next.userId }));
        } catch (previewError) {
            setError(previewError instanceof Error ? previewError.message : 'No se pudo preparar el reparto.');
        } finally {
            setLoading(false);
        }
    }, []);

    const close = useCallback(() => {
        setTarget(null);
        setPreview(null);
        setError(null);
    }, []);

    const approve = useCallback(async (plan: RedistributionPlan, note: string, notifyByEmail: boolean) => {
        if (!target) return;
        setBusy(true);
        setError(null);
        try {
            const result = await approveAvailabilityRequest({ requestId: target.requestId, userId: target.userId }, plan, note, notifyByEmail);
            // «Avisarles por correo»: si a alguno no le llegó el aviso, quien repartió lo sabe.
            showToastNotice(describeLeadNoticeSummary(result.emailNotices));
            refreshEverything();
            close();
            onDone?.({ moved: result.moved, approved: true });
        } catch (approveError) {
            setError(approveError instanceof Error ? approveError.message : 'No se pudo aprobar.');
        } finally {
            setBusy(false);
        }
    }, [target, refreshEverything, close, onDone]);

    const reject = useCallback(async (note: string) => {
        if (!target?.requestId) return;
        setBusy(true);
        setError(null);
        try {
            await rejectAvailabilityRequest(target.requestId, note);
            refreshEverything();
            close();
            onDone?.({ moved: 0, approved: false });
        } catch (rejectError) {
            setError(rejectError instanceof Error ? rejectError.message : 'No se pudo rechazar.');
        } finally {
            setBusy(false);
        }
    }, [target, refreshEverything, close, onDone]);

    // «Avisarles por correo» viene marcada o no según Ajustes → Notificaciones (2026-12-26).
    const notifyDefault = useAdvisorAssignmentNoticeDefault();

    // El asesor que se va y a quienes se reparten sus leads, por su grupo («Operador 1», 2026-12-23).
    const { memberLabel } = useOrganizationMembers();
    const candidates = useMemo(
        () => (preview?.candidates ?? []).map((candidate) => ({
            ...candidate,
            name: memberLabel(candidate.userId, candidate.name) ?? candidate.name,
        })),
        [preview?.candidates, memberLabel],
    );

    return {
        openFor,
        close,
        dialogProps: {
            open: target !== null,
            onOpenChange: (open: boolean) => { if (!open) close(); },
            advisorName: (preview ? memberLabel(preview.userId, preview.name) : null) ?? 'el asesor',
            departingUserId: preview?.userId ?? target?.userId ?? '',
            total: preview?.leads.length ?? 0,
            candidates,
            requestNote: target?.note ?? null,
            loading,
            busy,
            error,
            notifyDefault,
            onApprove: (plan: RedistributionPlan, note: string, notifyByEmail: boolean) => void approve(plan, note, notifyByEmail),
            onReject: target?.requestId ? (note: string) => void reject(note) : undefined,
        },
    };
};
