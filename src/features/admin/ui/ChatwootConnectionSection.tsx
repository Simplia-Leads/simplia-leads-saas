import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Loader2, RefreshCw, Webhook } from "lucide-react";
import { toast } from "sonner";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { PasswordInput } from "@/shared/ui/forms/PasswordInput";
import {
    adminSaveChatwootAdminLogin,
    adminSaveChatwootCredentials,
    adminUpdateChatwootOauthAppsStatus,
    getOrganizationStatus,
} from "@/infrastructure/supabase/AdminPortalClient";
import { resolveChatwootActivationInput, SELF_HOSTED_URL_EXAMPLE } from "@/features/admin/model/chatwootConnectionInput";

interface ChatwootConnectionSectionProps {
    organizationId: string;
    organizationName: string;
    /** Notifica al padre (p. ej. para invalidar la lista de suscripciones). */
    onChanged: () => void;
}

/**
 * Revisa con qué instancia/cuenta de Chatwoot está conectado un negocio YA
 * ACTIVO y permite reconectarlo a una nueva URL+token — el caso de un
 * negocio de prueba cuya instancia self-hosted se recreó (mismo dominio,
 * token nuevo). PendingActivationsTab solo cubre la PRIMERA activación: un
 * negocio ya activo desaparece de esa lista para siempre.
 */
