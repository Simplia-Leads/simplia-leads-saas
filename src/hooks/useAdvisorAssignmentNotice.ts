import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/useAuth";
import { fetchAdvisorAssignmentNotice } from "@/infrastructure/supabase/OrganizationSettingsClient";

export const ADVISOR_ASSIGNMENT_NOTICE_QUERY_KEY = "advisor-assignment-notice";

/**
 * Si «Avisarle por correo» viene marcada al enviar un lead a un asesor (Ajustes → Notificaciones, 2026-12-26).
 * Marcada mientras carga o si no se puede leer: es el valor por defecto del negocio, y quien envía la puede cambiar.
 */
export const useAdvisorAssignmentNoticeDefault = (): boolean => {
    const { organizationId } = useAuth();
    const query = useQuery({
        queryKey: [ADVISOR_ASSIGNMENT_NOTICE_QUERY_KEY, organizationId],
        queryFn: () => fetchAdvisorAssignmentNotice(organizationId as string),
        enabled: Boolean(organizationId),
        staleTime: 5 * 60 * 1000,
        refetchOnWindowFocus: false,
    });
    return query.data ?? true;
};
