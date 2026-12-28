import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { createPortal } from "react-dom";
import { AlertCircle, BarChart3, Bot, CheckCircle2, ChevronLeft, ChevronRight, Globe2, KeyRound, Loader2, LogOut, Mail, MessageSquareText, RefreshCw, Save, Send, ShieldCheck, Sparkles, Target } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/useAuth";
import { refreshSessionBeforeLeavingApp } from "@/infrastructure/supabase/EdgeFunctionClient";
import { fetchNotificationSettings, saveNotificationSettings, type OrganizationNotificationSettings } from "@/infrastructure/supabase/OrganizationSettingsClient";
import { getIntegrationsStatus, requestActivation, saveBotOpenAiKey, saveGoogleCalendarCredential, saveMicrosoftCredential, savePendingMetaAds, savePendingMetaCapi, savePendingTelegram, savePendingWebsite, setIntegrationProviders, type OrganizationIntegrationsStatus } from "@/infrastructure/supabase/OrganizationIntegrationsClient";
import { MetaWhatsAppAttributionInfo } from "@/components/meta/MetaWhatsAppAttributionInfo";
import { IntegrationGuideButton } from "@/shared/ui/integration-guide/IntegrationGuideButton";
import { SubStepNav } from "@/shared/ui/onboarding/SubStepNav";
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
import { WebsiteInstallationGuideButton } from "@/shared/ui/integrations/WebsiteInstallationGuideButton";
import { BrandPattern, BrandWordmark } from "@/shared/ui/brand";
import { type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { buildConnectStepRequirements, connectStepProgress, buildGoogleCalendarAuthUrl, buildMicrosoftAuthUrl, isEmailProviderConnected } from "@/features/onboarding-bre/model/onboardingBreModel";
import { LoadingOverlay, toSpanishError } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { N8nBotWebhookCard } from "@/features/onboarding-bre/ui/admin/aiBrainReview";
import {
    connectSlideRoutesFor,
    connectRequirementForStepId,
    stepIdForConnectRequirement,
    type OnboardingRouteId,
} from "@/features/onboarding-bre/model/onboardingJourney";
import { BotCostEstimateCard } from "@/shared/ui/integrations/BotCostEstimateCard";
import { getBotCostEstimate } from "@/infrastructure/supabase/BotCostEstimateClient";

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

const PendingTelegramCard = ({ configured, onSaved }: { configured: boolean; onSaved: () => void }) => {
    const [name, setName] = useState("Telegram");
    const [botToken, setBotToken] = useState("");
    const [saving, setSaving] = useState(false);
    return (
        <Card className="shadow-card animate-fade-in">
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">Telegram <Badge variant="outline">Opcional</Badge></CardTitle>
                <CardDescription>Si ya tienes un bot de BotFather, déjalo preparado. Simplia creará el canal cuando active tu cuenta.</CardDescription>
                <IntegrationGuideButton guideId="telegram" label="Ver manual paso a paso" className="mt-2 self-start" />
            </CardHeader>
            <CardContent className="space-y-3">
                {configured && <Alert><CheckCircle2 className="h-4 w-4" /><AlertTitle>Telegram preparado</AlertTitle></Alert>}
                <div className="space-y-2"><Label htmlFor="telegram-name-ob">Nombre del canal</Label><Input id="telegram-name-ob" value={name} onChange={(event) => setName(event.target.value)} disabled={saving} /></div>
                <div className="space-y-2"><Label htmlFor="telegram-token-ob">Token de BotFather</Label><PasswordInput id="telegram-token-ob" value={botToken} onChange={(event) => setBotToken(event.target.value)} autoComplete="off" disabled={saving} /></div>
                <Button type="button" size="sm" variant="outline" disabled={saving || !botToken.trim()} onClick={async () => {
                    setSaving(true);
                    try { await savePendingTelegram(name.trim(), botToken.trim()); toast.success("Telegram quedó preparado"); onSaved(); }
                    catch (error) { toast.error(error instanceof Error ? error.message : "No se pudo preparar Telegram."); }
                    finally { setSaving(false); }
                }}><Send className="mr-2 h-4 w-4" />Guardar Telegram</Button>
            </CardContent>
        </Card>
    );
};

const PendingWebsiteCard = ({ configured, initialUrl, onSaved }: { configured: boolean; initialUrl: string; onSaved: () => void }) => {
    const [name, setName] = useState("Sitio web");
    const [websiteUrl, setWebsiteUrl] = useState(initialUrl);
    const [saving, setSaving] = useState(false);
    return (
        <Card className="shadow-card animate-fade-in">
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">Sitio web <Badge variant="outline">Opcional</Badge></CardTitle>
                <CardDescription>Prepara el chat para tu página. Cuando se active tu cuenta podrás copiar el código del widget desde Integraciones.</CardDescription>
                <WebsiteInstallationGuideButton className="mt-2 self-start" />
            </CardHeader>
            <CardContent className="space-y-3">
                {configured && <Alert><CheckCircle2 className="h-4 w-4" /><AlertTitle>Sitio web preparado</AlertTitle></Alert>}
                <div className="space-y-2"><Label htmlFor="website-name-ob">Nombre del canal</Label><Input id="website-name-ob" value={name} onChange={(event) => setName(event.target.value)} disabled={saving} /></div>
                <div className="space-y-2"><Label htmlFor="website-url-ob">URL del sitio</Label><Input id="website-url-ob" type="url" placeholder="https://tunegocio.com" value={websiteUrl} onChange={(event) => setWebsiteUrl(event.target.value)} disabled={saving} /></div>
                <Button type="button" size="sm" variant="outline" disabled={saving || !websiteUrl.trim()} onClick={async () => {
                    setSaving(true);
                    try { await savePendingWebsite({ name: name.trim(), websiteUrl: websiteUrl.trim() }); toast.success("El sitio web quedó preparado"); onSaved(); }
                    catch (error) { toast.error(error instanceof Error ? error.message : "No se pudo preparar el sitio web."); }
                    finally { setSaving(false); }
                }}><Globe2 className="mr-2 h-4 w-4" />Guardar sitio web</Button>
            </CardContent>
        </Card>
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
    const { refreshOnboardingStatus, role, organizationId, isAdminViewingAs, accessState, planTier, customerOpenAiKeyRequired, signOut } = useAuth();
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
    const pendingTelegramConfigured = Boolean(status?.pendingTelegramConfigured);
    const pendingWebsiteConfigured = Boolean(status?.pendingWebsiteConfigured);
    const isTrial = planTier === "trial";
    const requireOpenAiBot = !isTrial;
    const emailConnected = isEmailProviderConnected({ googleCalendarConfigured, microsoftConfigured, emailProvider });
    const connectSlides = connectSlideRoutesFor(planTier, emailConnected);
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
            pendingTelegramConfigured,
            pendingWebsiteConfigured,
        },
        objective,
        { planTier: isTrial ? "trial" : "paid" },
    );
    // Solo las obligatorias deciden si el paso está completo: Meta Ads y Meta
    // CAPI son opcionales (SL-PMO-014) y se configuran, si el negocio anuncia
    // en Meta, desde /integraciones cuando quiera.
    const progress = connectStepProgress(requirements);
    const clientIntegrationsDone = progress.complete;
    const firstRequiredPending = requirements.find((item) => !item.optional && !item.done)?.key ?? null;
    const handleStepSaved = () => {
        invalidateStatus();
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
        if (isPlatformAdmin || statusQuery.isLoading || !status) return;
        const activationAlreadyPending = !isAdminViewingAs && accessState?.status === "activation_pending";
        if (activationAlreadyPending && routeId !== "activate.waiting") onRouteChange("activate.waiting", { replace: true });
    }, [accessState?.status, isAdminViewingAs, isPlatformAdmin, onRouteChange, routeId, status, statusQuery.isLoading]);

    // Una pantalla que no aplica a este plan (o los antiguos pasos de Meta) lleva
    // a la primera del cierre que sí aplica. Se espera al estado: sin él no se
    // sabe si hay correo conectado y los avisos parecerían no existir.
    useEffect(() => {
        if (isPlatformAdmin || customerOpenAiKeyRequired || !status) return;
        if (!(connectSlides as readonly string[]).includes(routeId)) {
            onRouteChange(connectSlides[0], { replace: true });
        }
    }, [connectSlides, customerOpenAiKeyRequired, isPlatformAdmin, onRouteChange, routeId, status]);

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

    // Conversión trial -> plan pagado: esta es una compuerta real, no otro
    // módulo del onboarding. Cubre toda la interfaz y deja disponibles solo la
    // guía, el campo seguro, Ayuda y el cierre de sesión en un portal propio.
    // `customer_openai_bot_key_required()` solo se activa para una suscripción
    // active/past_due cuya clave temporal siga marcada como simplia_trial.
    if (customerOpenAiKeyRequired) {
        return createPortal(
            <div className="fixed inset-0 z-[100] overflow-y-auto bg-background">
                <BrandPattern variant="dots" className="right-0 top-0 opacity-30" />
                <header className="relative z-10 border-b border-border bg-white/95 backdrop-blur">
                    <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
                        <BrandWordmark compact />
                        <div className="flex items-center gap-2">
                            <Button asChild variant="ghost" size="sm">
                                <Link to="/ayuda">Necesito ayuda</Link>
                            </Button>
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label="Cerrar sesión"
                                onClick={() => {
                                    navigate("/login", { replace: true });
                                    void signOut();
                                }}
                            >
                                <LogOut className="h-4 w-4" aria-hidden />
                            </Button>
                        </div>
                    </div>
                </header>
                <main className="relative z-10 mx-auto grid min-h-[calc(100dvh-73px)] w-full max-w-6xl items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[minmax(0,0.82fr)_minmax(420px,1.18fr)] lg:py-14">
                    <section className="space-y-6">
                        <Badge className="gap-1.5 px-3 py-1.5"><ShieldCheck className="h-3.5 w-3.5" aria-hidden />Paso obligatorio para continuar</Badge>
                        <div className="space-y-3">
                            <p className="text-sm font-bold uppercase tracking-[0.08em] text-primary">Tu plan ya está activo</p>
                            <h1 className="font-display text-3xl font-bold leading-tight text-[#071D4F] sm:text-4xl">
                                Conecta la cuenta de OpenAI de tu negocio
                            </h1>
                            <p className="max-w-xl text-base leading-7 text-muted-foreground">
                                Durante la demo Simplia cubrió temporalmente las respuestas del asistente. Ahora que tu
                                negocio tiene un plan, el bot debe usar una clave creada en tu propia cuenta de OpenAI.
                            </p>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
                            <div className="flex gap-3 rounded-xl border border-border bg-white p-4 shadow-card">
                                <MessageSquareText className="mt-0.5 h-5 w-5 flex-none text-primary" aria-hidden />
                                <div><p className="font-semibold text-[#071D4F]">Mantiene activo el asistente</p><p className="mt-1 text-sm leading-6 text-muted-foreground">La clave se usa solo para redactar y transcribir las conversaciones de tu bot.</p></div>
                            </div>
                            <div className="flex gap-3 rounded-xl border border-border bg-white p-4 shadow-card">
                                <KeyRound className="mt-0.5 h-5 w-5 flex-none text-primary" aria-hidden />
                                <div><p className="font-semibold text-[#071D4F]">Queda cifrada y bajo tu control</p><p className="mt-1 text-sm leading-6 text-muted-foreground">Simplia no muestra la clave después de guardarla y el consumo se factura en tu cuenta.</p></div>
                            </div>
                        </div>
                    </section>

                    <section aria-label="Configurar API key de OpenAI">
                        <OpenAiBotKeyCard
                            configured={false}
                            saveKey={saveBotOpenAiKey}
                            prominent
                            submitLabel="Guardar clave y continuar"
                            onSaved={async () => {
                                await queryClient.invalidateQueries({ queryKey: statusQueryKey });
                                await refreshOnboardingStatus();
                                navigate("/", { replace: true });
                            }}
                        />
                    </section>
                </main>
            </div>,
            document.body,
        );
    }

    // Estado final alcanzado: todo lo del cliente está listo. Simplia
    // termina la configuración (Chatwoot) y el dashboard se habilita solo.
    if (!customerOpenAiKeyRequired && (dashboardActive || (clientIntegrationsDone && routeId === "activate.waiting"))) {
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
                                    {isTrial
                                        ? "Tu asistente ya está creado y avisamos a nuestro equipo. "
                                        : "Ya tenemos lo necesario y avisamos a nuestro equipo. "}
                                    Estamos creando la cuenta de mensajería de tu negocio y conectándola con tu asistente —
                                    te avisaremos por correo cuando tu dashboard esté activo (normalmente en unas horas).
                                    Si anuncias en Meta, podrás conectar Meta Ads y Meta CAPI desde <strong>Integraciones</strong>
                                    {" "}en cuanto tu dashboard esté listo.
                                </p>
                                {isTrial && (
                                    <p className="rounded-xl border bg-muted/40 p-3 text-sm text-muted-foreground">
                                        En la prueba gratuita tu asistente conversa, califica y registra el interés, pero no agenda de verdad:
                                        no crea eventos ni envía correos. Al elegir un plan conectas tu correo y el agendamiento pasa a ser real.
                                    </p>
                                )}
                                {!isTrial && !emailConnected && (
                                    <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                                        Sin correo conectado, tus citas y reuniones se guardan en el dashboard, pero no se crea el evento
                                        ni se envían correos. Puedes conectarlo cuando quieras en <strong>Integraciones → Correo y Calendario</strong>.
                                    </p>
                                )}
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
    // Se renueva el token antes de salir: el consentimiento del proveedor puede
    // tardar minutos y la pestaña no refresca nada mientras tanto.
    const handleConnectGoogle = async () => {
        if (!status?.googleCalendarClientId || !status.googleCalendarOAuthStateToken) return;
        await refreshSessionBeforeLeavingApp();
        window.location.assign(buildGoogleCalendarAuthUrl(
            status.googleCalendarClientId,
            status.googleCalendarOAuthRedirectUrl,
            status.googleCalendarOAuthStateToken,
            objective,
        ));
    };
    const handleConnectMicrosoft = async () => {
        if (!status?.microsoftTenantId || !status.microsoftClientId || !status.microsoftOAuthStateToken) return;
        await refreshSessionBeforeLeavingApp();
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
    const slideRoutes: readonly OnboardingRouteId[] = customerOpenAiKeyRequired
        ? ["activate.openai"]
        : connectSlides;
    const activeSlideIndex = Math.max(0, slideRoutes.indexOf(routeId));
    const previousSlide = activeSlideIndex > 0 ? slideRoutes[activeSlideIndex - 1] : null;
    const nextSlide = activeSlideIndex < slideRoutes.length - 1 ? slideRoutes[activeSlideIndex + 1] : null;
    const activeRequirementKey = connectRequirementForStepId(routeId);
    const activeRequirement = requirements.find((item) => item.key === activeRequirementKey) ?? null;
    const currentRequiredDone = activeRequirement?.optional !== false || activeRequirement.done;
    const navItems = customerOpenAiKeyRequired ? [
        { key: "activate.openai", label: "Clave propia de OpenAI", done: false },
    ] : connectSlides.map((key) => ({
        key,
        label: {
            "activate.google": objective === "meetings" ? "Correo y agenda (opcional)" : "Correo de confirmaciones (opcional)",
            "activate.openai": "Respuestas del bot",
            "activate.notifications": "Correos de avisos (opcional)",
            "activate.telegram": "Telegram (opcional)",
            "activate.website": "Sitio web (opcional)",
            "activate.waiting": "Activación",
        }[key as string] ?? key,
        done: {
            "activate.google": requirements.find((item) => item.key === "emailCalendar")?.done,
            "activate.openai": openaiBotConfigured,
            "activate.notifications": notificationsConfigured,
            "activate.telegram": pendingTelegramConfigured,
            "activate.website": pendingWebsiteConfigured,
            "activate.waiting": dashboardActive,
        }[key as string] ?? false,
    }));
    const goNext = () => {
        if (!nextSlide) return;
        if (nextSlide === "activate.waiting" && !clientIntegrationsDone && firstRequiredPending) {
            onRouteChange(stepIdForConnectRequirement(firstRequiredPending));
            return;
        }
        onRouteChange(nextSlide);
    };
    const slideBody = (() => {
        if (routeId === "activate.google") {
            return (
                <div className="space-y-4">
                    <Card className="border-primary/20 bg-primary/5 shadow-card">
                        <CardHeader>
                            <div className="flex items-start gap-3">
                                <Mail className="mt-1 h-5 w-5 flex-none text-primary" aria-hidden />
                                <div>
                                    <CardTitle>{objective === "meetings" ? "Conecta el correo y la agenda de tus reuniones" : "Conecta el correo de tus confirmaciones"}</CardTitle>
                                    <CardDescription className="mt-2 leading-6">
                                        {objective === "meetings"
                                            ? "Elige la cuenta desde la que saldrán los correos y si tus reuniones se crearán en Google Calendar con Google Meet o en Microsoft Calendar con Teams. Las confirmaciones también llegarán al correo conectado."
                                            : "Elige la cuenta desde la que tu asistente enviará las confirmaciones de citas. Para citas presenciales solo configuramos el correo: no necesitas conectar Meet ni Teams."}
                                    </CardDescription>
                                    <p className="mt-3 rounded-xl border bg-white p-3 text-sm leading-6 text-muted-foreground">
                                        <strong className="text-[#071D4F]">Es opcional.</strong> Si lo dejas para después, tu asistente igual agenda y
                                        guarda cada {objective === "meetings" ? "reunión" : "cita"} en tu dashboard, pero no crea el evento
                                        {objective === "meetings" ? " ni el enlace de la reunión" : ""} y no envía correos: ni la confirmación al cliente
                                        ni tus avisos de nuevas citas, pedidos de asesor o cancelaciones. Lo conectas cuando quieras en
                                        {" "}<strong>Integraciones → Correo y Calendario</strong>.
                                    </p>
                                </div>
                            </div>
                        </CardHeader>
                    </Card>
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
                </div>
            );
        }
        if (routeId === "activate.openai") {
            return (
                <div className="space-y-4">
                    <Card className="border-primary/20 bg-primary/5 shadow-card">
                        <CardHeader>
                            <div className="flex items-start gap-3">
                                <Bot className="mt-1 h-5 w-5 flex-none text-primary" aria-hidden />
                                <div><CardTitle>{customerOpenAiKeyRequired ? "Reemplaza la clave temporal por la de tu negocio" : "Conecta las respuestas de tu bot"}</CardTitle><CardDescription className="mt-2 leading-6">Esta clave sirve exclusivamente para que tu asistente conversacional responda a tus clientes. El consumo se cobrará directamente en tu cuenta de OpenAI.</CardDescription></div>
                            </div>
                        </CardHeader>
                    </Card>
                    <OpenAiBotKeyCard configured={openaiBotConfigured && !customerOpenAiKeyRequired} saveKey={saveBotOpenAiKey} onSaved={async () => {
                        await queryClient.invalidateQueries({ queryKey: statusQueryKey });
                        await refreshOnboardingStatus();
                        if (customerOpenAiKeyRequired) navigate("/", { replace: true });
                    }} />
                </div>
            );
        }
        if (routeId === "activate.telegram") {
            return <PendingTelegramCard configured={pendingTelegramConfigured} onSaved={handleStepSaved} />;
        }
        if (routeId === "activate.website") {
            return <PendingWebsiteCard configured={pendingWebsiteConfigured} initialUrl={project.sources.find((source) => source.type === "website")?.url || ""} onSaved={handleStepSaved} />;
        }
        if (routeId === "activate.notifications") {
            return (
                <div className="space-y-4">
                    <Card className="border-primary/20 bg-primary/5 shadow-card">
                        <CardHeader>
                            <div className="flex items-start gap-3">
                                <Mail className="mt-1 h-5 w-5 flex-none text-primary" aria-hidden />
                                <div><CardTitle>Elige dónde quieres recibir los avisos</CardTitle><CardDescription className="mt-2 leading-6">Aquí defines a qué correos del negocio avisamos cuando un cliente pide ayuda, ocurre un error o se cancela una cita o reunión.</CardDescription></div>
                            </div>
                        </CardHeader>
                    </Card>
                    <NotificationEmailsCard
                        organizationId={organizationId ?? null}
                        initial={notifQuery.data ?? null}
                        onSaved={() => {
                            queryClient.invalidateQueries({ queryKey: notifQueryKey });
                            handleStepSaved();
                        }}
                    />
                </div>
            );
        }
        return (
            <Card className="shadow-card">
                <CardHeader><CardTitle>{isTrial ? "Antes de terminar" : "Revisa lo obligatorio antes de activar"}</CardTitle><CardDescription>{isTrial ? "Telegram y tu sitio web son opcionales. Simplia configura las claves de IA de tu prueba." : "Solo la clave de OpenAI es obligatoria. El correo es opcional, y los avisos se configuran una vez conectado el correo."}</CardDescription></CardHeader>
                <CardContent className="space-y-3">
                    {requirements.map((item) => (
                        <div key={item.key} className="flex min-h-11 items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm">
                            <span className="font-medium text-[#071D4F]">{item.label}{item.optional ? " (opcional)" : ""}</span>
                            <span className={item.done ? "text-emerald-700" : "text-muted-foreground"}>{item.done ? "Configurado" : item.optional ? "Puedes omitirlo" : "Pendiente"}</span>
                        </div>
                    ))}
                </CardContent>
            </Card>
        );
    })();

    return (
        <StepFrame wide showExample={false} copy={{
            purpose: "Avanza una conexión a la vez. En cada pantalla te explicamos por qué la pedimos y qué parte del asistente o del dashboard habilita.",
        }}>
        <div className="space-y-6 animate-fade-in">
            <div>
                <p className="text-sm text-muted-foreground">
                    {isTrial
                        ? "Tu asistente ya está creado. Si quieres, conecta Telegram o tu sitio web; si no, continúa y nuestro equipo activa tu prueba."
                        : "Cada conexión tiene su guía paso a paso. Al terminar, nuestro equipo hace la configuración final y te avisamos por correo cuando tu asistente esté activo."}
                </p>
                {progress.total > 0 && (
                    <div className="mt-3 flex items-center gap-3">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full gradient-primary transition-all duration-500" style={{ width: `${(progress.done / progress.total) * 100}%` }} /></div>
                        <span className="whitespace-nowrap text-sm font-medium text-muted-foreground">{progress.done}/{progress.total} obligatorias</span>
                    </div>
                )}
                {isTrial && (
                    <p className="mt-3 rounded-xl border bg-muted/40 p-3 text-sm text-muted-foreground">
                        <strong className="text-[#071D4F]">Correo y calendario:</strong> disponible al elegir un plan. En la prueba tu asistente no agenda de verdad: registra el interés sin crear eventos ni enviar correos.
                    </p>
                )}
            </div>

            {/* Lo primero que se ve después de generar el asistente: cuánto costará en su OpenAI.
                En prueba no aplica: la IA de la prueba la paga Simplia, no su OpenAI. */}
            {!isTrial && <BotCostEstimateCard projectId={project.id} objective={objective} loadEstimate={getBotCostEstimate} />}

            <SubStepNav current={routeId} items={navItems} onSelect={(key) => onRouteChange(key as OnboardingRouteId)} />

            {slideBody}

            <div className="flex flex-wrap items-center justify-between gap-3">
                <Button type="button" variant="outline" className="min-h-11" disabled={!previousSlide} onClick={() => previousSlide && onRouteChange(previousSlide)}>
                    <ChevronLeft className="mr-1 h-4 w-4" />Anterior
                </Button>
                <div className="flex flex-col items-end gap-1">
                    {missingLabel && <p className="text-sm text-muted-foreground" role="status">{missingLabel}</p>}
                    {nextSlide && (
                        <Button type="button" size="lg" className="min-h-12" disabled={!currentRequiredDone} onClick={goNext}>
                            {activeRequirement?.optional && !activeRequirement.done ? "Omitir por ahora" : "Continuar"}
                            <ChevronRight className="ml-2 h-4 w-4" />
                        </Button>
                    )}
                </div>
            </div>
        </div>
        </StepFrame>
    );
};
