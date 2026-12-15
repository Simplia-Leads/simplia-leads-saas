import { FormEvent, useEffect, useState } from "react";
import { Megaphone, Save } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { IntegrationGuideButton } from "@/shared/ui/integration-guide/IntegrationGuideButton";
import { useChatwootAccountId } from "@/hooks/useChatwootAccountId";
import { useMetaAdsCampaignConfig } from "@/hooks/useMetaAdsCampaignConfig";

const getErrorMessage = (error: unknown) => {
    if (!error) return "";
    if (error instanceof Error) return error.message;
    return String(error);
};

/**
 * Meta Ads Insights: la cuenta publicitaria con la que el backend trae las campañas que se ven en
 * Tendencias. Antes era un diálogo dentro de esa pestaña; desde SL-PMO-014 se configura aquí y
 * allí solo se lee el reporte.
 *
 * **El token y la versión de la Graph API ya no se piden aquí** (decisión del dueño, 2026-12-14):
 * son la credencial compartida de `MetaCredentialCard`, arriba en la misma pestaña.
 */
export const MetaAdsConfigCard = () => {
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
    } = useMetaAdsCampaignConfig(hasChatwootAccountId);
    // Si ya cargó una vez y el account id vuelve a quedar null un instante
    // (refresco de sesión), no debe re-deshabilitarse el formulario lleno.
    const configLoading = configLoadingFromQuery || (!hasChatwootAccountId && !config);

    const [adAccountId, setAdAccountId] = useState("");

    useEffect(() => {
        setAdAccountId(config?.adAccountId || "");
    }, [config?.adAccountId]);

    const hasStoredToken = Boolean(config?.tokenLast4);
    const canSave = Boolean(adAccountId.trim());
    const errorMessage = getErrorMessage(saveConfigError || configError);

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!canSave || savingConfig) return;

        try {
            await saveConfig({ adAccountId: adAccountId.trim() });
            toast.success("Meta Ads Insights guardado. Ya puedes ver tus campañas en Tendencias.");
        } catch {
            // El error se muestra en el Alert de abajo vía saveConfigError.
        }
    };

    return (
        <Card>
            <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <CardTitle className="flex items-center gap-2">
                            <Megaphone className="h-5 w-5 text-[#773AFB]" />
                            Meta Ads Insights
                        </CardTitle>
                        <CardDescription>
                            Conecta tu cuenta publicitaria para ver el rendimiento de tus campañas de Meta dentro del
                            dashboard, en la pestaña Tendencias.
                        </CardDescription>
                        <IntegrationGuideButton
                            guideId="meta-ads"
                            label="Ver guía paso a paso para creación"
                            className="mt-2 self-start"
                        />
                    </div>
                    <Badge variant={config?.configured ? "default" : "outline"}>
                        {config?.configured ? "Configurado" : "Sin configurar"}
                    </Badge>
                </div>
            </CardHeader>

            <CardContent>
                <form className="space-y-4" onSubmit={handleSubmit}>
                    {!hasStoredToken ? (
                        <Alert>
                            <AlertDescription>
                                Primero guarda tu token en <strong>«Tu conexión con Meta»</strong>, arriba. Con eso
                                queda listo también para Conversions API.
                            </AlertDescription>
                        </Alert>
                    ) : null}

                    {errorMessage ? (
                        <Alert variant="destructive">
                            <AlertDescription>{errorMessage}</AlertDescription>
                        </Alert>
                    ) : null}

                    <div className="grid gap-4">
                        <div className="grid gap-2 md:max-w-[420px]">
                            <Label htmlFor="meta-ad-account-id">ID de cuenta publicitaria</Label>
                            <Input
                                id="meta-ad-account-id"
                                value={adAccountId}
                                onChange={(event) => {
                                    resetSaveConfig();
                                    setAdAccountId(event.target.value);
                                }}
                                placeholder="act_1234567890"
                                autoComplete="off"
                                disabled={configLoading || savingConfig}
                            />
                            <p className="text-xs text-muted-foreground">
                                Lo encuentras en el Administrador de anuncios de Meta. Puedes pegarlo con o sin el
                                prefijo <code>act_</code>.
                            </p>
                        </div>
                    </div>

                    {config?.configured ? (
                        <p className="text-xs text-muted-foreground">
                            Conectado con el token que termina en {config.tokenLast4 || "····"}, sobre{" "}
                            {config.graphApiVersion || "la versión guardada"}
                            {config.updatedAt
                                ? `. Última actualización: ${new Date(config.updatedAt).toLocaleString("es-EC")}`
                                : ""}
                            .
                        </p>
                    ) : null}

                    <div className="flex flex-wrap justify-end gap-2">
                        <Button type="submit" disabled={!canSave || configLoading || savingConfig} className="gap-2">
                            <Save className="h-4 w-4" />
                            {savingConfig ? "Guardando..." : "Guardar"}
                        </Button>
                    </div>
                </form>

                <section className="mt-5 rounded-lg border p-3">
                    <p className="text-sm font-medium">¿Meta no te deja agregar un usuario del sistema?</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                        Si Meta no te deja agregar un usuario del sistema y tienes que crear una app, o si prefieres
                        crear tu propia app, aquí tienes la guía para hacerlo: crear la app en Meta for Developers y
                        asignarla al usuario del sistema.
                    </p>
                    <IntegrationGuideButton
                        guideId="meta-crear-app"
                        label="Ver guía: crear la app en Meta"
                        variant="outline"
                        className="mt-2"
                    />
                </section>
            </CardContent>
        </Card>
    );
};
