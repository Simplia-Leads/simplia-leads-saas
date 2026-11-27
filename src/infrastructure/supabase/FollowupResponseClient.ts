import { supabase } from "@/lib/supabase";
import type { ResponseMetricsRow, ResponseMetricsScope } from "@/domain/followup/responseMetrics";

type ResponseMetricsDbRow = {
    scope: ResponseMetricsScope;
    advisor_user_id: string | null;
    advisor_name: string | null;
    leads: number;
    answered: number;
    assistant_only: number;
    waiting: number;
    never_queued: number;
    with_advisor: number;
    customer_wait_avg_seconds: number | null;
    customer_wait_median_seconds: number | null;
    customer_wait_samples: number;
    advisor_time_avg_seconds: number | null;
    advisor_time_median_seconds: number | null;
    advisor_time_samples: number;
};

type AdvisorDbRow = {
    user_id: string;
    display_name: string | null;
    open_leads: number;
};

export interface AssignmentAdvisor {
    userId: string;
    displayName: string;
    openLeads: number;
}

/**
 * Los tiempos de respuesta de Seguimiento y la lista de asesores del filtro.
 *
 * Todo pasa por funciones `security definer` y no por PostgREST directo, por dos razones:
 * `public.user_profiles` tiene RLS de «solo yo» (el navegador no puede resolver el nombre de otra
 * persona), y los mensajes no están en la instantánea del dashboard (`ConversationMapper` deja
 * `messages: []`), así que el cálculo tiene que ocurrir en la base.
 */
export const followupResponseClient = {
    async fetchResponseMetrics(
        organizationId: string,
        from: Date | null,
        to: Date | null,
        queueLabels: string[],
    ): Promise<ResponseMetricsRow[]> {
        const { data, error } = await supabase.rpc("followup_response_metrics", {
            p_organization_id: organizationId,
            p_from: from ? from.toISOString() : null,
            p_to: to ? to.toISOString() : null,
            // Vacío se manda como null: la función lo resuelve al estándar, igual que
            // `normalizeStructuralTagArray` en el frontend.
            p_queue_labels: queueLabels.length ? queueLabels : null,
        });
        if (error) throw error;
        return ((data || []) as ResponseMetricsDbRow[]).map((row) => ({
            scope: row.scope,
            advisorUserId: row.advisor_user_id,
            advisorName: row.advisor_name,
            leads: Number(row.leads),
            answered: Number(row.answered),
            assistantOnly: Number(row.assistant_only),
            waiting: Number(row.waiting),
            neverQueued: Number(row.never_queued),
            withAdvisor: Number(row.with_advisor),
            customerWait: {
                averageSeconds: row.customer_wait_avg_seconds,
                medianSeconds: row.customer_wait_median_seconds,
                samples: Number(row.customer_wait_samples),
            },
            advisorTime: {
                averageSeconds: row.advisor_time_avg_seconds,
                medianSeconds: row.advisor_time_median_seconds,
                samples: Number(row.advisor_time_samples),
            },
        }));
    },

    async listAdvisors(organizationId: string): Promise<AssignmentAdvisor[]> {
        const { data, error } = await supabase.rpc("lead_assignment_advisors", {
            p_organization_id: organizationId,
        });
        if (error) throw error;
        return ((data || []) as AdvisorDbRow[]).map((row) => ({
            userId: row.user_id,
            displayName: row.display_name?.trim() || "Asesor",
            openLeads: Number(row.open_leads),
        }));
    },
};
