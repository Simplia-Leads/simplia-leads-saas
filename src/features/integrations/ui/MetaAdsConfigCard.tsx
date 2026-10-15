import { FormEvent, useEffect, useState } from "react";
import { KeyRound, Megaphone, Save, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/shared/ui/forms/PasswordInput";
import { IntegrationGuideButton } from "@/shared/ui/integration-guide/IntegrationGuideButton";
import { useChatwootAccountId } from "@/hooks/useChatwootAccountId";
import { useMetaAdsCampaignConfig } from "@/hooks/useMetaAdsCampaignConfig";

const getErrorMessage = (error: unknown) => {
    if (!error) return "";
    if (error instanceof Error) return error.message;
    return String(error);
};

/**
 * Meta Ads Insights: cuenta publicitaria + token con los que el backend trae
 * las campañas que se ven en Tendencias. Antes era un diálogo dentro de esa
 * pestaña; desde SL-PMO-014 se configura aquí y allí solo se lee el reporte.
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
        revokeToken,
        revokingToken,
    } = useMetaAdsCampaignConfig(hasChatwootAccountId);
    // Si ya cargó una vez y el account id vuelve a quedar null un instante
    // (refresco de sesión), no debe re-deshabilitarse el formulario lleno.
    const configLoading = configLoadingFromQuery || (!hasChatwootAccountId && !config);

    const [adAccountId, setAdAccountId] = useState("");
    const [accessToken, setAccessToken] = useState("");
    const [graphApiVersion, setGraphApiVersion] = useState("v20.0");

    useEffect(() => {
        setAdAccountId(config?.adAccountId || "");
        setAccessToken("");
        setGraphApiVersion(config?.graphApiVersion || "v20.0");
    }, [config?.adAccountId, config?.graphApiVersion]);

    const hasStoredToken = Boolean(config?.tokenLast4);
    const canSave = Boolean(adAccountId.trim() && (accessToken.trim() || hasStoredToken));
    const errorMessage = getErrorMessage(saveConfigError || configError);

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!canSave || savingConfig) return;

        try {
            await saveConfig({
                adAccountId: adAccountId.trim(),
                accessToken: accessToken.trim() || undefined,
                graphApiVersion: graphApiVersion.trim() || "v20.0",
            });
            setAccessToken("");
            toast.success("Meta Ads Insights guardado. Ya puedes ver tus campañas en Tendencias.");
        } catch {
            // El error se muestra en el Alert de abajo vía saveConfigError.
        }
    };

    const handleRevoke = async () => {
        if (revokingToken) return;
        try {
            await revokeToken();
            toast.success("Token de Meta Ads revocado. Las campañas dejarán de cargarse hasta que guardes uno nuevo.");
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
                            <Megaphone className="h-5 w-5 text-[#773AFB]" />
                            Meta Ads Insights
                        </CardTitle>
                        <CardDescription>
                            Conecta tu cuenta publicitaria para ver el rendimiento de tus campañas de Meta dentro del
                            dashboard, en la pestaña Tendencias.
                        </CardDescription>
                        <IntegrationGuideButton guideId="meta-ads" className="mt-2 self-start" />
                    </div>
                    <Badge variant={config?.configured ? "default" : "outline"}>
                        {config?.configured ? "Configurado" : "Sin configurar"}
                    </Badge>
                </div>
            </CardHeader>

            <CardContent>
                <form className="space-y-4" onSubmit={handleSubmit}>
                    <div className="rounded-lg border bg-muted/20 p-3 text-sm">
                        <div className="flex items-start gap-2">
                            <ShieldCheck className="mt-0.5 h-4 w-4 text-emerald-600" />
                            <div>
                                <p className="font-medium">Tu token queda protegido</p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                    Se guarda cifrado y el navegador solo ve sus últimos caracteres. Nunca se devuelve
                                    completo.
                                </p>
                            </div>
                        </div>
                    </div>

                    {errorMessage ? (
                        <Alert variant="destructive">
                            <AlertDescription>{errorMessage}</AlertDescription>
                        </Alert>
                    ) : null}

                    <div className="grid gap-4 md:grid-cols-2">
                        <div className="grid gap-2">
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

                        <div className="grid gap-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <Label htmlFor="meta-access-token">Token de acceso</Label>
                                {hasStoredToken ? (
                                    <Badge variant="outline" className="gap-1">
                                        <KeyRound className="h-3 w-3" />
                                        Termina en {config?.tokenLast4}
                                    </Badge>
                                ) : null}
                            </div>
                            <PasswordInput
                                id="meta-access-token"
                                value={accessToken}
                                onChange={(event) => {
                                    resetSaveConfig();
                                    setAccessToken(event.target.value);
                                }}
                                placeholder={hasStoredToken ? "Vacío conserva el token guardado" : "EAAB..."}
                                autoComplete="new-password"
                                disabled={configLoading || savingConfig}
                            />
                            <p className="text-xs text-muted-foreground">
                                Token de larga duración. Si ya hay uno guardado, llena este campo solo para cambiarlo.
                            </p>
                        </div>
                    </div>

                    <div className="grid gap-2 md:max-w-[240px]">
                        <Label htmlFor="meta-graph-version">Versión de la Graph API</Label>
                        <Input
                            id="meta-graph-version"
                            value={graphApiVersion}
                            onChange={(event) => {
                                resetSaveConfig();
                                setGraphApiVersion(event.target.value);
                            }}
                            placeholder="v20.0"
                            autoComplete="off"
                            disabled={configLoading || savingConfig}
                        />
                        <p className="text-xs text-muted-foreground">Déjalo en v20.0 salvo que te pidamos cambiarlo.</p>
                    </div>

                    <div className="flex flex-wrap justify-end gap-2">
                        {hasStoredToken ? (
                            <Button
                                type="button"
                                variant="ghost"
                                className="text-destructive hover:text-destructive"
                                disabled={configLoading || savingConfig || revokingToken}
                                onClick={() => void handleRevoke()}
                            >
                                {revokingToken ? "Revocando..." : "Revocar token"}
                            </Button>
                        ) : null}
                        <Button type="submit" disabled={!canSave || configLoading || savingConfig} className="gap-2">
                            <Save className="h-4 w-4" />
                            {savingConfig ? "Guardando..." : "Guardar"}
                        </Button>
                    </div>
                </form>
            </CardContent>
        </Card>
    );
};
