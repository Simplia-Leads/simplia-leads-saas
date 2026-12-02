import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/useAuth";
import { canManageOrganization } from "@/domain/auth/permissions";
import { OPENAI_BILLING_URL, summarizeAssistantIncidents } from "@/domain/lead/leadCard";
import { leadCardClient } from "@/infrastructure/supabase/LeadCardClient";
import { leadsToAttendHref } from "@/shared/conversation/conversationsView";

/**
 * Aviso fijo cuando el asistente no pudo responder en las últimas 24 horas. El cliente ya recibió una disculpa, pero
 * el negocio es el único que puede arreglar su clave de OpenAI. En la prueba gratuita la clave es de Simplia, así
 * que no se le pide nada.
 *
 * Sin saldo o clave inválida (2026-12-02) es URGENTE: el asistente no le responde a nadie hasta que lo arreglen, y
 * Simplia ya no recibe esa alerta. Por eso el botón principal lleva directo a resolverlo.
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
        <div
            role="alert"
            className={`flex flex-col gap-3 border-b px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6 ${
                summary.urgent ? "border-rose-300 bg-rose-100 text-rose-950" : "border-rose-200 bg-rose-50 text-rose-900"
            }`}
        >
            <span className="flex items-start gap-2">
                <AlertTriangle className={`mt-0.5 shrink-0 ${summary.urgent ? "h-5 w-5 text-rose-700" : "h-4 w-4"}`} />
                <span>
                    {summary.title && <strong className="block text-base font-semibold">{summary.title}</strong>}
                    {summary.message}
                </span>
            </span>
            <span className="flex shrink-0 flex-wrap gap-2">
                {summary.cause === "no_credit" && (
                    <Button asChild size="sm" variant="destructive">
                        <a href={OPENAI_BILLING_URL} target="_blank" rel="noreferrer">
                            Recargar saldo en OpenAI
                            <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                        </a>
                    </Button>
                )}
                {summary.cause === "invalid_key" && (
                    <Button asChild size="sm" variant="destructive">
                        <Link to="/asistente-de-ventas?tab=cuenta">Cambiar la clave</Link>
                    </Button>
                )}
                <Button asChild variant="outline" size="sm" className="bg-background">
                    {/* Esos clientes están en Conversaciones → Leads por atender desde el 2026-12-01. */}
                    <Link to={leadsToAttendHref()}>Ver esos clientes</Link>
                </Button>
            </span>
        </div>
    );
};