export const ChatwootConnectionSection = ({ organizationId, organizationName, onChanged }: ChatwootConnectionSectionProps) => {
    const queryClient = useQueryClient();
    const queryKey = ["admin", "organization-status", organizationId];
    const statusQuery = useQuery({ queryKey, queryFn: () => getOrganizationStatus(organizationId) });

    const [formOpen, setFormOpen] = useState(false);
    const [chatwootUrl, setChatwootUrl] = useState("");
    const [manualAccountId, setManualAccountId] = useState("");
    const [apiToken, setApiToken] = useState("");
    const [error, setError] = useState("");

    const [adminLoginOpen, setAdminLoginOpen] = useState(false);
    const [adminEmail, setAdminEmail] = useState("");
    const [adminPassword, setAdminPassword] = useState("");
    const [platformApiKey, setPlatformApiKey] = useState("");

    const resolution = resolveChatwootActivationInput(chatwootUrl, manualAccountId);
    const isSelfHosted = resolution.mode === "self_hosted";
    const hasUrlText = chatwootUrl.trim().length > 0;
    const accountIdFieldValue = isSelfHosted
        ? (resolution.accountId !== null ? String(resolution.accountId) : "")
        : manualAccountId;

    const mutation = useMutation({
        mutationFn: () => {
            if (resolution.error || resolution.accountId === null) {
                throw new Error(resolution.error ?? "Completa los datos de conexión de Chatwoot.");
            }
            return adminSaveChatwootCredentials(
                organizationId,
                apiToken.trim(),
                resolution.accountId,
                resolution.baseUrl,
            );
        },
        onSuccess: ({ warning }) => {
            toast.success(`Chatwoot de ${organizationName} reconectado`);
            if (warning) toast.warning(warning, { duration: 12000 });
            setFormOpen(false);
            setChatwootUrl("");
            setManualAccountId("");
            setApiToken("");
            setError("");
            void queryClient.invalidateQueries({ queryKey });
            onChanged();
        },
        onError: (err) => setError(err instanceof Error ? err.message : "No se pudo reconectar Chatwoot."),
    });

    // Solo self-hosted necesita esto: Cloud compartido ya trae su propia Meta
    // App/TikTok App lista, así que estos flags no se muestran para esos
    // negocios (el backend los trata siempre como "listo" de todas formas).
    const oauthAppsMutation = useMutation({
        mutationFn: (flags: { metaOauthAppReady?: boolean; tiktokOauthAppReady?: boolean }) =>
            adminUpdateChatwootOauthAppsStatus(organizationId, flags),
        onSuccess: () => {
            toast.success("Estado de las Apps de OAuth actualizado.");
            void queryClient.invalidateQueries({ queryKey });
        },
        onError: (err) => toast.error(err instanceof Error ? err.message : "No se pudo actualizar el estado de las Apps de OAuth."),
    });

    // Correo (siempre) + password de Cloud o clave de Platform API de
    // self-hosted (según con qué instancia esté conectado este negocio) de
    // la cuenta administradora que Simplia YA tiene en su Chatwoot — la
    // misma con la que se aprovisionaron etiquetas/atributos/webhooks al
    // activar. /integraciones la usa para conectar Facebook/Instagram/TikTok/
    // WhatsApp Embedded Signup sin crear nunca un agente nuevo.
    const adminLoginMutation = useMutation({
        mutationFn: () => adminSaveChatwootAdminLogin(organizationId, adminEmail.trim(), {
            ...(adminPassword.trim() ? { adminPassword: adminPassword.trim() } : {}),
            ...(platformApiKey.trim() ? { platformApiKey: platformApiKey.trim() } : {}),
        }),
        onSuccess: () => {
            toast.success("Cuenta administradora de Chatwoot guardada.");
            setAdminLoginOpen(false);
            setAdminEmail("");
            setAdminPassword("");
            setPlatformApiKey("");
            void queryClient.invalidateQueries({ queryKey });
        },
        onError: (err) => toast.error(err instanceof Error ? err.message : "No se pudo guardar la cuenta administradora de Chatwoot."),
    });

    const canSubmit =
        apiToken.trim().length > 0 &&
        resolution.accountId !== null &&
        resolution.error === null &&
        !mutation.isPending;

    const status = statusQuery.data;

    return (
        <section className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Webhook className="h-4 w-4" /> Conexión de Chatwoot
            </h3>

            {statusQuery.isLoading ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> Cargando conexión...
                </p>
            ) : statusQuery.error ? (
                <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>No se pudo cargar la conexión</AlertTitle>
                    <AlertDescription>
                        {statusQuery.error instanceof Error ? statusQuery.error.message : String(statusQuery.error)}
                    </AlertDescription>
                </Alert>
            ) : status ? (
                <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                    <div className="col-span-2">
                        <Badge variant={status.chatwootConfigured ? "default" : "secondary"}>
                            {status.chatwootConfigured ? "Conectado" : "Sin conectar"}
                        </Badge>
                    </div>
                    <div className="col-span-2">
                        <p className="text-muted-foreground">URL</p>
                        <p className="font-medium break-all">
                            {status.isSelfHosted ? status.chatwootBaseUrl : "Chatwoot Cloud (app.chatwoot.com)"}
                        </p>
                    </div>
                    <div>
                        <p className="text-muted-foreground">Account ID</p>
                        <p className="font-medium">{status.chatwootAccountId ?? "—"}</p>
                    </div>
                    <div>
                        <p className="text-muted-foreground">Token</p>
                        <p className="font-medium">
                            {status.chatwootApiTokenLastFour ? `Termina en …${status.chatwootApiTokenLastFour}` : "—"}
                        </p>
                    </div>
                    <div>
                        <p className="text-muted-foreground">Webhook</p>
                        <p className="font-medium">{status.webhookConfigured ? "Configurado" : "Sin configurar"}</p>
                    </div>
                    {status.isSelfHosted && (
                        <div className="col-span-2 space-y-2 rounded-md border p-3">
                            <p className="text-xs text-muted-foreground">
                                Self-hosted no trae la Meta App / TikTok App de Chatwoot Cloud. Márcalo solo después de
                                registrarla a mano en el <code>/super_admin</code> de esta instancia — mientras esté
                                apagado, el negocio ve Facebook/Instagram/TikTok/WhatsApp Embedded Signup como
                                "No disponible todavía" en /integraciones.
                            </p>
                            <div className="flex items-center justify-between gap-3">
                                <Label htmlFor={`meta-oauth-ready-${organizationId}`} className="text-sm font-normal">
                                    Meta App lista (Facebook, Instagram, WhatsApp Embedded Signup)
                                </Label>
                                <Switch
                                    id={`meta-oauth-ready-${organizationId}`}
                                    checked={status.metaOauthAppReady}
                                    disabled={oauthAppsMutation.isPending}
                                    onCheckedChange={(checked) => oauthAppsMutation.mutate({ metaOauthAppReady: checked })}
                                />
                            </div>
                            <div className="flex items-center justify-between gap-3">
                                <Label htmlFor={`tiktok-oauth-ready-${organizationId}`} className="text-sm font-normal">
                                    TikTok App lista
                                </Label>
                                <Switch
                                    id={`tiktok-oauth-ready-${organizationId}`}
                                    checked={status.tiktokOauthAppReady}
                                    disabled={oauthAppsMutation.isPending}
                                    onCheckedChange={(checked) => oauthAppsMutation.mutate({ tiktokOauthAppReady: checked })}
                                />
                            </div>
                        </div>
                    )}
                </div>
            ) : null}

            {status?.chatwootConfigured && (
                <div className="space-y-2 rounded-md border p-3 text-sm">
                    <p className="text-xs text-muted-foreground">
                        Cuenta administradora que Simplia ya usa en este Chatwoot (la misma con la que se
                        aprovisionaron etiquetas/atributos/webhooks al activar). <code>/integraciones</code> la
                        reutiliza para conectar Facebook/Instagram/TikTok/WhatsApp Embedded Signup sin crear nunca un
                        agente nuevo.
                    </p>
                    <div className="flex items-center justify-between">
                        <div>
                            <p className="text-muted-foreground">Correo del administrador</p>
                            <p className="font-medium">{status.chatwootAdminEmail || "—"}</p>
                        </div>
                        <Badge variant={status.chatwootAdminLoginConfigured ? "default" : "secondary"}>
                            {status.chatwootAdminLoginConfigured ? "Configurada" : "Falta configurar"}
                        </Badge>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => setAdminLoginOpen((current) => !current)}>
                        {status.chatwootAdminLoginConfigured ? "Cambiar cuenta administradora" : "Configurar cuenta administradora"}
                    </Button>
                    {adminLoginOpen && (
                        <div className="space-y-3 rounded-md border p-3">
                            <div className="space-y-2">
                                <Label htmlFor={`admin-login-email-${organizationId}`}>Correo del administrador</Label>
                                <Input
                                    id={`admin-login-email-${organizationId}`}
                                    type="email"
                                    placeholder="admin@simpliaconsulting.com"
                                    value={adminEmail}
                                    onChange={(event) => setAdminEmail(event.target.value)}
                                    disabled={adminLoginMutation.isPending}
                                />
                            </div>
                            {status.isSelfHosted ? (
                                <div className="space-y-2">
                                    <Label htmlFor={`admin-login-platform-key-${organizationId}`}>
                                        Clave de Platform API (self-hosted)
                                    </Label>
                                    <PasswordInput
                                        id={`admin-login-platform-key-${organizationId}`}
                                        autoComplete="off"
                                        value={platformApiKey}
                                        onChange={(event) => setPlatformApiKey(event.target.value)}
                                        disabled={adminLoginMutation.isPending}
                                        revealLabel="Mostrar clave"
                                        hideLabel="Ocultar clave"
                                    />
                                    <div className="text-xs text-muted-foreground space-y-1">
                                        <p>
                                            <strong className="text-foreground">No es una contraseña.</strong> Es un
                                            token que solo existe en Chatwoot self-hosted (Chatwoot Cloud no lo
                                            ofrece) y que deja autenticar al navegador del negocio sin pedirle nunca
                                            ni correo ni contraseña.
                                        </p>
                                        <p>
                                            <strong className="text-foreground">Dónde se consigue</strong>: entra con
                                            tu usuario Super Admin a{" "}
                                            <code>{status.chatwootBaseUrl}/super_admin/platform_apps</code>, crea una
                                            Platform App si todavía no existe una para esta instancia, y copia el{" "}
                                            <code>access_token</code> que te muestra. Es <strong>uno por
                                            instancia</strong> (no por negocio) — solo hace falta crearla una vez. Deja
                                            vacío si ya está guardada y solo quieres cambiar el correo.
                                        </p>
                                    </div>
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    <Label htmlFor={`admin-login-password-${organizationId}`}>
                                        Password (solo respaldo para Cloud)
                                    </Label>
                                    <PasswordInput
                                        id={`admin-login-password-${organizationId}`}
                                        autoComplete="off"
                                        value={adminPassword}
                                        onChange={(event) => setAdminPassword(event.target.value)}
                                        disabled={adminLoginMutation.isPending}
                                        revealLabel="Mostrar password"
                                        hideLabel="Ocultar password"
                                    />
                                    <p className="text-xs text-muted-foreground">
                                        Chatwoot Cloud no ofrece el token de Platform API (es exclusivo de
                                        self-hosted), así que aquí sí se guarda el password real de esa cuenta — pero
                                        solo se usa en el caso raro de que la sesión del navegador del negocio haya
                                        expirado. Nunca se le muestra al negocio. Deja vacío si ya está guardado y
                                        solo quieres cambiar el correo.
                                    </p>
                                </div>
                            )}
                            <Button
                                type="button"
                                size="sm"
                                disabled={!adminEmail.trim() || adminLoginMutation.isPending}
                                onClick={() => adminLoginMutation.mutate()}
                            >
                                {adminLoginMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                Guardar
                            </Button>
                        </div>
                    )}
                </div>
            )}

            <Button variant="outline" size="sm" onClick={() => setFormOpen((current) => !current)}>
                <RefreshCw className="mr-2 h-4 w-4" />
                {status?.chatwootConfigured ? "Cambiar conexión de Chatwoot" : "Conectar Chatwoot"}
            </Button>

            {formOpen && (
                <div className="space-y-3 rounded-md border p-3">
                    {error && (
                        <Alert variant="destructive">
                            <AlertCircle className="h-4 w-4" />
                            <AlertTitle>No se pudo reconectar</AlertTitle>
                            <AlertDescription>{error}</AlertDescription>
                        </Alert>
                    )}
                    <div className="rounded-md border border-muted bg-muted/40 p-3 text-xs text-muted-foreground space-y-1">
                        <p>
                            <strong className="text-foreground">Self-hosted</strong> (instancia propia, ej. Railway): pega la{" "}
                            <strong>URL COMPLETA</strong> de la cuenta, incluida la parte <code>/app/accounts/N</code>. Ejemplo:{" "}
                            <code>{SELF_HOSTED_URL_EXAMPLE}</code>.
                        </p>
                        <p><strong className="text-foreground">Chatwoot Cloud</strong>: deja la URL vacía y escribe solo el número en Account ID.</p>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor={`reconnect-url-${organizationId}`}>URL de la cuenta de Chatwoot</Label>
                        <Input
                            id={`reconnect-url-${organizationId}`}
                            placeholder={SELF_HOSTED_URL_EXAMPLE}
                            value={chatwootUrl}
                            onChange={(event) => setChatwootUrl(event.target.value)}
                            disabled={mutation.isPending}
                            aria-invalid={Boolean(hasUrlText && resolution.error)}
                        />
                        {hasUrlText && resolution.error && (
                            <p className="text-xs font-medium text-destructive">⚠ {resolution.error}</p>
                        )}
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor={`reconnect-token-${organizationId}`}>API access token de Chatwoot</Label>
                        <PasswordInput
                            id={`reconnect-token-${organizationId}`}
                            autoComplete="off"
                            value={apiToken}
                            onChange={(event) => setApiToken(event.target.value)}
                            disabled={mutation.isPending}
                            revealLabel="Mostrar token"
                            hideLabel="Ocultar token"
                        />
                        <p className="text-xs text-muted-foreground">
                            Cópialo desde Perfil → Access Token de un usuario que pueda administrar
                            Configuración de la cuenta → Integraciones → Webhooks en esta cuenta.
                        </p>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor={`reconnect-account-${organizationId}`}>Account ID de Chatwoot</Label>
                        <Input
                            id={`reconnect-account-${organizationId}`}
                            inputMode="numeric"
                            placeholder="1"
                            value={accountIdFieldValue}
                            onChange={(event) => setManualAccountId(event.target.value)}
                            disabled={isSelfHosted || mutation.isPending}
                            readOnly={isSelfHosted}
                        />
                    </div>
                    <AlertDialog>
                        <AlertDialogTrigger asChild>
                            <Button type="button" size="sm" disabled={!canSubmit}>
                                {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                Reemplazar conexión
                            </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                            <AlertDialogHeader>
                                <AlertDialogTitle>Confirma la reconexión</AlertDialogTitle>
                                <AlertDialogDescription>
                                    Vas a apuntar <strong>{organizationName}</strong> a la cuenta de Chatwoot{" "}
                                    <strong>{resolution.accountId}</strong>
                                    {resolution.baseUrl ? <> en <strong>{resolution.baseUrl}</strong></> : <> en <strong>Chatwoot Cloud</strong></>}{" "}
                                    (token termina en <strong>…{apiToken.trim().slice(-4)}</strong>). Esto reemplaza la conexión
                                    actual, re-crea webhooks/etiquetas/atributos contra la instancia nueva y actualiza los secretos
                                    guardados. No borra conversaciones ya sincronizadas.
                                </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogCancel>Revisar de nuevo</AlertDialogCancel>
                                <AlertDialogAction disabled={mutation.isPending} onClick={() => mutation.mutate()}>
                                    Confirmar y reconectar
                                </AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>
                </div>
            )}
        </section>
    );
};
