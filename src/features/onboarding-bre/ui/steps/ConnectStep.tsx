import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AlertCircle, CheckCircle2, ChevronRight, CirclePlus, Loader2, RefreshCw, Save, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/useAuth";
import { fetchNotificationSettings, saveNotificationSettings, type OrganizationNotificationSettings } from "@/infrastructure/supabase/OrganizationSettingsClient";
import { getIntegrationsStatus, requestActivation, saveGoogleCalendarCredential, saveMicrosoftCredential, savePendingMetaAds, savePendingMetaCapi, setIntegrationProviders, type OrganizationIntegrationsStatus } from "@/infrastructure/supabase/OrganizationIntegrationsClient";
import { MetaWhatsAppAttributionInfo } from "@/components/meta/MetaWhatsAppAttributionInfo";
import { IntegrationGuideButton } from "@/shared/ui/integration-guide/IntegrationGuideButton";
import { StepFrame } from "@/features/onboarding-bre/ui/shared/StepFrame";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/shared/ui/forms/PasswordInput";
import { EmailCalendarSetupPanel, GoogleCalendarIntegrationCard as SharedGoogleCalendarIntegrationCard, MicrosoftIntegrationCard } from "@/shared/ui/integrations/EmailCalendarIntegrationCards";
import { OpenAiBotKeyCard } from "@/shared/ui/integrations/OpenAiBotKeyCard";
import { type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { buildConnectStepRequirements, connectStepProgress, buildGoogleCalendarAuthUrl, buildMicrosoftAuthUrl } from "@/features/onboarding-bre/model/onboardingBreModel";
import { LoadingOverlay, toSpanishError } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { N8nBotWebhookCard } from "@/features/onboarding-bre/ui/admin/aiBrainReview";
import {
    connectRequirementForStepId,
    stepIdForConnectRequirement,
    type OnboardingRouteId,
} from "@/features/onboarding-bre/model/onboardingJourney";

export const MetaAdsCard = ({
    configured,
    onSaved,
}: {
    configured: boolean;
    onSaved: () => void;
}) => {
    const [adAccountId, setAdAccountId] = useState("");
    const [longLivedToken, setLongLivedToken] = useState("");
    const [saving, setSaving] = useState(false);

    const handleSave = async () => {
        setSaving(true);
        try {
            await savePendingMetaAds(adAccountId.trim(), longLivedToken.trim());
            toast.success("Meta Ads Insights guardado");
            onSaved();
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "No se pudo guardar Meta Ads Insights.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <>
            {saving && <LoadingOverlay label="Guardando Meta Ads Insights..." />}
            <Card className="shadow-card animate-fade-in">
                <CardHeader>
                    <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
                        Meta Ads Insights
                        <Badge variant="outline" className="text-[10px] font-normal">Opcional</Badge>
                    </CardTitle>
                    <CardDescription>
                        Solo si anuncias en Meta: trae el rendimiento de tus campañas al dashboard. Necesitas el ID de
                        cuenta publicitaria y un token de larga duración.
                    </CardDescription>
                    <IntegrationGuideButton guideId="meta-ads" className="mt-2 self-start" />
                </CardHeader>
                <CardContent className="space-y-3">
                    {configured && (
                        <Alert>
                            <CheckCircle2 className="h-4 w-4" />
                            <AlertTitle>Meta Ads Insights configurado</AlertTitle>
                        </Alert>
                    )}
                    <div className="space-y-2">
                        <Label htmlFor="meta-ad-account">ID de cuenta publicitaria</Label>
                        <Input id="meta-ad-account" value={adAccountId} onChange={(event) => setAdAccountId(event.target.value)} placeholder="act_1234567890" disabled={saving} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="meta-token">Token de larga duración</Label>
                        <PasswordInput id="meta-token" autoComplete="off" value={longLivedToken} onChange={(event) => setLongLivedToken(event.target.value)} disabled={saving} />
                        <p className="text-xs text-muted-foreground">Se usa tanto para Meta Ads Insights como para Meta CAPI abajo.</p>
                    </div>
                    <Button size="sm" variant="outline" disabled={saving || !adAccountId.trim() || !longLivedToken.trim()} onClick={handleSave}>
                        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        Guardar Meta Ads Insights
                    </Button>
                </CardContent>
            </Card>
        </>
    );
};

export const MetaCapiCard = ({
    project,
    adsConfigured,
    configured,
    onSaved,
}: {
    project: OnboardingBreProjectV1;
    adsConfigured: boolean;
    configured: boolean;
    onSaved: () => void;
}) => {
    const [datasetId, setDatasetId] = useState("");
    // La cuenta de WhatsApp es opcional: es lo que luego permite saber de que anuncio vino
    // cada cliente. Si se deja vacia, el negocio la puede agregar despues desde Integraciones.
    const [whatsappAccountId, setWhatsappAccountId] = useState("");
    const [saving, setSaving] = useState(false);
    const websiteUrl = project.sources.find((source) => source.type === "website")?.url || "";

    const handleSave = async () => {
        if (!websiteUrl) return;
        setSaving(true);
        try {
            await savePendingMetaCapi(datasetId.trim(), websiteUrl, project.name, whatsappAccountId.trim());
            toast.success("Meta CAPI guardado");
            onSaved();
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "No se pudo guardar Meta CAPI.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <>
            {saving && <LoadingOverlay label="Guardando Meta CAPI..." />}
            <Card className="shadow-card animate-fade-in">
                <CardHeader>
                    <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
                        Meta CAPI
                        <Badge variant="outline" className="text-[10px] font-normal">Opcional</Badge>
                    </CardTitle>
                    <CardDescription>
                        Solo si anuncias en Meta: avisa a Meta cuando un lead agenda o compra. Necesitas el Dataset ID
                        de Conversions API — reutiliza el mismo token de arriba.
                        {!adsConfigured && " · Guarda primero Meta Ads Insights (el token)."}
                        {!websiteUrl && " · Este proyecto no tiene sitio web registrado en Fuentes."}
                    </CardDescription>
                    <IntegrationGuideButton guideId="meta-capi" className="mt-2 self-start" />
                </CardHeader>
                <CardContent className="space-y-3">
                    {configured && (
                        <Alert>
                            <CheckCircle2 className="h-4 w-4" />
                            <AlertTitle>Meta CAPI configurado</AlertTitle>
                        </Alert>
                    )}
                    <div className="space-y-2">
                        <Label htmlFor="meta-dataset-id">Dataset ID</Label>
                        <Input id="meta-dataset-id" value={datasetId} onChange={(event) => setDatasetId(event.target.value)} disabled={!websiteUrl || saving} />
                    </div>
                    <div className="space-y-2">
                        <div className="flex items-center gap-1.5">
                            <Label htmlFor="meta-waba-id">Cuenta de WhatsApp</Label>
                            <Badge variant="outline" className="text-[10px] font-normal">Opcional</Badge>
                            <MetaWhatsAppAttributionInfo />
                        </div>
                        <Input
                            id="meta-waba-id"
                            value={whatsappAccountId}
                            onChange={(event) => setWhatsappAccountId(event.target.value)}
                            placeholder="Ejemplo: 1373881631540826"
                            disabled={!websiteUrl || saving}
                        />
                        <p className="text-xs text-muted-foreground">
                            Si la llenas, Meta puede relacionar cada cita y cada venta con el anuncio del que
                            salió el cliente. La puedes agregar o cambiar después desde Integraciones.
                        </p>
                    </div>
                    <p className="text-xs text-muted-foreground">
                        event_source_url y system_name se completan automáticamente: {websiteUrl || "sin sitio web"} / {project.name}.
                    </p>
                    <Button size="sm" variant="outline" disabled={!websiteUrl || saving || !datasetId.trim() || !adsConfigured} onClick={handleSave}>
                        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        Guardar Meta CAPI
                    </Button>
                </CardContent>
            </Card>
        </>
    );
};

export const NotificationEmailsCard = ({
    organizationId,
    initial,
    onSaved,
}: {
    organizationId: string | null;
    initial: OrganizationNotificationSettings | null;
    onSaved: () => void;
}) => {
    const [doubts, setDoubts] = useState(initial?.doubtsEmail ?? "");
    const [errorEmail, setErrorEmail] = useState(initial?.errorEmail ?? "");
    const [cancellation, setCancellation] = useState(initial?.cancellationEmail ?? "");
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        setDoubts(initial?.doubtsEmail ?? "");
        setErrorEmail(initial?.errorEmail ?? "");
        setCancellation(initial?.cancellationEmail ?? "");
    }, [initial]);

    const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
    const canSave = emailOk(doubts) && emailOk(errorEmail) && emailOk(cancellation);

    const handleSave = async () => {
        if (!organizationId) return;
        setSaving(true);
        try {
            await saveNotificationSettings(organizationId, {
                doubtsEmail: doubts.trim() || null,
                errorEmail: errorEmail.trim() || null,
                cancellationEmail: cancellation.trim() || null,
            });
            toast.success("Correos de notificación guardados");
            onSaved();
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "No se pudieron guardar los correos.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <Card className="shadow-card animate-fade-in">
            <CardHeader>
                <CardTitle className="text-lg">Correos de notificación</CardTitle>
                <CardDescription>
                    ¿A qué correo del negocio llega cada aviso del asistente? Puedes usar el mismo para los tres.
                    Los avisos se envían desde el proveedor de correo activo de tu negocio.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
                <div className="space-y-2">
                    <Label htmlFor="notif-doubts-ob">Leads con dudas / piden asesor</Label>
                    <Input id="notif-doubts-ob" type="email" placeholder="ventas@tunegocio.com" value={doubts} onChange={(e) => setDoubts(e.target.value)} disabled={saving} />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="notif-error-ob">Errores del asistente</Label>
                    <Input id="notif-error-ob" type="email" placeholder="soporte@tunegocio.com" value={errorEmail} onChange={(e) => setErrorEmail(e.target.value)} disabled={saving} />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="notif-cancel-ob">Cancelaciones de cita/reunión</Label>
                    <Input id="notif-cancel-ob" type="email" placeholder="agenda@tunegocio.com" value={cancellation} onChange={(e) => setCancellation(e.target.value)} disabled={saving} />
                </div>
                <Button size="sm" disabled={saving || !canSave} onClick={handleSave}>
                    {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    Guardar correos
                </Button>
            </CardContent>
        </Card>
    );
};

export const AccordionStepCard = ({
    label,
    isDone,
    isActive,
    isOptional = false,
    onReopen,
    children,
}: {
    label: string;
    isDone: boolean;
    isActive: boolean;
    /** Opcional: se lista siempre plegada, nunca se abre sola ni bloquea el paso. */
    isOptional?: boolean;
    onReopen: () => void;
    children: ReactNode;
}) => {
    if (isActive) return <>{children}</>;
    // Una obligatoria pendiente no se lista: el acordeón ya la abrió arriba.
    // Una opcional pendiente SÍ, para que el negocio sepa que existe y pueda
    // configurarla ahora si quiere, sin que le estorbe si no anuncia en Meta.
    if (!isDone && !isOptional) return null;
    return (
        <button
            type="button"
            onClick={onReopen}
            className="flex w-full items-center justify-between rounded-lg border bg-muted/30 px-4 py-3 text-sm transition-colors hover:bg-muted/50"
        >
            <span className="flex items-center gap-2 font-medium">
                {isDone
                    ? <CheckCircle2 className="h-4 w-4 text-primary" />
                    : <CirclePlus className="h-4 w-4 text-muted-foreground" />}
                {label}
                {isOptional && !isDone ? (
                    <Badge variant="outline" className="text-[10px] font-normal">Opcional</Badge>
                ) : null}
            </span>
            <span className="text-muted-foreground">{isDone ? "Configurado" : "Configurar"}</span>
        </button>
    );
};

export const ConnectStep = ({
    project,
    routeId,
    onRouteChange,
}: {
    project: OnboardingBreProjectV1;
    routeId: OnboardingRouteId;
    onRouteChange: (routeId: OnboardingRouteId, options?: { replace?: boolean }) => void;
}) => {
    const navigate = useNavigate();
    const { refreshOnboardingStatus, role, organizationId, isAdminViewingAs, accessState } = useAuth();
    const queryClient = useQueryClient();
    // Bajo "Entrar como administrador" (view-as) el admin opera sobre la
    // organización del negocio (organizationId ya resuelve a la suya, ver
    // AuthContext), así que debe ver las 4 integraciones reales — no el aviso
    // "se gestiona desde el portal interno" pensado solo para cuando el admin
    // navega directo sin una organización propia.
    const isPlatformAdmin = role === "platform_admin" && !isAdminViewingAs;
    const statusQueryKey = ["onboarding-bre", "integrations-status"];
    const statusQuery = useQuery<OrganizationIntegrationsStatus>({
        queryKey: statusQueryKey,
        queryFn: getIntegrationsStatus,
        // platform_admin no tiene organización propia: su estado no existe y
        // consultarlo solo genera 403 — todo lo suyo se gestiona en /admin.
        enabled: !isPlatformAdmin,
        // Chatwoot lo activa Simplia desde /admin. Un token guardado no basta:
        // seguir sondeando hasta que la sincronización inicial inicie la prueba.
        refetchInterval: (query) => (query.state.data?.dashboardActive ? false : 30000),
    });
    const status = statusQuery.data || null;
    const invalidateStatus = () => queryClient.invalidateQueries({ queryKey: statusQueryKey });

    const [searchParams, setSearchParams] = useSearchParams();
    useEffect(() => {
        const gcalResult = searchParams.get("gcal");
        if (!gcalResult) return;
        if (gcalResult === "connected") {
            toast.success("Google Calendar y Gmail conectados");
            invalidateStatus();
        } else if (gcalResult === "error") {
            toast.error("No se pudo conectar Google Calendar y Gmail. Intenta de nuevo.");
        }
        // Si el paso se había reabierto manualmente antes de ir a Google (para
        // reconectar), soltar el anclaje al volver — si no, el acordeón se
        // queda mostrando este paso ya completado en vez de avanzar solo al
        // siguiente pendiente (ver AccordionStepCard/activeKey más abajo).
        setManualActiveKey(null);
        const next = new URLSearchParams(searchParams);
        next.delete("gcal");
        setSearchParams(next, { replace: true });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        const microsoftResult = searchParams.get("ms");
        if (!microsoftResult) return;
        if (microsoftResult === "connected") {
            toast.success("Microsoft 365 conectado");
            invalidateStatus();
        } else if (microsoftResult === "error") {
            toast.error("No se pudo conectar Microsoft 365. Intenta de nuevo.");
        }
        setManualActiveKey(null);
        const next = new URLSearchParams(searchParams);
        next.delete("ms");
        setSearchParams(next, { replace: true });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const chatwootConfigured = Boolean(status?.chatwootConfigured);
    // hasOperationalDashboardAccess(accessState) used to be OR'd in here as a
    // fallback, but get_my_access_state() has the same billing-only shortcut
    // as organization_has_operational_access() (see getStatusForOrg's fix):
    // it reports accessAllowed=true for any org with an active/past_due
    // subscription regardless of whether Chatwoot is connected. That silently
    // reintroduced "¡Tu dashboard está activo!" before Simplia had connected
    // anything for orgs whose subscription is active without going through
    // the trial flow. status?.dashboardActive (server, Chatwoot-aware) is the
    // only signal this step should trust.
    const dashboardActive = Boolean(status?.dashboardActive);
    const metaAdsConfigured = Boolean(status?.metaAdsConfigured);
    const metaCapiConfigured = Boolean(status?.metaCapiConfigured);
    const googleCalendarConfigured = Boolean(status?.googleCalendarConfigured);
    const microsoftConfigured = Boolean(status?.microsoftConfigured);
    const emailProvider = status?.emailProvider ?? "google";
    const calendarProvider = status?.calendarProvider ?? "google";
    const objective = project.operationalObjective?.objective ?? null;
    const notifQueryKey = ["onboarding-bre", "notification-emails"];
    const notifQuery = useQuery({
        queryKey: notifQueryKey,
        queryFn: () => fetchNotificationSettings(organizationId as string),
        enabled: !isPlatformAdmin && Boolean(organizationId),
    });
    const notificationsConfigured = Boolean(
        notifQuery.data?.errorEmail && notifQuery.data?.doubtsEmail && notifQuery.data?.cancellationEmail,
    );
    const openaiBotConfigured = Boolean(status?.openaiBotConfigured);
    const requirements = buildConnectStepRequirements(
        {
            metaAdsConfigured,
            metaCapiConfigured,
            googleCalendarConfigured,
            microsoftConfigured,
            emailProvider,
            calendarProvider,
            notificationsConfigured,
            openaiBotConfigured,
        },
        objective,
    );
    // Solo las obligatorias deciden si el paso está completo: Meta Ads y Meta
    // CAPI son opcionales (SL-PMO-014) y se configuran, si el negocio anuncia
    // en Meta, desde /integraciones cuando quiera.
    const progress = connectStepProgress(requirements);
    const clientIntegrationsDone = progress.complete;
    const [manualActiveKey, setManualActiveKey] = useState<string | null>(null);
    // El acordeón avanza solo por las obligatorias; una opcional únicamente se
    // abre si el negocio la pulsa a propósito.
    const firstRequiredPending = requirements.find((item) => !item.optional && !item.done)?.key ?? null;
    const requestedRequirement = connectRequirementForStepId(routeId);
    const requestedItem = requestedRequirement ? requirements.find((item) => item.key === requestedRequirement) : null;
    const requestedMetaItem = routeId === "activate.meta"
        ? requirements.find((item) => item.optional && !item.done) ?? requirements.find((item) => item.key === "metaAds")
        : null;
    const activeKey = manualActiveKey
        ?? firstRequiredPending
        ?? requestedMetaItem?.key
        ?? (requestedItem && (!requestedItem.done || requestedItem.optional) ? requestedItem.key : null);
    const handleStepSaved = () => {
        invalidateStatus();
        setManualActiveKey(null);
    };

    // El gate central se refresca solo cuando el servidor confirma acceso
    // operativo. Guardar el token no equivale a iniciar la prueba.
    useEffect(() => {
        if (status?.dashboardActive) void refreshOnboardingStatus();
    }, [status?.dashboardActive, refreshOnboardingStatus]);

    // Estado final: el negocio completó sus integraciones → avisar a
    // Simplia (idempotente en el servidor) para la configuración manual.
    const activationRequested = useRef(false);
    useEffect(() => {
        if (isPlatformAdmin) return;
        if (clientIntegrationsDone && routeId === "activate.waiting" && !dashboardActive && !activationRequested.current) {
            activationRequested.current = true;
            requestActivation().catch((err) => {
                activationRequested.current = false;
                console.error("No se pudo solicitar la activación:", err);
            });
        }
    }, [clientIntegrationsDone, dashboardActive, isPlatformAdmin, routeId]);

    useEffect(() => {
        if (isPlatformAdmin || manualActiveKey || statusQuery.isLoading || !status) return;
        const activationAlreadyPending = !isAdminViewingAs && accessState?.status === "activation_pending";
        const nextRoute: OnboardingRouteId = activationAlreadyPending
            ? "activate.waiting"
            : !clientIntegrationsDone && firstRequiredPending
            ? stepIdForConnectRequirement(firstRequiredPending)
            : clientIntegrationsDone && routeId !== "activate.meta" && routeId !== "activate.waiting"
                ? "activate.meta"
                : routeId;
        if (nextRoute !== routeId) onRouteChange(nextRoute, { replace: true });
    }, [accessState?.status, clientIntegrationsDone, firstRequiredPending, isAdminViewingAs, isPlatformAdmin, manualActiveKey, onRouteChange, routeId, status, statusQuery.isLoading]);

    if (isPlatformAdmin) {
        // Vista para Simplia: aquí no hay nada que llenar — las credenciales
        // del negocio se gestionan desde el portal interno.
        return (
            <div className="mx-auto max-w-2xl space-y-6 animate-fade-in">
                <Alert>
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>Se gestiona desde el portal interno</AlertTitle>
                    <AlertDescription>
                        La bandeja de conversaciones y las integraciones de este negocio se activan desde el portal interno de Simplia.
                    </AlertDescription>
                </Alert>
                <Button asChild>
                    <Link to="/admin">Abrir portal interno</Link>
                </Button>
                <N8nBotWebhookCard project={project} />
            </div>
        );
    }

    if (statusQuery.isLoading) {
        return <div className="flex items-center justify-center gap-2 py-24 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /> Cargando integraciones...</div>;
    }

    if (statusQuery.error) {
        return (
            <div className="mx-auto max-w-2xl space-y-6 animate-fade-in">
                <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>No se pudo cargar el estado</AlertTitle>
                    <AlertDescription>{toSpanishError(statusQuery.error.message)}</AlertDescription>
                </Alert>
            </div>
        );
    }

    // Estado final alcanzado: todo lo del cliente está listo. Simplia
    // termina la configuración (Chatwoot) y el dashboard se habilita solo.
    if (dashboardActive || (clientIntegrationsDone && routeId === "activate.waiting")) {
        return (
            <div className="mx-auto max-w-2xl space-y-6 animate-fade-in">
                <Card className="shadow-card">
                    <CardHeader>
                        <div className="flex items-center gap-3">
                            <div className="rounded-full bg-primary/10 p-3">
                                {dashboardActive
                                    ? <CheckCircle2 className="h-6 w-6 text-primary" />
                                    : <Sparkles className="h-6 w-6 text-primary" />}
                            </div>
                            <div>
                                <CardTitle className="text-xl">
                                    {dashboardActive ? "¡Tu dashboard está activo!" : "¡Todo listo de tu parte!"}
                                </CardTitle>
                                <CardDescription>
                                    {dashboardActive
                                        ? "El equipo de Simplia terminó de configurar tu plataforma."
                                        : chatwootConfigured
                                            ? "La bandeja de conversaciones ya está conectada; falta completar la sincronización inicial."
                                            : "Nuestros técnicos están configurando tu dashboard."}
                                </CardDescription>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        {dashboardActive ? (
                            <div className="flex justify-end">
                                <Button onClick={async () => {
                                    await refreshOnboardingStatus();
                                    navigate("/", { replace: true });
                                }}>
                                    Ir al dashboard
                                    <ChevronRight className="ml-2 h-4 w-4" />
                                </Button>
                            </div>
                        ) : (
                            <>
                                <p className="text-sm text-muted-foreground">
                                    Completaste tus {progress.total} integraciones obligatorias
                                    ({requirements.filter((item) => !item.optional).map((item) => item.label).join(", ")})
                                    y ya avisamos a nuestro equipo.
                                    Estamos creando la cuenta de mensajería de tu negocio y conectándola con tu asistente —
                                    te avisaremos por correo cuando tu dashboard esté activo (normalmente en unas horas).
                                    Si anuncias en Meta, podrás conectar Meta Ads y Meta CAPI desde <strong>Integraciones</strong>
                                    {" "}en cuanto tu dashboard esté listo.
                                </p>
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <span className="flex items-center gap-2 text-sm text-muted-foreground">
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                        En configuración por el equipo de Simplia
                                    </span>
                                    <Button type="button" variant="outline" size="sm" disabled={statusQuery.isFetching} onClick={() => void statusQuery.refetch()}>
                                        <RefreshCw className="mr-2 h-4 w-4" />
                                        Actualizar estado
                                    </Button>
                                </div>
                            </>
                        )}
                    </CardContent>
                </Card>
                {isPlatformAdmin && <N8nBotWebhookCard project={project} />}
            </div>
        );
    }

    const missingLabel = progress.missingLabels.length
        ? `Falta completar: ${progress.missingLabels.join(", ")}.`
        : "";
    const handleConnectGoogle = () => {
        if (!status?.googleCalendarClientId || !status.googleCalendarOAuthStateToken) return;
        window.location.assign(buildGoogleCalendarAuthUrl(
            status.googleCalendarClientId,
            status.googleCalendarOAuthRedirectUrl,
            status.googleCalendarOAuthStateToken,
            objective,
        ));
    };
    const handleConnectMicrosoft = () => {
        if (!status?.microsoftTenantId || !status.microsoftClientId || !status.microsoftOAuthStateToken) return;
        window.location.assign(buildMicrosoftAuthUrl(
            status.microsoftTenantId,
            status.microsoftClientId,
            status.microsoftOAuthRedirectUrl,
            status.microsoftOAuthStateToken,
        ));
    };
    const googleIntegrationCard = (
        <SharedGoogleCalendarIntegrationCard
            objective={objective}
            configured={googleCalendarConfigured}
            credentialSaved={Boolean(status?.googleCalendarCredentialSaved)}
            savedClientId={status?.googleCalendarClientId ?? null}
            oauthRedirectUrl={status?.googleCalendarOAuthRedirectUrl ?? ""}
            canConnect={Boolean(status?.googleCalendarClientId && status?.googleCalendarOAuthStateToken)}
            onSave={async (clientId, clientSecret) => {
                await saveGoogleCalendarCredential(clientId, clientSecret);
                handleStepSaved();
            }}
            onConnect={handleConnectGoogle}
        />
    );
    const microsoftIntegrationCard = (
        <MicrosoftIntegrationCard
            objective={objective}
            configured={microsoftConfigured}
            credentialSaved={Boolean(status?.microsoftCredentialSaved)}
            savedClientId={status?.microsoftClientId ?? null}
            savedTenantId={status?.microsoftTenantId ?? null}
            connectedMailbox={status?.microsoftConnectedMailbox ?? null}
            connectedDisplayName={status?.microsoftConnectedDisplayName ?? null}
            oauthRedirectUrl={status?.microsoftOAuthRedirectUrl ?? ""}
            canConnect={Boolean(status?.microsoftTenantId && status?.microsoftClientId && status?.microsoftOAuthStateToken)}
            onSave={async (tenantId, clientId, clientSecret) => {
                await saveMicrosoftCredential(tenantId, clientId, clientSecret);
                handleStepSaved();
            }}
            onConnect={handleConnectMicrosoft}
        />
    );
    const stepBodies: Record<string, ReactNode> = {
        metaAds: <MetaAdsCard configured={metaAdsConfigured} onSaved={handleStepSaved} />,
        metaCapi: <MetaCapiCard project={project} adsConfigured={metaAdsConfigured} configured={metaCapiConfigured} onSaved={handleStepSaved} />,
        emailCalendar: (
            <EmailCalendarSetupPanel
                objective={objective}
                googleConnected={googleCalendarConfigured}
                microsoftConnected={microsoftConfigured}
                emailProvider={emailProvider}
                calendarProvider={calendarProvider}
                googleCard={googleIntegrationCard}
                microsoftCard={microsoftIntegrationCard}
                onChangeProviders={async (providers) => {
                    await setIntegrationProviders(providers);
                    handleStepSaved();
                }}
            />
        ),
        openaiBot: <OpenAiBotKeyCard configured={openaiBotConfigured} onSaved={handleStepSaved} />,
        notifications: (
            <NotificationEmailsCard
                organizationId={organizationId ?? null}
                initial={notifQuery.data ?? null}
                onSaved={() => {
                    queryClient.invalidateQueries({ queryKey: notifQueryKey });
                    handleStepSaved();
                }}
            />
        ),
    };

    return (
        <StepFrame>
        <div className="space-y-6 animate-fade-in">
            <div>
                <p className="text-sm text-muted-foreground">
                    Completa las {progress.total} conexiones obligatorias. Cada una tiene su guía paso a paso. Al terminar,
                    nuestro equipo hace la configuración final y te avisamos por correo cuando tu asistente esté activo.
                </p>
                <div className="mt-3 flex items-center gap-3">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full gradient-primary transition-all duration-500" style={{ width: `${(progress.done / progress.total) * 100}%` }} /></div>
                    <span className="whitespace-nowrap text-sm font-medium text-muted-foreground">{progress.done}/{progress.total}</span>
                </div>
            </div>

            {isPlatformAdmin && <N8nBotWebhookCard project={project} />}

            {requirements.map((item) => (
                <AccordionStepCard
                    key={item.key}
                    label={item.label}
                    isDone={item.done}
                    isActive={activeKey === item.key}
                    isOptional={item.optional}
                    onReopen={() => setManualActiveKey(item.key)}
                >
                    {stepBodies[item.key]}
                </AccordionStepCard>
            ))}

            <p className="text-sm text-muted-foreground">
                Meta Ads Insights y Meta CAPI son opcionales: solo sirven si anuncias en Meta, y puedes configurarlos
                cuando quieras desde <strong>Integraciones</strong> una vez tengas tu dashboard activo.
            </p>

            {clientIntegrationsDone && routeId === "activate.meta" && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-4">
                    <div>
                        <p className="font-semibold text-[#071D4F]">Meta es opcional</p>
                        <p className="text-sm text-muted-foreground">Puedes conectarlo ahora o continuar sin Meta y hacerlo después desde Integraciones.</p>
                    </div>
                    <Button type="button" className="min-h-11" onClick={() => onRouteChange("activate.waiting")}>
                        {metaAdsConfigured || metaCapiConfigured ? "Continuar a activación" : "Omitir Meta y activar"}
                        <ChevronRight className="ml-2 h-4 w-4" />
                    </Button>
                </div>
            )}

            <div className="flex justify-end">
                <p className="text-sm text-muted-foreground" role="status">{missingLabel}</p>
            </div>
        </div>
        </StepFrame>
    );
};
