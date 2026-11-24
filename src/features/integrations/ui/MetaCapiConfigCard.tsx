import { FormEvent, useEffect, useMemo, useState } from "react";
import { Database, KeyRound, MessageCircle, Save, Send, ShieldCheck, TestTube2 } from "lucide-react";
import { toast } from "sonner";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/shared/ui/forms/PasswordInput";
import { IntegrationGuideButton } from "@/shared/ui/integration-guide/IntegrationGuideButton";
import { getGuayaquilDateString } from "@/lib/guayaquilTime";
import { useChatwootAccountId } from "@/hooks/useChatwootAccountId";
import { useMetaCapiConfig } from "@/hooks/useMetaCapiConfig";
import { MetaWhatsAppAttributionInfo } from "@/components/meta/MetaWhatsAppAttributionInfo";
import {
    META_CAPI_DEFAULT_CONFIG,
    META_CAPI_DEFAULT_TEST_EVENT,
    type SaveMetaCapiConfigParams,
    type TestMetaCapiEventParams,
} from "@/domain/meta/metaCapiConfig";
import { normalizeMetaEventSourceUrl } from "@/domain/meta/metaEventSourceUrl";

const getErrorMessage = (error: unknown) => {
    if (!error) return "";
    if (error instanceof Error) return error.message;
    return String(error);
};

type MetaCapiFormState = SaveMetaCapiConfigParams & {
    accessToken: string;
};

const fieldClassName = "grid gap-2";

/**
 * Meta Conversions API: envía a Meta los eventos de cita y venta para que sus
 * campañas puedan optimizarse. Antes vivía escondido en un acordeón de
 * "Configurar flujo humano" (Seguimiento) que solo veía Simplia; desde
 * SL-PMO-014 lo configura el propio negocio desde aquí.
 *
 * Los campos se dividen en lo esencial (lo que todo negocio debe llenar) y
 * "Ajustes avanzados" (los valores por defecto sirven salvo caso raro): el
 * formulario original mostraba los 12 de golpe, nombrados como la API de Meta.
 */
