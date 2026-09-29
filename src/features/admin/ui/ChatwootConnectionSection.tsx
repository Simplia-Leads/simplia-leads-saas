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
import { PasswordInput } from "@/shared/ui/forms/PasswordInput";
import { adminSaveChatwootCredentials, getOrganizationStatus } from "@/infrastructure/supabase/AdminPortalClient";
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
    const [appOpenAiKey, setAppOpenAiKey] = useState("");
    const [error, setError] = useState("");

    const resolution = resolveChatwootActivationInput(chatwootUrl, manualAccountId);
    const isSelfHosted = resolution.mode === "self_hosted";
    const hasUrlText = chatwootUrl.trim().length > 0;
    const accountIdFieldValue = isSelfHosted
        ? (resolution.accountId !== null ? String(resolution.accountId) : "")
        : manualAccountId;

    const appOpenAiKeyValid = appOpenAiKey.trim().length === 0
        || (appOpenAiKey.trim().startsWith("sk-") && appOpenAiKey.trim().length >= 20);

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
                appOpenAiKey.trim() || undefined,
            );
        },
        onSuccess: ({ warning }) => {
            toast.success(`Chatwoot de ${organizationName} reconectado`);
            if (warning) toast.warning(warning, { duration: 12000 });
            setFormOpen(false);
            setChatwootUrl("");
            setManualAccountId("");
            setApiToken("");
            setAppOpenAiKey("");
            setError("");
            void queryClient.invalidateQueries({ queryKey });
            onChanged();
        },
        onError: (err) => setError(err instanceof Error ? err.message : "No se pudo reconectar Chatwoot."),
    });

    const canSubmit =
        apiToken.trim().length > 0 &&
        appOpenAiKeyValid &&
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
                        <p className="font-medium break-all">{status.chatwootBaseUrl || "Chatwoot Cloud (app.chatwoot.com)"}</p>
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
                    <div>
                        <p className="text-muted-foreground">OpenAI (app)</p>
                        <p className="font-medium">{status.openaiAppConfigured ? "Configurada" : "Sin configurar"}</p>
                    </div>
                </div>
            ) : null}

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
                    <div className="space-y-2">
                        <Label htmlFor={`reconnect-openai-${organizationId}`}>
                            API key de OpenAI de la app <span className="text-muted-foreground font-normal">(opcional)</span>
                        </Label>
                        <PasswordInput
                            id={`reconnect-openai-${organizationId}`}
                            autoComplete="off"
                            placeholder="sk-..."
                            value={appOpenAiKey}
                            onChange={(event) => setAppOpenAiKey(event.target.value)}
                            disabled={mutation.isPending}
                            revealLabel="Mostrar API key"
                            hideLabel="Ocultar API key"
                        />
                        <p className="text-xs text-muted-foreground">
                            {status?.openaiAppConfigured
                                ? "Ya está configurada — déjalo vacío para conservarla."
                                : "Este negocio todavía no tiene una — obligatoria para dejarlo operativo."}
                        </p>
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
