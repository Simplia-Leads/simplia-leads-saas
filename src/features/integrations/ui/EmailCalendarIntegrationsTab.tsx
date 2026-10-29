import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { refreshSessionBeforeLeavingApp } from "@/infrastructure/supabase/EdgeFunctionClient";
import {
    disconnectEmailCalendarProvider,
    getIntegrationsStatus,
    saveGoogleCalendarCredential,
    saveMicrosoftCredential,
    setIntegrationProviders,
} from "@/infrastructure/supabase/OrganizationIntegrationsClient";
import {
    EmailCalendarSetupPanel,
    GoogleCalendarIntegrationCard,
    MicrosoftIntegrationCard,
} from "@/shared/ui/integrations/EmailCalendarIntegrationCards";
import { buildGoogleCalendarAuthUrl, buildMicrosoftAuthUrl } from "@/features/onboarding-bre/model/onboardingBreModel";
import { isFeatureLockedForTier, type PlanTier } from "@/domain/billing/planTier";
import { PlanLockedOverlay } from "@/shared/ui/PlanLockedOverlay";

const STATUS_QUERY_KEY = ["integrations", "email-calendar-status"];

export const EmailCalendarIntegrationsTab = ({ tier }: { tier: PlanTier }) => {
    const queryClient = useQueryClient();
    const [searchParams, setSearchParams] = useSearchParams();
    const statusQuery = useQuery({
        queryKey: STATUS_QUERY_KEY,
        queryFn: getIntegrationsStatus,
    });
    const status = statusQuery.data ?? null;
    const objective = status?.operationalObjective ?? null;

    const invalidateStatus = () => void queryClient.invalidateQueries({ queryKey: STATUS_QUERY_KEY });

    useEffect(() => {
        const gcalResult = searchParams.get("gcal");
        const msResult = searchParams.get("ms");
        if (!gcalResult && !msResult) return;
        if (gcalResult === "connected") toast.success("Google Calendar y Gmail conectados");
        if (gcalResult === "error") toast.error("No se pudo conectar Google Calendar y Gmail.");
        if (msResult === "connected") toast.success("Microsoft 365 conectado");
        if (msResult === "error") toast.error("No se pudo conectar Microsoft 365.");
        invalidateStatus();
        const next = new URLSearchParams(searchParams);
        next.delete("gcal");
        next.delete("ms");
        setSearchParams(next, { replace: true });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    if (statusQuery.isLoading) {
        return (
            <div className="flex items-center gap-2 rounded-xl border bg-card p-4 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Cargando correo y calendario...
            </div>
        );
    }
    if (statusQuery.isError || !status) {
        return (
            <p className="text-sm text-destructive">
                {statusQuery.error instanceof Error ? statusQuery.error.message : "No se pudo cargar correo y calendario."}
            </p>
        );
    }

    const googleConnected = Boolean(status.googleCalendarConfigured);
    const microsoftConnected = Boolean(status.microsoftConfigured);

    // Igual que en el onboarding: token recién renovado antes de salir, porque
    // el consentimiento del proveedor puede tardar varios minutos.
    const handleConnectGoogle = async () => {
        if (!status.googleCalendarClientId || !status.googleCalendarOAuthStateToken) return;
        await refreshSessionBeforeLeavingApp();
        window.location.assign(buildGoogleCalendarAuthUrl(
            status.googleCalendarClientId,
            status.googleCalendarOAuthRedirectUrl,
            status.googleCalendarOAuthStateToken,
            objective,
        ));
    };
    const handleConnectMicrosoft = async () => {
        if (!status.microsoftTenantId || !status.microsoftClientId || !status.microsoftOAuthStateToken) return;
        await refreshSessionBeforeLeavingApp();
        window.location.assign(buildMicrosoftAuthUrl(
            status.microsoftTenantId,
            status.microsoftClientId,
            status.microsoftOAuthRedirectUrl,
            status.microsoftOAuthStateToken,
        ));
    };

    const googleCard = (
        <GoogleCalendarIntegrationCard
            objective={objective}
            configured={googleConnected}
            credentialSaved={Boolean(status.googleCalendarCredentialSaved)}
            savedClientId={status.googleCalendarClientId}
            oauthRedirectUrl={status.googleCalendarOAuthRedirectUrl}
            canConnect={Boolean(status.googleCalendarClientId && status.googleCalendarOAuthStateToken)}
            onSave={async (clientId, clientSecret) => {
                await saveGoogleCalendarCredential(clientId, clientSecret);
                invalidateStatus();
            }}
            onConnect={handleConnectGoogle}
        />
    );
    const microsoftCard = (
        <MicrosoftIntegrationCard
            objective={objective}
            configured={microsoftConnected}
            credentialSaved={Boolean(status.microsoftCredentialSaved)}
            savedClientId={status.microsoftClientId}
            savedTenantId={status.microsoftTenantId}
            connectedMailbox={status.microsoftConnectedMailbox}
            connectedDisplayName={status.microsoftConnectedDisplayName}
            oauthRedirectUrl={status.microsoftOAuthRedirectUrl}
            canConnect={Boolean(status.microsoftTenantId && status.microsoftClientId && status.microsoftOAuthStateToken)}
            onSave={async (tenantId, clientId, clientSecret) => {
                await saveMicrosoftCredential(tenantId, clientId, clientSecret);
                invalidateStatus();
            }}
            onConnect={handleConnectMicrosoft}
        />
    );

    const panel = (
        <EmailCalendarSetupPanel
            objective={objective}
            googleConnected={googleConnected}
            microsoftConnected={microsoftConnected}
            emailProvider={status.emailProvider}
            calendarProvider={status.calendarProvider}
            googleCard={googleCard}
            microsoftCard={microsoftCard}
            onChangeProviders={async (providers) => {
                await setIntegrationProviders(providers);
                invalidateStatus();
            }}
            googleCredentialSaved={Boolean(status.googleCalendarCredentialSaved)}
            microsoftCredentialSaved={Boolean(status.microsoftCredentialSaved)}
            calendarFailure={status.calendarFailure ?? null}
            onDisconnect={async (provider) => {
                await disconnectEmailCalendarProvider(provider);
                invalidateStatus();
            }}
        />
    );
    // En prueba el agendamiento es de demostración: el 403 real lo devuelve
    // organization-integrations-api al guardar credenciales.
    if (isFeatureLockedForTier(tier, "email_calendar")) {
        return (
            <PlanLockedOverlay
                title="Correo y calendario"
                description="En la prueba gratuita tu asistente no agenda de verdad: registra el interés sin crear eventos ni enviar correos. Conecta tu correo al elegir un plan."
            >
                {panel}
            </PlanLockedOverlay>
        );
    }
    return panel;
};
