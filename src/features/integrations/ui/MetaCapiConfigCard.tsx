import { FormEvent, useEffect, useMemo, useState } from "react";
import { Database, Save, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { IntegrationGuideButton } from "@/shared/ui/integration-guide/IntegrationGuideButton";
import { useAuth } from "@/context/useAuth";
import { useChatwootAccountId } from "@/hooks/useChatwootAccountId";
import { useMetaCapiConfig } from "@/hooks/useMetaCapiConfig";
import { MetaCapiAdAccountDatasets } from "./meta/MetaCapiAdAccountDatasets";
import { MetaCapiDestinationsSection } from "./meta/MetaCapiDestinationsSection";
import { MetaCapiTestPanel } from "./meta/MetaCapiTestPanel";
import {
    META_CAPI_DEFAULT_CONFIG,
    type SaveMetaCapiConfigParams,
} from "@/domain/meta/metaCapiConfig";
import { normalizeMetaEventSourceUrl } from "@/domain/meta/metaEventSourceUrl";

const getErrorMessage = (error: unknown) => {
    if (!error) return "";
    if (error instanceof Error) return error.message;
    return String(error);
};

/** Todos los campos como texto, para que el formulario sea controlado sin `undefined`. */
type MetaCapiFormState = Required<Omit<SaveMetaCapiConfigParams, "accountId" | "enabled">> & { enabled: boolean };

const fieldClassName = "grid gap-2";

/**
 * Meta Conversions API: envía a Meta los eventos de cita y venta para que sus campañas puedan
 * optimizarse. Antes vivía escondido en un acordeón de "Configurar flujo humano" (Seguimiento) que
 * solo veía Simplia; desde SL-PMO-014 lo configura el propio negocio desde aquí.
 *
 * Esta tarjeta es el orquestador: guarda la configuración. Los destinos viven en
 * `meta/MetaCapiDestinationsSection` y la prueba en `meta/MetaCapiTestPanel`.
 *
 * **No pide token ni versión de la Graph API** (dueño, 2026-12-14): son la credencial compartida
 * de Meta, arriba en esta misma pestaña. **Tampoco pide el código de evento de prueba**: vive solo
 * dentro del panel de prueba, uno por conjunto de datos, y no se guarda.
 */
export const MetaCapiConfigCard = () => {
    // El account id se resuelve async tras el login (o al entrar como administrador a un negocio).
    // Sin este gate la query dispara con accountId=0 y devuelve "sin configurar" aunque sí haya
    // configuración.
    const { isAdminViewingAs } = useAuth();
    const [advancedOpen, setAdvancedOpen] = useState(false);
    const chatwootAccountId = useChatwootAccountId();
    const hasChatwootAccountId = chatwootAccountId !== null;
    const {
        config,
        credential,
        configLoading: configLoadingFromQuery,
        configError,
        saveConfig,
        saveConfigError,
        resetSaveConfig,
        savingConfig,
    } = useMetaCapiConfig(hasChatwootAccountId);
    // Solo bloquea los campos mientras no hay config todavía. Si ya cargó una vez y el account id
    // queda momentáneamente null de nuevo (p.ej. por un refresco de sesión), no debe volver a
    // deshabilitar el formulario.
    const configLoading = configLoadingFromQuery || (!hasChatwootAccountId && !config);

    const effectiveConfig = useMemo(() => ({
        ...META_CAPI_DEFAULT_CONFIG,
        ...config,
    }), [config]);

    const [form, setForm] = useState<MetaCapiFormState>({
        datasetId: "",
        eventSourceUrl: "",
        eventName: META_CAPI_DEFAULT_CONFIG.eventName,
        source: META_CAPI_DEFAULT_CONFIG.source,
        systemName: META_CAPI_DEFAULT_CONFIG.systemName,
        appointmentStatus: META_CAPI_DEFAULT_CONFIG.appointmentStatus,
        actionSource: META_CAPI_DEFAULT_CONFIG.actionSource,
        defaultChannel: META_CAPI_DEFAULT_CONFIG.defaultChannel,
        clientUserAgent: META_CAPI_DEFAULT_CONFIG.clientUserAgent,
        whatsappBusinessAccountId: "",
        pageId: "",
        enabled: true,
    });
    // Resultado de resolver el conjunto de datos de WhatsApp al guardar: se creó, ya existía, o no
    // se pudo. Solo lo sabe la respuesta del guardado.
    const [messagingDatasetNotice, setMessagingDatasetNotice] = useState("");

    useEffect(() => {
        setForm({
            datasetId: effectiveConfig.datasetId,
            eventSourceUrl: effectiveConfig.eventSourceUrl,
            eventName: effectiveConfig.eventName,
            source: effectiveConfig.source,
            systemName: effectiveConfig.systemName,
            appointmentStatus: effectiveConfig.appointmentStatus,
            actionSource: effectiveConfig.actionSource,
            defaultChannel: effectiveConfig.defaultChannel,
            clientUserAgent: effectiveConfig.clientUserAgent,
            whatsappBusinessAccountId: effectiveConfig.whatsappBusinessAccountId,
            pageId: effectiveConfig.pageId,
            enabled: effectiveConfig.enabled,
        });
    }, [effectiveConfig]);

    // El token ya no se pide aquí: si no está guardado arriba, guardar no puede comprobar nada
    // contra Meta y la función responde pidiéndolo. Mejor decirlo antes.
    const hasCredential = Boolean(credential?.connected || effectiveConfig.tokenLast4);
    const normalizedSiteUrl = normalizeMetaEventSourceUrl(form.eventSourceUrl);
    const canSave = Boolean(
        form.datasetId.trim()
        && normalizedSiteUrl
        && form.systemName.trim()
        && hasCredential
    );
    const errorMessage = getErrorMessage(saveConfigError || configError);

    const updateForm = (key: keyof MetaCapiFormState, value: string | boolean) => {
        resetSaveConfig();
        setForm((prev) => ({ ...prev, [key]: value }));
    };

    const handleSave = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!canSave || !normalizedSiteUrl || savingConfig) return;

        try {
            const saved = await saveConfig({
                datasetId: form.datasetId.trim(),
                eventSourceUrl: normalizedSiteUrl,
                eventName: form.eventName.trim() || "Schedule",
                source: form.source.trim() || "chatwoot",
                systemName: form.systemName.trim(),
                appointmentStatus: form.appointmentStatus.trim() || "scheduled",
                actionSource: form.actionSource.trim() || "website",
                defaultChannel: form.defaultChannel.trim() || "whatsapp",
                clientUserAgent: form.clientUserAgent.trim() || "Mozilla/5.0",
                whatsappBusinessAccountId: form.whatsappBusinessAccountId.trim(),
                pageId: form.pageId.trim(),
                enabled: form.enabled,
            });
            setMessagingDatasetNotice(saved?.messagingDatasetId ? "" : saved?.messagingDatasetNotice || "");
            // El guardado encendido solo pasa si Meta confirmó el token: se cuenta que se comprobó.
            toast.success("Configuración de Meta CAPI guardada", saved?.tokenCheckNotice
                ? { description: saved.tokenCheckNotice }
                : undefined);
        } catch {
            // El error ya se muestra vía saveConfigError/errorMessage debajo del form.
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
                        <IntegrationGuideButton
                            guideId="meta-capi"
                            label="Guía paso a paso para crear el conjunto de datos de WhatsApp sin anuncio y el resto de redes sociales"
                            className="mt-2 self-start"
                        />
                    </div>
                    <Badge variant={effectiveConfig.configured ? "default" : "outline"}>
                        {effectiveConfig.configured ? "Configurado" : "Sin configurar"}
                    </Badge>
                </div>
            </CardHeader>

            <CardContent className="space-y-5">
                <form className="space-y-4" onSubmit={handleSave}>
                    {!hasCredential ? (
                        <Alert>
                            <AlertDescription>
                                Primero guarda tu token en <strong>«Tu conexión con Meta»</strong>, arriba. Sin él no
                                podemos comprobar con Meta que tu conjunto de datos reciba los avisos.
                            </AlertDescription>
                        </Alert>
                    ) : null}

                    {errorMessage ? (
                        <Alert variant="destructive">
                            {/* Si el token no alcanza, el error trae un problema por línea. */}
                            <AlertDescription className="whitespace-pre-line">{errorMessage}</AlertDescription>
                        </Alert>
                    ) : null}

                    <MetaCapiDestinationsSection
                        form={form}
                        updateForm={(key, value) => updateForm(key as keyof MetaCapiFormState, value)}
                        disabled={configLoading || savingConfig}
                        config={effectiveConfig}
                        normalizedSiteUrl={normalizedSiteUrl}
                        messagingDatasetNotice={messagingDatasetNotice}
                    />

                    {/* Solo de Simplia (`isAdminViewingAs`), como «Ver parámetros»: estos valores los toca
                        Soporte, nunca el negocio. Los valores siguen viajando en el formulario aunque el
                        panel esté oculto, así que guardar no los pierde. */}
                    {isAdminViewingAs ? (
                        <div className="space-y-3">
                            <Button
                                type="button"
                                variant="outline"
                                className="gap-2"
                                aria-expanded={advancedOpen}
                                aria-controls="meta-capi-advanced"
                                onClick={() => setAdvancedOpen((open) => !open)}
                            >
                                <SlidersHorizontal className="h-4 w-4" />
                                {advancedOpen ? "Ocultar ajustes avanzados" : "Ajustes avanzados"}
                            </Button>
                            {advancedOpen ? (
                                <div id="meta-capi-advanced" className="space-y-4 rounded-lg border p-3">
                                    <p className="text-xs text-muted-foreground">
                                        Solo para Simplia. Los valores por defecto funcionan para casi todos los
                                        negocios. La versión de la Graph API se elige en «Tu conexión con Meta».
                                    </p>
                                    <div className="grid gap-4 lg:grid-cols-3">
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
                                </div>
                            ) : null}
                        </div>
                    ) : null}

                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <label className="flex items-center gap-2 text-sm font-medium">
                            <Checkbox
                                checked={form.enabled}
                                onCheckedChange={(checked) => updateForm("enabled", checked === true)}
                                disabled={configLoading || savingConfig}
                            />
                            Enviar eventos a Meta
                        </label>
                        <Button type="submit" disabled={!canSave || configLoading || savingConfig} className="gap-2">
                            <Save className="h-4 w-4" />
                            {savingConfig ? "Guardando..." : "Guardar"}
                        </Button>
                    </div>
                </form>

                <MetaCapiAdAccountDatasets config={effectiveConfig} disabled={configLoading || savingConfig} />

                <MetaCapiTestPanel />

                {/* Al final a propósito (dueño, 2026-12-14): solo sirve cuando CAPI ya funciona. */}
                <section className="rounded-lg border p-3">
                    <p className="text-sm font-medium">Medir en Ads Manager</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                        Cuando ya tengas conectado Meta Conversions API y quieras conocer cómo se van a atribuir estos
                        eventos a tus campañas, tienes que configurar tu cuenta publicitaria de esta manera: qué
                        columnas mostrar en Ads Manager y cómo leerlas.
                    </p>
                    <IntegrationGuideButton
                        guideId="meta-ads-manager"
                        label="Ver guía: medir en Ads Manager"
                        variant="outline"
                        className="mt-2"
                    />
                </section>
            </CardContent>
        </Card>
    );
};