export const MetaCapiConfigCard = () => {
    // El account id se resuelve async tras el login (o al entrar como
    // administrador a un negocio). Sin este gate la query dispara con
    // accountId=0 y devuelve "sin configurar" aunque sí haya configuración.
    const chatwootAccountId = useChatwootAccountId();
    const hasChatwootAccountId = chatwootAccountId !== null;
    const {
        config,
        configLoading: configLoadingFromQuery,
        configError,
        saveConfig,
        saveConfigError,
        resetSaveConfig,
        savingConfig,
        testEvent,
        testEventError,
        resetTestEvent,
        testingEvent,
        revokeToken,
        revokingToken,
    } = useMetaCapiConfig(hasChatwootAccountId);
    // Solo bloquea los campos mientras no hay config todavía. Si ya cargó
    // una vez y el account id queda momentáneamente null de nuevo (p.ej. por
    // un refresco de sesión), no debe volver a deshabilitar el formulario.
    const configLoading = configLoadingFromQuery || (!hasChatwootAccountId && !config);

    const effectiveConfig = useMemo(() => ({
        ...META_CAPI_DEFAULT_CONFIG,
        ...config,
    }), [config]);

    const [form, setForm] = useState<MetaCapiFormState>({
        ...META_CAPI_DEFAULT_CONFIG,
        accessToken: "",
    });
    const [testForm, setTestForm] = useState<TestMetaCapiEventParams>({
        ...META_CAPI_DEFAULT_TEST_EVENT,
        appointmentDate: getGuayaquilDateString(),
    });
    const [lastTestResult, setLastTestResult] = useState("");
    // Resultado de resolver el conjunto de datos de WhatsApp al guardar: se creo, ya existia,
    // o no se pudo. Solo lo sabe la respuesta del guardado.
    const [messagingDatasetNotice, setMessagingDatasetNotice] = useState("");

    useEffect(() => {
        setForm({
            graphVersion: effectiveConfig.graphVersion,
            datasetId: effectiveConfig.datasetId,
            accessToken: "",
            eventSourceUrl: effectiveConfig.eventSourceUrl,
            eventName: effectiveConfig.eventName,
            source: effectiveConfig.source,
            systemName: effectiveConfig.systemName,
            appointmentStatus: effectiveConfig.appointmentStatus,
            actionSource: effectiveConfig.actionSource,
            defaultChannel: effectiveConfig.defaultChannel,
            clientUserAgent: effectiveConfig.clientUserAgent,
            testEventCode: effectiveConfig.testEventCode,
            whatsappBusinessAccountId: effectiveConfig.whatsappBusinessAccountId,
            pageId: effectiveConfig.pageId,
            enabled: effectiveConfig.enabled,
        });
    }, [effectiveConfig]);

    const hasStoredToken = Boolean(effectiveConfig.tokenLast4);
    const normalizedSiteUrl = normalizeMetaEventSourceUrl(form.eventSourceUrl);
    const canSave = Boolean(
        form.graphVersion.trim()
        && form.datasetId.trim()
        && normalizedSiteUrl
        && form.systemName.trim()
        && (form.accessToken.trim() || hasStoredToken)
    );
    const canRunTest = Boolean(effectiveConfig.configured && (form.testEventCode || effectiveConfig.testEventCode));
    const errorMessage = getErrorMessage(saveConfigError || configError);
    const testErrorMessage = getErrorMessage(testEventError);

    const updateForm = (key: keyof MetaCapiFormState, value: string | boolean) => {
        resetSaveConfig();
        setForm((prev) => ({ ...prev, [key]: value }));
    };

    const updateTestLead = (key: keyof TestMetaCapiEventParams["lead"], value: string) => {
        resetTestEvent();
        setLastTestResult("");
        setTestForm((prev) => ({
            ...prev,
            lead: {
                ...prev.lead,
                [key]: value,
            },
        }));
    };

    const updateTestForm = (key: Exclude<keyof TestMetaCapiEventParams, "lead">, value: string) => {
        resetTestEvent();
        setLastTestResult("");
        setTestForm((prev) => ({ ...prev, [key]: value }));
    };

    // Cada canal de mensajería tiene su propio conjunto de datos, colgado de un activo
    // distinto: la cuenta de WhatsApp, la página de Facebook y la cuenta de Instagram. Y
    // crearlo no basta: si no está asignado a la cuenta publicitaria del negocio, los avisos
    // llegan pero no sirven para optimizar campañas ni salen en las columnas de Ads Manager.
    const channelStatuses = useMemo(() => {
        const assignment = effectiveConfig.datasetAssignment || {};
        const describe = (datasetId: string | undefined, missing: string) => {
            if (!datasetId) return { ready: false, detail: missing };
            const state = assignment[datasetId];
            if (state?.assigned) return { ready: true, detail: `Listo y asignado a la cuenta publicitaria (${datasetId})` };
            if (state?.error) return { ready: true, detail: `Creado (${datasetId}), pero falta asignarlo a la cuenta publicitaria` };
            return { ready: true, detail: `Listo (${datasetId})` };
        };
        return [
            {
                key: "whatsapp",
                label: "WhatsApp",
                ...describe(
                    effectiveConfig.messagingDatasetId,
                    "Falta el ID de la cuenta de WhatsApp. Mientras tanto, esas conversaciones se avisan como chat.",
                ),
            },
            {
                key: "messenger",
                label: "Messenger",
                ...describe(
                    effectiveConfig.messengerDatasetId,
                    "Falta el permiso page_events en el token de Meta. Mientras tanto, se avisan como chat.",
                ),
            },
            {
                key: "instagram",
                label: "Instagram",
                ...describe(
                    effectiveConfig.instagramDatasetId,
                    "Falta vincular una cuenta de Instagram a la página y el permiso instagram_manage_events.",
                ),
            },
        ];
    }, [effectiveConfig]);

    const handleSave = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!canSave || !normalizedSiteUrl || savingConfig) return;

        try {
            const saved = await saveConfig({
                graphVersion: form.graphVersion.trim() || "v20.0",
                datasetId: form.datasetId.trim(),
                accessToken: form.accessToken.trim() || undefined,
                eventSourceUrl: normalizedSiteUrl,
                eventName: form.eventName.trim() || "Schedule",
                source: form.source.trim() || "chatwoot",
                systemName: form.systemName.trim(),
                appointmentStatus: form.appointmentStatus.trim() || "scheduled",
                actionSource: form.actionSource.trim() || "website",
                defaultChannel: form.defaultChannel.trim() || "whatsapp",
                clientUserAgent: form.clientUserAgent.trim() || "Mozilla/5.0",
                testEventCode: form.testEventCode?.trim(),
                whatsappBusinessAccountId: form.whatsappBusinessAccountId?.trim(),
                pageId: form.pageId?.trim(),
                enabled: form.enabled,
            });
            setMessagingDatasetNotice(saved?.messagingDatasetId ? "" : saved?.messagingDatasetNotice || "");
            toast.success("Configuración de Meta CAPI guardada");
        } catch {
            // El error ya se muestra vía saveConfigError/errorMessage debajo del form.
        }
    };

    const handleTest = async () => {
        if (!canRunTest || testingEvent) return;

        const result = await testEvent({
            ...testForm,
            testEventCode: form.testEventCode?.trim(),
        });
        if (result.skipped) {
            setLastTestResult(`Meta CAPI omitido: ${result.reason || "No se envio el evento de prueba."}`);
            return;
        }
        const received = Number((result.response as { events_received?: unknown } | undefined)?.events_received);
        const confirmation = Number.isFinite(received) && received > 0
            ? `Meta confirmó ${received} evento${received === 1 ? "" : "s"} recibido${received === 1 ? "" : "s"}.`
            : "Meta aceptó el evento de prueba.";
        setLastTestResult(result.eventId ? `${confirmation} ID: ${result.eventId}` : confirmation);
    };

    const handleRevoke = async () => {
        if (revokingToken) return;
        try {
            await revokeToken();
            toast.success("Token de Meta CAPI revocado. El envío queda desactivado hasta que guardes uno nuevo.");
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "No se pudo revocar el token.");
        }
    };

    return (
        <Card>
            <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <CardTitle className="flex items-center gap-2">
                            <Database className="h-5 w-5 text-[#773AFB]" />
                            Meta Conversions API
                        </CardTitle>
                        <CardDescription>
                            Avisa a Meta cada vez que un lead agenda una cita o cierra una venta, para que tus campañas
                            aprendan a buscar clientes parecidos. Los datos del contacto viajan cifrados.
                        </CardDescription>
                        <IntegrationGuideButton guideId="meta-capi" className="mt-2 self-start" />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={effectiveConfig.configured ? "default" : "outline"}>
                            {effectiveConfig.configured ? "Configurado" : "Sin configurar"}
                        </Badge>
                        {effectiveConfig.testEventCode ? <Badge variant="outline">Test activo</Badge> : null}
                    </div>
                </div>
            </CardHeader>

            <CardContent className="space-y-5">
                <form className="space-y-4" onSubmit={handleSave}>
                    <div className="rounded-lg border bg-muted/20 p-3 text-sm">
                        <div className="flex items-start gap-2">
                            <ShieldCheck className="mt-0.5 h-4 w-4 text-emerald-600" />
                            <div>
                                <p className="font-medium">Tu token queda protegido</p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                    El navegador no recibe el token completo; si ya existe uno, dejar el campo vacío
                                    conserva el valor guardado.
                                </p>
                            </div>
                        </div>
                    </div>

                    {errorMessage ? (
                        <Alert variant="destructive">
                            <AlertDescription>{errorMessage}</AlertDescription>
                        </Alert>
                    ) : null}

                    <div className="grid gap-4 lg:grid-cols-3">
                        <div className={fieldClassName}>
                            <Label htmlFor="meta-capi-dataset-id">ID del conjunto de datos</Label>
                            <Input
                                id="meta-capi-dataset-id"
                                value={form.datasetId}
                                onChange={(event) => updateForm("datasetId", event.target.value)}
                                placeholder="1284299760404128"
                                disabled={configLoading || savingConfig}
                            />
                            <p className="text-xs text-muted-foreground">
                                En Meta Events Manager, dentro de tu conjunto de datos (dataset_id).
                            </p>
                        </div>
                        <div className={fieldClassName}>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <Label htmlFor="meta-capi-access-token">Token de acceso</Label>
                                {hasStoredToken ? (
                                    <Badge variant="outline" className="gap-1">
                                        <KeyRound className="h-3 w-3" />
                                        Termina en {effectiveConfig.tokenLast4}
                                    </Badge>
                                ) : null}
                            </div>
                            <PasswordInput
                                id="meta-capi-access-token"
                                value={form.accessToken}
                                onChange={(event) => updateForm("accessToken", event.target.value)}
                                placeholder={hasStoredToken ? "Vacío conserva el token guardado" : "EAAB..."}
                                autoComplete="new-password"
                                disabled={configLoading || savingConfig}
                            />
                        </div>
                        <div className={fieldClassName}>
                            <Label htmlFor="meta-capi-event-source-url">Sitio web del negocio</Label>
                            <Input
                                id="meta-capi-event-source-url"
                                value={form.eventSourceUrl}
                                onChange={(event) => updateForm("eventSourceUrl", event.target.value)}
                                onBlur={() => { if (normalizedSiteUrl) updateForm("eventSourceUrl", normalizedSiteUrl); }}
                                placeholder="https://tunegocio.com/"
                                disabled={configLoading || savingConfig}
                            />
                            {form.eventSourceUrl.trim() && !normalizedSiteUrl
                                ? <p className="text-xs text-destructive">Ingresa un sitio web válido, por ejemplo www.tunegocio.com.</p>
                                : <p className="text-xs text-muted-foreground">Puedes escribir www.tunegocio.com; añadiremos https:// al guardar.</p>}
                        </div>
                    </div>

                    <div className="grid gap-4 lg:grid-cols-3">
                        <div className={fieldClassName}>
                            <Label htmlFor="meta-capi-system-name">Nombre del sistema</Label>
                            <Input
                                id="meta-capi-system-name"
                                value={form.systemName}
                                onChange={(event) => updateForm("systemName", event.target.value)}
                                placeholder="Simplia Leads"
                                disabled={configLoading || savingConfig}
                            />
                            <p className="text-xs text-muted-foreground">Con este nombre verás la fuente en Meta.</p>
                        </div>
                        <div className={fieldClassName}>
                            <Label htmlFor="meta-capi-test-event-code">Código de evento de prueba</Label>
                            <Input
                                id="meta-capi-test-event-code"
                                value={form.testEventCode || ""}
                                onChange={(event) => updateForm("testEventCode", event.target.value)}
                                placeholder="TEST12345"
                                autoComplete="off"
                                disabled={configLoading || savingConfig}
                            />
                            <p className="text-xs text-muted-foreground">
                                Opcional. Solo se usa al pulsar "Enviar evento de prueba", nunca en un evento real.
                            </p>
                        </div>
                    </div>

                    <div className="rounded-lg border bg-muted/10 p-3">
                        <div className="flex items-start gap-2">
                            <MessageCircle className="mt-0.5 h-4 w-4 text-emerald-600" />
                            <div>
                                <div className="flex items-center gap-1.5">
                                    <p className="text-sm font-medium">Saber qué anuncio trajo a cada cliente (opcional)</p>
                                    <MetaWhatsAppAttributionInfo />
                                </div>
                                <p className="mt-1 text-xs text-muted-foreground">
                                    Vincula tu cuenta de WhatsApp Business para relacionar citas y ventas con los
                                    anuncios que iniciaron la conversación. Puedes dejar este campo vacío.
                                </p>
                            </div>
                        </div>
                        <div className="mt-3 space-y-2">
                            <div className={fieldClassName}>
                                <Label htmlFor="meta-capi-waba-id">ID de la cuenta de WhatsApp Business</Label>
                                <Input
                                    id="meta-capi-waba-id"
                                    value={form.whatsappBusinessAccountId || ""}
                                    onChange={(event) => updateForm("whatsappBusinessAccountId", event.target.value)}
                                    placeholder="1373881631540826"
                                    disabled={configLoading || savingConfig}
                                />
                                <p className="text-xs text-muted-foreground">
                                    Meta Business Suite → Configuración del negocio → Cuentas → Cuentas de WhatsApp.
                                    Selecciona la cuenta y copia el ID que aparece bajo su nombre.
                                </p>
                            </div>
                            {form.whatsappBusinessAccountId?.trim() ? (
                                <p className="text-xs text-muted-foreground" role="status">
                                    {effectiveConfig.messagingDatasetId
                                        && form.whatsappBusinessAccountId.trim() === effectiveConfig.whatsappBusinessAccountId
                                        ? `Cuenta vinculada · conjunto de datos ${effectiveConfig.messagingDatasetId}`
                                        : "Guarda para vincular esta cuenta."}
                                </p>
                            ) : null}
                        </div>
                        {/* Cada canal tiene su propio conjunto de datos y Meta no deja crearlos
                            desde Events Manager: los armamos nosotros y aquí se ve cómo quedó
                            cada uno. */}
                        <div className="mt-3 grid gap-2 sm:grid-cols-3">
                            {channelStatuses.map((channel) => (
                                <div key={channel.key} className="rounded-md border bg-muted/20 p-3">
                                    <p className="text-sm font-medium">{channel.label}</p>
                                    <p className="mt-1 text-xs text-muted-foreground">{channel.detail}</p>
                                </div>
                            ))}
                        </div>
                        {messagingDatasetNotice ? (
                            <Alert className="mt-3">
                                <AlertDescription>{messagingDatasetNotice}</AlertDescription>
                            </Alert>
                        ) : null}
                    </div>

                    <Accordion type="single" collapsible>
                        <AccordionItem value="avanzado" className="border-b-0">
                            <AccordionTrigger className="text-sm">Ajustes avanzados</AccordionTrigger>
                            <AccordionContent className="space-y-4 pt-2">
                                <p className="text-xs text-muted-foreground">
                                    Los valores por defecto funcionan para casi todos los negocios. Cámbialos solo si te
                                    lo pedimos desde Soporte.
                                </p>
                                <div className="grid gap-4 lg:grid-cols-3">
                                    <div className={fieldClassName}>
                                        <Label htmlFor="meta-capi-graph-version">graph_version</Label>
                                        <Input
                                            id="meta-capi-graph-version"
                                            value={form.graphVersion}
                                            onChange={(event) => updateForm("graphVersion", event.target.value)}
                                            placeholder="v20.0"
                                            disabled={configLoading || savingConfig}
                                        />
                                    </div>
                                    <div className={fieldClassName}>
                                        <Label htmlFor="meta-capi-event-name">event_name</Label>
                                        <Input
                                            id="meta-capi-event-name"
                                            value={form.eventName}
                                            onChange={(event) => updateForm("eventName", event.target.value)}
                                            placeholder="Schedule"
                                            disabled={configLoading || savingConfig}
                                        />
                                    </div>
                                    <div className={fieldClassName}>
                                        <Label htmlFor="meta-capi-source">source</Label>
                                        <Input
                                            id="meta-capi-source"
                                            value={form.source}
                                            onChange={(event) => updateForm("source", event.target.value)}
                                            placeholder="chatwoot"
                                            disabled={configLoading || savingConfig}
                                        />
                                    </div>
                                    <div className={fieldClassName}>
                                        <Label htmlFor="meta-capi-default-channel">channel por defecto</Label>
                                        <Input
                                            id="meta-capi-default-channel"
                                            value={form.defaultChannel}
                                            onChange={(event) => updateForm("defaultChannel", event.target.value)}
                                            placeholder="whatsapp"
                                            disabled={configLoading || savingConfig}
                                        />
                                    </div>
                                    <div className={fieldClassName}>
                                        <Label htmlFor="meta-capi-appointment-status">appointment_status</Label>
                                        <Input
                                            id="meta-capi-appointment-status"
                                            value={form.appointmentStatus}
                                            onChange={(event) => updateForm("appointmentStatus", event.target.value)}
                                            placeholder="scheduled"
                                            disabled={configLoading || savingConfig}
                                        />
                                    </div>
                                    <div className={fieldClassName}>
                                        <Label htmlFor="meta-capi-action-source">action_source</Label>
                                        <Input
                                            id="meta-capi-action-source"
                                            value={form.actionSource}
                                            onChange={(event) => updateForm("actionSource", event.target.value)}
                                            placeholder="website"
                                            disabled={configLoading || savingConfig}
                                        />
                                    </div>
                                    <div className={fieldClassName}>
                                        <Label htmlFor="meta-capi-client-user-agent">client_user_agent</Label>
                                        <Input
                                            id="meta-capi-client-user-agent"
                                            value={form.clientUserAgent}
                                            onChange={(event) => updateForm("clientUserAgent", event.target.value)}
                                            placeholder="Mozilla/5.0"
                                            disabled={configLoading || savingConfig}
                                        />
                                    </div>
                                </div>
                            </AccordionContent>
                        </AccordionItem>
                    </Accordion>

                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <label className="flex items-center gap-2 text-sm font-medium">
                            <Checkbox
                                checked={form.enabled}
                                onCheckedChange={(checked) => updateForm("enabled", checked === true)}
                                disabled={configLoading || savingConfig}
                            />
                            Enviar eventos a Meta
                        </label>
                        <div className="flex flex-wrap gap-2">
                            {hasStoredToken && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    className="text-destructive hover:text-destructive"
                                    disabled={configLoading || savingConfig || revokingToken}
                                    onClick={() => void handleRevoke()}
                                >
                                    {revokingToken ? "Revocando..." : "Revocar token"}
                                </Button>
                            )}
                            <Button type="submit" disabled={!canSave || configLoading || savingConfig} className="gap-2">
                                <Save className="h-4 w-4" />
                                {savingConfig ? "Guardando..." : "Guardar"}
                            </Button>
                        </div>
                    </div>
                </form>

                <Accordion type="single" collapsible>
                    <AccordionItem value="probar" className="border-b-0">
                        <AccordionTrigger className="text-sm">
                            <span className="flex items-center gap-2">
                                <TestTube2 className="h-4 w-4 text-[#773AFB]" />
                                Enviar un evento de prueba
                            </span>
                        </AccordionTrigger>
                        <AccordionContent className="space-y-4 pt-2">
                            <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                                <p className="text-sm text-muted-foreground">
                                    Envía un evento ficticio para comprobar la conexión con Meta.
                                </p>
                                <div className="flex flex-col items-start gap-1 md:items-end">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={handleTest}
                                        disabled={!canRunTest || testingEvent}
                                        className="gap-2"
                                    >
                                        <Send className="h-4 w-4" />
                                        {testingEvent ? "Enviando..." : "Enviar prueba"}
                                    </Button>
                                    {!canRunTest && !testingEvent ? (
                                        <p className="text-xs text-muted-foreground md:text-right">
                                            {effectiveConfig.configured
                                                ? "Pega arriba tu código de evento de prueba (Meta Events Manager → Test Events)."
                                                : "Guarda primero la configuración para habilitar esta prueba."}
                                        </p>
                                    ) : null}
                                </div>
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Esta prueba va al conjunto principal {effectiveConfig.datasetId || "configurado arriba"}.
                                Abre ese conjunto en Eventos de prueba de Meta y copia su código.
                                {effectiveConfig.actionSource === "website"
                                    ? " Para verla, selecciona Sitio web y activa el filtro Eventos estándar: el evento Schedule no aparecerá en Mensajería → WhatsApp."
                                    : null}
                                {effectiveConfig.messagingDatasetId
                                    ? " Para atribuir una cita a un anuncio de WhatsApp hace falta una conversación real iniciada desde ese anuncio; esta prueba ficticia no tiene ese clic."
                                    : null}
                            </p>

                            {testErrorMessage ? (
                                <Alert variant="destructive">
                                    <AlertDescription>{testErrorMessage}</AlertDescription>
                                </Alert>
                            ) : null}
                            {lastTestResult ? (
                                <Alert>
                                    <AlertDescription>{lastTestResult}</AlertDescription>
                                </Alert>
                            ) : null}

                            <div className="grid gap-4 lg:grid-cols-4">
                                <div className={fieldClassName}>
                                    <Label htmlFor="meta-capi-test-name">Nombre</Label>
                                    <Input
                                        id="meta-capi-test-name"
                                        value={testForm.lead.fullName || ""}
                                        onChange={(event) => updateTestLead("fullName", event.target.value)}
                                        disabled={testingEvent}
                                    />
                                </div>
                                <div className={fieldClassName}>
                                    <Label htmlFor="meta-capi-test-email">Correo</Label>
                                    <Input
                                        id="meta-capi-test-email"
                                        value={testForm.lead.email || ""}
                                        onChange={(event) => updateTestLead("email", event.target.value)}
                                        disabled={testingEvent}
                                    />
                                </div>
                                <div className={fieldClassName}>
                                    <Label htmlFor="meta-capi-test-phone">Teléfono</Label>
                                    <Input
                                        id="meta-capi-test-phone"
                                        value={testForm.lead.phone || ""}
                                        onChange={(event) => updateTestLead("phone", event.target.value)}
                                        disabled={testingEvent}
                                    />
                                </div>
                                <div className={fieldClassName}>
                                    <Label htmlFor="meta-capi-test-channel">Canal</Label>
                                    <Input
                                        id="meta-capi-test-channel"
                                        value={testForm.channel}
                                        onChange={(event) => updateTestForm("channel", event.target.value)}
                                        disabled={testingEvent}
                                    />
                                </div>
                            </div>

                            <div className="grid gap-4 lg:grid-cols-4">
                                <div className={fieldClassName}>
                                    <Label htmlFor="meta-capi-test-date">Fecha de la cita</Label>
                                    <Input
                                        id="meta-capi-test-date"
                                        type="date"
                                        value={testForm.appointmentDate}
                                        onChange={(event) => updateTestForm("appointmentDate", event.target.value)}
                                        disabled={testingEvent}
                                    />
                                </div>
                                <div className={fieldClassName}>
                                    <Label htmlFor="meta-capi-test-time">Hora de la cita</Label>
                                    <Input
                                        id="meta-capi-test-time"
                                        type="time"
                                        step="1"
                                        value={testForm.appointmentTime}
                                        onChange={(event) => updateTestForm("appointmentTime", event.target.value)}
                                        disabled={testingEvent}
                                    />
                                </div>
                                <div className={fieldClassName}>
                                    <Label htmlFor="meta-capi-test-conversation-id">conversation_id</Label>
                                    <Input
                                        id="meta-capi-test-conversation-id"
                                        value={testForm.lead.conversationId || ""}
                                        onChange={(event) => updateTestLead("conversationId", event.target.value)}
                                        disabled={testingEvent}
                                    />
                                </div>
                                <div className={fieldClassName}>
                                    <Label htmlFor="meta-capi-test-meeting-id">meeting_id</Label>
                                    <Input
                                        id="meta-capi-test-meeting-id"
                                        value={testForm.lead.meetingId || ""}
                                        onChange={(event) => updateTestLead("meetingId", event.target.value)}
                                        disabled={testingEvent}
                                    />
                                </div>
                            </div>
                        </AccordionContent>
                    </AccordionItem>
                </Accordion>
            </CardContent>
        </Card>
    );
};
