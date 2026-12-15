import { FormEvent, useEffect, useState } from "react";
import { BadgeCheck, KeyRound, Link2, Save, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PasswordInput } from "@/shared/ui/forms/PasswordInput";
import { MetaPermissionsInfo } from "@/components/meta/MetaPermissionsInfo";
import { useChatwootAccountId } from "@/hooks/useChatwootAccountId";
import { useMetaCapiConfig } from "@/hooks/useMetaCapiConfig";
import {
    DEFAULT_META_GRAPH_VERSION,
    META_GRAPH_VERSIONS,
    isRetiredMetaGraphVersion,
    metaGraphVersionInfo,
} from "@/domain/meta/metaGraphVersion";

const getErrorMessage = (error: unknown) => {
    if (!error) return "";
    if (error instanceof Error) return error.message;
    return String(error);
};

const formatDay = (unixSeconds?: number) => {
    if (!unixSeconds) return "";
    const date = new Date(unixSeconds * 1000);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("es-EC");
};

/**
 * Tu conexión con Meta: UN token y UNA versión de la Graph API para las dos integraciones
 * (decisión del dueño, 2026-12-14).
 *
 * Antes cada tarjeta pedía su propio token. Es siempre el mismo token del mismo usuario del
 * sistema, así que pegarlo dos veces no aportaba nada y garantizaba que tarde o temprano quedaran
 * desincronizados: una integración viva y la otra muda, sin ningún error a la vista.
 */
