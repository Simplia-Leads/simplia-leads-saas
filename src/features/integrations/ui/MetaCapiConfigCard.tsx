import { FormEvent, useEffect, useMemo, useState } from "react";
import { Database, Eye, KeyRound, MessageCircle, Save, Send, ShieldCheck, TestTube2 } from "lucide-react";
import { toast } from "sonner";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PasswordInput } from "@/shared/ui/forms/PasswordInput";
import { IntegrationGuideButton } from "@/shared/ui/integration-guide/IntegrationGuideButton";
import { getGuayaquilDateString } from "@/lib/guayaquilTime";
import { useChatwootAccountId } from "@/hooks/useChatwootAccountId";
import { useMetaCapiConfig } from "@/hooks/useMetaCapiConfig";
import { MetaWhatsAppAttributionInfo } from "@/components/meta/MetaWhatsAppAttributionInfo";
import {
    META_CAPI_DEFAULT_CONFIG,
    META_CAPI_DEFAULT_TEST_EVENT,
    META_CAPI_NO_AD_CHANNELS,
    META_CAPI_TEST_SCENARIOS,
    type MetaCapiEventResponse,
    type MetaCapiTestScenario,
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
    // La prueba que se manda: "WhatsApp con anuncio" o "Otra red social, sin anuncio".
    const [testScenario, setTestScenario] = useState<MetaCapiTestScenario>("no_ad");
    const [testChannel, setTestChannel] = useState("instagram");
    const [testCtwaClid, setTestCtwaClid] = useState("");
    // El codigo de Probar eventos es distinto en cada conjunto de datos: uno por prueba.
    const [testCodes, setTestCodes] = useState<Record<MetaCapiTestScenario, string>>({ whatsapp_ad: "", no_ad: "" });
    const [testOutcome, setTestOutcome] = useState<MetaCapiEventResponse | null>(null);
    const [testAction, setTestAction] = useState<"preview" | "send" | null>(null);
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
    const savedTestCode = (form.testEventCode || effectiveConfig.testEventCode || "").trim();
    // Sin anuncio puede usar el codigo guardado arriba; con anuncio el codigo es obligatorio,
    // porque esa prueba usa un clic real y sin sesion activa contaria como conversion real.
    const activeTestCode = testScenario === "whatsapp_ad"
        ? testCodes.whatsapp_ad.trim()
        : (testCodes.no_ad.trim() || savedTestCode);
    const testDatasetId = testScenario === "whatsapp_ad"
        ? effectiveConfig.messagingDatasetId
        : effectiveConfig.datasetId;
    const canPreviewTest = Boolean(effectiveConfig.configured)
        && (testScenario === "no_ad" || Boolean(effectiveConfig.messagingDatasetId));
    const canRunTest = canPreviewTest && Boolean(activeTestCode);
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
                // Fuera de alcance por ahora (24-nov-2026): se avisan igual, como conversacion, pero sin
                // intentar saber si vinieron de un anuncio. Se hara cuando se sepa mas del tema.
                key: "otros",
                label: "Messenger, Instagram y TikTok",
                ready: false,
                detail: "Sus citas y ventas se le avisan a Meta como conversación. Saber de qué anuncio vino el cliente en esos canales queda fuera de alcance por ahora.",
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
            // El guardado encendido solo pasa si Meta confirmo el token: se cuenta que se comprobo.
            toast.success("Configuración de Meta CAPI guardada", saved?.tokenCheckNotice
                ? { description: saved.tokenCheckNotice }
                : undefined);
        } catch {
            // El error ya se muestra vía saveConfigError/errorMessage debajo del form.
        }
    };

    const resetTestOutcome = () => {
        resetTestEvent();
        setLastTestResult("");
        setTestOutcome(null);
    };

    const runTest = async (preview: boolean) => {
        if (testingEvent || (preview ? !canPreviewTest : !canRunTest)) return;
        setTestAction(preview ? "preview" : "send");
        setLastTestResult("");
        setTestOutcome(null);
        try {
            const result = await testEvent({
                ...testForm,
                scenario: testScenario,
                channel: testScenario === "whatsapp_ad" ? "whatsapp" : testChannel,
                ctwaClid: testScenario === "whatsapp_ad" ? testCtwaClid.trim() || undefined : undefined,
                testEventCode: activeTestCode || undefined,
                preview,
            });
            setTestOutcome(result);
            if (result.skipped) {
                setLastTestResult(`${preview ? "Producción no mandaría este aviso" : "Meta CAPI omitido"}: ${result.reason || "sin datos suficientes."}`);
                return;
            }
            if (preview) {
                setLastTestResult("Estos son los parámetros exactos que se mandarían. Todavía no se envió nada a Meta.");
                return;
            }
            const received = Number((result.response as { events_received?: unknown } | undefined)?.events_received);
            const confirmation = Number.isFinite(received) && received > 0
                ? `Meta confirmó ${received} evento${received === 1 ? "" : "s"} recibido${received === 1 ? "" : "s"}.`
                : "Meta aceptó el evento de prueba.";
            setLastTestResult(result.eventId ? `${confirmation} ID: ${result.eventId}` : confirmation);
        } catch {
            // El error ya se muestra via testEventError.
        } finally {
            setTestAction(null);
        }
    };

    // Meta acepta el evento aunque el codigo no sea de una sesion activa de Probar eventos, y
    // en ese caso lo cuenta como real. Lo dice en `messages`: se muestra tal cual.
    const metaMessages = useMemo(() => {
        const messages = (testOutcome?.response as { messages?: unknown } | undefined)?.messages;
        return Array.isArray(messages) ? messages.map((message) => String(message)) : [];
    }, [testOutcome]);
    const testCodeNotActive = metaMessages.some((message) => /does not match an active Test Events session/i.test(message));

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
                            {/* Si el token no alcanza, el error trae un problema por linea. */}
                            <AlertDescription className="whitespace-pre-line">{errorMessage}</AlertDescription>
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
                            <p className="text-xs text-muted-foreground">
                                Al guardar con el envío activado comprobamos con Meta que el token sirva: que pueda enviar
                                a tu conjunto y, si pusiste tu cuenta de WhatsApp, que la vea y tenga sus permisos. Si falta
                                algo te decimos qué y no se guarda.
                            </p>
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
                            <p className="text-sm text-muted-foreground">
                                Elige qué prueba mandar. Con «Ver parámetros» ves exactamente lo que recibiría Meta,
                                sin enviar nada; con «Enviar prueba» lo mandas y ves su respuesta.
                            </p>

                            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Tipo de prueba">
                                {META_CAPI_TEST_SCENARIOS.map((option) => {
                                    const selected = testScenario === option.value;
                                    return (
                                        <button
                                            key={option.value}
                                            type="button"
                                            role="radio"
                                            aria-checked={selected}
                                            onClick={() => {
                                                setTestScenario(option.value);
                                                resetTestOutcome();
                                            }}
                                            disabled={testingEvent}
                                            className={`rounded-md border p-3 text-left transition-colors ${selected
                                                ? "border-[#773AFB] bg-[#773AFB]/5"
                                                : "hover:bg-muted/40"}`}
                                        >
                                            <p className="text-sm font-medium">{option.label}</p>
                                            <p className="mt-1 text-xs text-muted-foreground">{option.hint}</p>
                                        </button>
                                    );
                                })}
                            </div>

                            <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
                                {testScenario === "whatsapp_ad" ? (
                                    effectiveConfig.messagingDatasetId ? (
                                        <>Se manda <strong>QualifiedLead</strong> con <strong>business_messaging</strong> al conjunto de WhatsApp <strong>{effectiveConfig.messagingDatasetId}</strong>, con el clic del anuncio (<code>ctwa_clid</code>) y tu cuenta de WhatsApp. Meta comprueba que el clic sea real y de tu cuenta.</>
                                    ) : (
                                        <>Para esta prueba falta guardar arriba el ID de tu cuenta de WhatsApp Business: así se crea el conjunto de WhatsApp, que es adonde va este aviso.</>
                                    )
                                ) : (
                                    <>Se manda <strong>{effectiveConfig.eventName || "Schedule"}</strong> con <strong>chat</strong> al conjunto principal <strong>{effectiveConfig.datasetId || "configurado arriba"}</strong>. Instagram, Messenger y TikTok se avisan así: saber de qué anuncio vino el cliente en esos canales está fuera de alcance por ahora.</>
                                )}
                            </div>

                            <div className="grid gap-4 lg:grid-cols-2">
                                {testScenario === "no_ad" ? (
                                    <div className={fieldClassName}>
                                        <Label htmlFor="meta-capi-test-channel">Red social</Label>
                                        <Select
                                            value={testChannel}
                                            onValueChange={(value) => {
                                                setTestChannel(value);
                                                resetTestOutcome();
                                            }}
                                            disabled={testingEvent}
                                        >
                                            <SelectTrigger id="meta-capi-test-channel">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {META_CAPI_NO_AD_CHANNELS.map((channel) => (
                                                    <SelectItem key={channel.value} value={channel.value}>{channel.label}</SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                ) : (
                                    <div className={fieldClassName}>
                                        <Label htmlFor="meta-capi-test-ctwa">Clic del anuncio (ctwa_clid)</Label>
                                        <Input
                                            id="meta-capi-test-ctwa"
                                            value={testCtwaClid}
                                            onChange={(event) => {
                                                setTestCtwaClid(event.target.value);
                                                resetTestOutcome();
                                            }}
                                            placeholder="Vacío = el clic real más reciente de tus conversaciones"
                                            disabled={testingEvent}
                                        />
                                        <p className="text-xs text-muted-foreground">
                                            Meta rechaza los clics inventados. Si lo dejas vacío usamos el último que llegó a tus
                                            conversaciones desde un anuncio; si todavía no llegó ninguno, pega uno real.
                                        </p>
                                    </div>
                                )}
                                <div className={fieldClassName}>
                                    <Label htmlFor="meta-capi-test-code">Código de prueba de Meta</Label>
                                    <Input
                                        id="meta-capi-test-code"
                                        value={testCodes[testScenario]}
                                        onChange={(event) => {
                                            const value = event.target.value;
                                            setTestCodes((prev) => ({ ...prev, [testScenario]: value }));
                                            resetTestOutcome();
                                        }}
                                        placeholder={testScenario === "no_ad" && savedTestCode ? `Guardado arriba: ${savedTestCode}` : "TEST12345"}
                                        disabled={testingEvent}
                                    />
                                    <p className="text-xs text-muted-foreground">
                                        Events Manager → conjunto <strong>{testDatasetId || "—"}</strong> → Probar eventos → copia el código.
                                        Cada conjunto tiene el suyo.
                                        {testScenario === "whatsapp_ad"
                                            ? " Es obligatorio: esta prueba usa un clic real y, sin un código activo de ese conjunto, Meta la contaría como una conversión verdadera del anuncio."
                                            : null}
                                    </p>
                                </div>
                            </div>

                            <div className="grid gap-4 lg:grid-cols-5">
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
                            </div>

                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
                                {!canRunTest && !testingEvent ? (
                                    <p className="text-xs text-muted-foreground sm:mr-auto">
                                        {!effectiveConfig.configured
                                            ? "Guarda primero la configuración para habilitar las pruebas."
                                            : !canPreviewTest
                                                ? "Falta guardar la cuenta de WhatsApp para esta prueba."
                                                : "Pega el código de prueba para poder enviarla. Ver los parámetros no lo necesita."}
                                    </p>
                                ) : null}
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => void runTest(true)}
                                    disabled={!canPreviewTest || testingEvent}
                                    className="gap-2"
                                >
                                    <Eye className="h-4 w-4" />
                                    {testingEvent && testAction === "preview" ? "Armando..." : "Ver parámetros"}
                                </Button>
                                <Button
                                    type="button"
                                    onClick={() => void runTest(false)}
                                    disabled={!canRunTest || testingEvent}
                                    className="gap-2"
                                >
                                    <Send className="h-4 w-4" />
                                    {testingEvent && testAction === "send" ? "Enviando..." : "Enviar prueba"}
                                </Button>
                            </div>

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
                            {testCodeNotActive ? (
                                <Alert variant="destructive">
                                    <AlertDescription>
                                        Meta recibió el evento, pero el código no corresponde a una sesión activa de Probar eventos
                                        del conjunto {testOutcome?.datasetId}: lo contó como un evento real y no aparecerá en Probar eventos.
                                        Abre Probar eventos de ese conjunto, copia el código vigente y vuelve a intentar.
                                    </AlertDescription>
                                </Alert>
                            ) : null}

                            {testOutcome?.payload ? (
                                <div className="space-y-2">
                                    <div className="grid gap-1 text-xs sm:grid-cols-3">
                                        <p><span className="text-muted-foreground">Conjunto de datos:</span> <strong>{testOutcome.datasetId || "—"}</strong></p>
                                        <p className="break-all"><span className="text-muted-foreground">event_id:</span> <strong>{testOutcome.eventId || "—"}</strong></p>
                                        <p>
                                            <span className="text-muted-foreground">Clic del anuncio:</span>{" "}
                                            <strong>
                                                {!testOutcome.adClick
                                                    ? "no lleva"
                                                    : testOutcome.adClick.source === "manual"
                                                        ? "el que pegaste"
                                                        : `de la conversación ${testOutcome.adClick.conversationId || ""}${testOutcome.adClick.date ? ` (${testOutcome.adClick.date})` : ""}`}
                                            </strong>
                                        </p>
                                    </div>
                                    <Label className="text-xs">Parámetros {testOutcome.preview ? "que se mandarían" : "enviados"} a Meta</Label>
                                    <pre className="max-h-96 overflow-auto rounded-md border bg-muted/30 p-3 text-xs leading-relaxed">
                                        {`POST https://graph.facebook.com/${effectiveConfig.graphVersion || "v20.0"}/${testOutcome.datasetId || ""}/events\n\n${JSON.stringify(testOutcome.payload, null, 2)}`}
                                    </pre>
                                    {!testOutcome.preview && testOutcome.response ? (
                                        <>
                                            <Label className="text-xs">Respuesta de Meta</Label>
                                            <pre className="max-h-48 overflow-auto rounded-md border bg-muted/30 p-3 text-xs leading-relaxed">
                                                {JSON.stringify(testOutcome.response, null, 2)}
                                            </pre>
                                        </>
                                    ) : null}
                                </div>
                            ) : null}
                        </AccordionContent>
                    </AccordionItem>
                </Accordion>
            </CardContent>
        </Card>
    );
};
