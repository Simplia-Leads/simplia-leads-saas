import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/useAuth";
import { canManageOrganization } from "@/domain/auth/permissions";
import { summarizeAssistantIncidents } from "@/domain/lead/leadCard";
import { leadCardClient } from "@/infrastructure/supabase/LeadCardClient";
import { leadsToAttendHref } from "@/shared/conversation/conversationsView";

/**
 * Aviso fijo cuando el asistente no pudo responder en las últimas 24 horas. El cliente ya recibió una disculpa, pero
 * el negocio es el único que puede arreglar su clave de OpenAI. En la prueba gratuita la clave es de Simplia, así
 * que no se le pide nada.
 */
export const AssistantIncidentBanner = () => {
    const { role, isAdminViewingAs, planTier, organizationId } = useAuth();
    const canManage = canManageOrganization(role) || isAdminViewingAs;
    const enabled = canManage && Boolean(organizationId) && (planTier !== "trial" || isAdminViewingAs);
    const { data } = useQuery({
        queryKey: ["assistant-incidents", organizationId],
        queryFn: () => leadCardClient.listRecentAssistantIncidents(organizationId as string),
        enabled,
        staleTime: 60_000,
        refetchInterval: 5 * 60_000,
    });
    const summary = summarizeAssistantIncidents(data ?? []);
    if (!enabled || !summary) return null;

    return (
        <div role="alert" className="flex flex-col gap-2 border-b border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <span className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                {summary.message}
            </span>
            <Button asChild variant="outline" size="sm" className="shrink-0 bg-background">
                {/* Esos clientes están en Conversaciones → Leads para atender desde el 2026-12-01. */}
                <Link to={leadsToAttendHref()}>Ver esos clientes</Link>
            </Button>
        </div>
    );
};