export const MetaCredentialCard = () => {
    const chatwootAccountId = useChatwootAccountId();
    const hasChatwootAccountId = chatwootAccountId !== null;
    const {
        credential,
        configLoading: configLoadingFromQuery,
        saveCredential,
        saveCredentialError,
        resetSaveCredential,
        savingCredential,
        verifyCredential,
        verifyCredentialResult,
        verifyCredentialError,
        verifyingCredential,
        revokeToken,
        revokingToken,
    } = useMetaCapiConfig(hasChatwootAccountId);
    const configLoading = configLoadingFromQuery && !credential;

    const [accessToken, setAccessToken] = useState("");
    const [graphVersion, setGraphVersion] = useState(DEFAULT_META_GRAPH_VERSION);

    useEffect(() => {
        setAccessToken("");
        setGraphVersion(credential?.graphVersion || DEFAULT_META_GRAPH_VERSION);
    }, [credential?.graphVersion]);

    const connected = Boolean(credential?.connected);
    const storedVersion = credential?.graphVersion || "";
    // Un negocio guardado en una versión que Meta ya retiró sigue llamando a una API muerta: se le
    // dice aquí, y guardar lo deja en la recomendada.
    const retired = Boolean(storedVersion) && isRetiredMetaGraphVersion(storedVersion);
    const versionInfo = metaGraphVersionInfo(graphVersion);
    const canSave = Boolean(accessToken.trim() || (connected && graphVersion !== storedVersion));
    const errorMessage = getErrorMessage(saveCredentialError || verifyCredentialError);
    const checked = verifyCredentialResult;

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!canSave || savingCredential) return;
        try {
            await saveCredential({
                accessToken: accessToken.trim() || undefined,
                graphVersion,
            });
            setAccessToken("");
            toast.success("Conexión con Meta guardada. Vale para Meta Ads Insights y Conversions API.");
        } catch {
            // El detalle sale en el Alert de abajo: dice qué permiso falta y cómo resolverlo.
        }
    };

    const handleVerify = async () => {
        if (verifyingCredential) return;
        try {
            const result = await verifyCredential();
            if (result.problems?.length) {
                toast.warning("Meta respondió con observaciones sobre tu token.");
            } else {
                toast.success("Meta confirmó tu conexión.");
            }
        } catch {
            // Idem.
        }
    };

    const handleRevoke = async () => {
        if (revokingToken) return;
        try {
            await revokeToken();
            toast.success("Token de Meta revocado. Las dos integraciones quedan desconectadas.");
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "No se pudo revocar el token.");
        }
    };

    return (
        <Card className="border-[#773AFB]/30">
            <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <CardTitle className="flex items-center gap-2">
                            <Link2 className="h-5 w-5 text-[#773AFB]" />
                            Tu conexión con Meta
                        </CardTitle>
                        <CardDescription>
                            Un solo token para las dos integraciones de abajo. Se guarda cifrado y el navegador
                            nunca recibe el token completo.
                        </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={connected ? "default" : "outline"} className="gap-1">
                            {connected ? <BadgeCheck className="h-3 w-3" /> : null}
                            {connected ? "Conectado" : "Sin conectar"}
                        </Badge>
                        {connected && credential?.tokenLast4 ? (
                            <Badge variant="outline" className="gap-1">
                                <KeyRound className="h-3 w-3" />
                                Termina en {credential.tokenLast4}
                            </Badge>
                        ) : null}
                        <MetaPermissionsInfo />
                    </div>
                </div>
            </CardHeader>

            <CardContent>
                <form className="space-y-4" onSubmit={handleSubmit}>
                    {errorMessage ? (
                        <Alert variant="destructive">
                            {/* El error del token trae un problema por línea, con su solución. */}
                            <AlertDescription className="whitespace-pre-line">{errorMessage}</AlertDescription>
                        </Alert>
                    ) : null}

                    {retired ? (
                        <Alert>
                            <AlertDescription>
                                Tu conexión está en <strong>{storedVersion}</strong>, una versión que Meta ya
                                retiró. Guarda para pasarla a {DEFAULT_META_GRAPH_VERSION}.
                            </AlertDescription>
                        </Alert>
                    ) : null}

                    <div className="grid gap-4 md:grid-cols-2">
                        <div className="grid gap-2">
                            <Label htmlFor="meta-credential-token">Token de acceso</Label>
                            <PasswordInput
                                id="meta-credential-token"
                                value={accessToken}
                                onChange={(event) => {
                                    resetSaveCredential();
                                    setAccessToken(event.target.value);
                                }}
                                placeholder={connected ? "Vacío conserva el token guardado" : "EAAB..."}
                                autoComplete="new-password"
                                disabled={configLoading || savingCredential}
                            />
                            <p className="text-xs text-muted-foreground">
                                Token del usuario del sistema, con caducidad «Nunca». Al guardar le preguntamos a
                                Meta si sirve; si no sirve te decimos qué falta y conservamos el anterior.
                            </p>
                        </div>

                        <div className="grid gap-2">
                            <Label htmlFor="meta-credential-version">Versión de la Graph API</Label>
                            <Select
                                value={graphVersion}
                                onValueChange={(value) => {
                                    resetSaveCredential();
                                    setGraphVersion(value);
                                }}
                                disabled={configLoading || savingCredential}
                            >
                                <SelectTrigger id="meta-credential-version">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {META_GRAPH_VERSIONS.map((entry) => (
                                        <SelectItem key={entry.value} value={entry.value}>{entry.label}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <p className="text-xs text-muted-foreground">
                                {versionInfo
                                    ? `Meta la mantiene hasta el ${new Date(versionInfo.retiresOn).toLocaleDateString("es-EC")}.`
                                    : "Elige una de las versiones de la lista."}
                            </p>
                        </div>
                    </div>

                    {checked ? (
                        <div className="rounded-lg border bg-muted/20 p-3 text-xs">
                            <p className="font-medium">Lo que respondió Meta</p>
                            {checked.passed?.length ? (
                                <p className="mt-1 text-muted-foreground">Comprobado: {checked.passed.join("; ")}.</p>
                            ) : null}
                            {checked.expiresAt
                                ? (
                                    <p className="mt-1 text-amber-700">
                                        El token vence el {formatDay(checked.expiresAt)}: ese día dejaría de avisarle a
                                        Meta sin que nadie lo note.
                                    </p>
                                )
                                : <p className="mt-1 text-muted-foreground">El token no vence.</p>}
                            {checked.scopes?.length ? (
                                <p className="mt-1 break-words text-muted-foreground">
                                    Permisos: {checked.scopes.join(", ")}.
                                </p>
                            ) : null}
                            {checked.problems?.map((problem) => (
                                <p key={problem.code} className="mt-1 flex gap-1.5 text-destructive">
                                    <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                    <span>{problem.problem} {problem.fix}</span>
                                </p>
                            ))}
                            {checked.notices?.map((notice) => (
                                <p key={notice} className="mt-1 text-muted-foreground">{notice}</p>
                            ))}
                        </div>
                    ) : null}

                    <div className="flex flex-wrap justify-end gap-2">
                        {connected ? (
                            <Button
                                type="button"
                                variant="ghost"
                                className="text-destructive hover:text-destructive"
                                disabled={savingCredential || revokingToken}
                                onClick={() => void handleRevoke()}
                            >
                                {revokingToken ? "Revocando..." : "Revocar"}
                            </Button>
                        ) : null}
                        {connected ? (
                            <Button
                                type="button"
                                variant="outline"
                                disabled={savingCredential || verifyingCredential}
                                onClick={() => void handleVerify()}
                            >
                                {verifyingCredential ? "Comprobando..." : "Verificar conexión"}
                            </Button>
                        ) : null}
                        <Button type="submit" disabled={!canSave || configLoading || savingCredential} className="gap-2">
                            <Save className="h-4 w-4" />
                            {savingCredential ? "Guardando..." : "Guardar"}
                        </Button>
                    </div>
                </form>
            </CardContent>
        </Card>
    );
};
