import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { onboardingProjectPath } from "@/app/routes";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Eye, EyeOff, ExternalLink, Loader2, RefreshCw, RotateCcw, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
    adminRetryTrialActivation,
    adminSaveChatwootCredentials,
    listPendingActivations,
} from "@/infrastructure/supabase/AdminPortalClient";
import { supportClient } from "@/infrastructure/supabase/SupportClient";
import type { OrgFilter, PendingActivationRow } from "@/features/admin/model/types";
import { REVIEW_STATUS_LABELS, reviewStatusBadgeClassName } from "@/features/admin/model/statusLabels";
import { resolveChatwootActivationInput, SELF_HOSTED_URL_EXAMPLE } from "@/features/admin/model/chatwootConnectionInput";

const formatDate = (value: string | null) =>
    value ? new Date(value).toLocaleString("es-EC", { dateStyle: "medium", timeStyle: "short" }) : "—";

const ActivationForm = ({ row, onActivated }: { row: PendingActivationRow; onActivated: () => void }) => {
    const [chatwootUrl, setChatwootUrl] = useState("");
    const [manualAccountId, setManualAccountId] = useState("");
    const [apiToken, setApiToken] = useState("");
    const [showApiToken, setShowApiToken] = useState(false);
    // Clave de OpenAI de la APP: la crea Simplia en el Project propio de este
    // cliente (Simplia Leads SaaS - <Negocio>) y cubre reportes + Asistente de Ventas.
    // Es distinta de la clave del bot, que trae y paga el propio negocio.
    const [appOpenAiKey, setAppOpenAiKey] = useState("");
    const [showAppOpenAiKey, setShowAppOpenAiKey] = useState(false);
    const [whatsappGroupUrl, setWhatsappGroupUrl] = useState("");
    const [error, setError] = useState("");
    const [warning, setWarning] = useState("");

    // Single source of truth for the two accepted shapes (Cloud = número a mano;
    // self-hosted = URL COMPLETA con /app/accounts/N). No auto-fill del Account ID:
    // si la URL self-hosted no lo trae, resolution.error bloquea el submit.
    const resolution = resolveChatwootActivationInput(chatwootUrl, manualAccountId);
    const isSelfHosted = resolution.mode === "self_hosted";
    const hasUrlText = chatwootUrl.trim().length > 0;

    const mutation = useMutation({
        mutationFn: async () => {
            if (resolution.error || resolution.accountId === null) {
                throw new Error(resolution.error ?? "Completa los datos de conexión de Chatwoot.");
            }
            return adminSaveChatwootCredentials(
                row.organizationId,
                apiToken.trim(),
                resolution.accountId,
                resolution.baseUrl,
                appOpenAiKey.trim(),
            );
        },
        onSuccess: async ({ warning: saveWarning, dashboardActive }) => {
            setWarning(saveWarning ?? "");
            if (dashboardActive) {
                toast.success(`Dashboard de ${row.organizationName} activado`);
                if (saveWarning) toast.warning(saveWarning, { duration: 12000 });
                // Best-effort: si se pegó el link del grupo de WhatsApp dedicado,
                // se registra como canal de soporte de esta empresa. Un fallo
                // aquí no debe bloquear la activación, que ya ocurrió.
                if (whatsappGroupUrl.trim()) {
                    try {
                        await supportClient.saveChannel({
                            organizationId: row.organizationId,
                            channelType: "whatsapp_group",
                            label: `Grupo de WhatsApp · ${row.organizationName}`,
                            destination: whatsappGroupUrl.trim(),
                            status: "active",
                        });
                    } catch (channelError) {
                        toast.error(
                            channelError instanceof Error
                                ? `No se pudo guardar el grupo de WhatsApp: ${channelError.message}`
                                : "No se pudo guardar el grupo de WhatsApp.",
                        );
                    }
                }
                onActivated();
                return;
            }
            setError("Las credenciales se guardaron, pero la activación todavía no terminó. Reintenta la sincronización.");
        },
        onError: (err) => setError(err instanceof Error ? err.message : "No se pudo activar el dashboard."),
    });
    const retryMutation = useMutation({
        mutationFn: () => adminRetryTrialActivation(row.organizationId),
        onSuccess: () => {
            toast.success(`Dashboard de ${row.organizationName} activado`);
            onActivated();
        },
        onError: (err) => setError(err instanceof Error ? err.message : "No se pudo reintentar la activación."),
    });

    const appOpenAiKeyValid = appOpenAiKey.trim().startsWith("sk-") && appOpenAiKey.trim().length >= 20;
    const canSubmit =
        apiToken.trim().length > 0 &&
        appOpenAiKeyValid &&
        resolution.accountId !== null &&
        resolution.error === null &&
        !mutation.isPending &&
        !retryMutation.isPending;
    const isPending = mutation.isPending || retryMutation.isPending;

    // En self-hosted el Account ID es de solo lectura (viene de la URL); en Cloud
    // es el número que el admin escribe a mano.
    const accountIdFieldValue = isSelfHosted
        ? (resolution.accountId !== null ? String(resolution.accountId) : "")
        : manualAccountId;

    return (
        <div className="space-y-4">
            {row.chatwootCredentialSaved && (
                <Alert>
                    <RotateCcw className="h-4 w-4" />
                    <AlertTitle>Activación técnica pendiente</AlertTitle>
                    <AlertDescription className="space-y-3">
                        <p>
                            Las credenciales y el webhook quedaron guardados, pero la sincronización inicial no terminó.
                            La prueba todavía no comenzó y el negocio permanece en esta cola.
                        </p>
                        {row.lastActivationFailedAt && (
                            <p className="text-xs">
                                Último intento fallido: {formatDate(row.lastActivationFailedAt)}.
                            </p>
                        )}
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isPending}
                            onClick={() => {
                                setError("");
                                setWarning("");
                                retryMutation.mutate();
                            }}
                        >
                            {retryMutation.isPending
                                ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                : <RotateCcw className="mr-2 h-4 w-4" />}
                            Reintentar sincronización y activar
                        </Button>
                    </AlertDescription>
                </Alert>
            )}
            {error && (
                <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>No se pudo activar</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                </Alert>
            )}
            {warning && (
                <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>Aviso</AlertTitle>
                    <AlertDescription>{warning}</AlertDescription>
                </Alert>
            )}
            <div className="flex items-center gap-2 pt-1">
                <h4 className="text-sm font-semibold text-foreground">Chatwoot</h4>
                <span className="h-px flex-1 bg-border" />
            </div>
            <div className="rounded-md border border-muted bg-muted/40 p-3 text-xs text-muted-foreground space-y-1">
                <p><strong className="text-foreground">¿Cómo lleno esto?</strong></p>
                <p><strong className="text-foreground">Chatwoot self-hosted</strong> (instancia propia, ej. Railway): pega abajo la <strong>URL COMPLETA</strong> de la cuenta, tal cual la ves en tu navegador — debe incluir la parte <code>/app/accounts/N</code>. Ejemplo: <code>{SELF_HOSTED_URL_EXAMPLE}</code>. De ahí se detectan la instancia y el Account ID.</p>
                <p><strong className="text-foreground">Chatwoot Cloud</strong> (app.chatwoot.com): deja la URL vacía y escribe solo el número en Account ID.</p>
            </div>
            <div className="space-y-2">
                <Label htmlFor={`chatwootUrl-${row.organizationId}`}>URL de la cuenta de Chatwoot <span className="text-muted-foreground font-normal">(solo self-hosted)</span></Label>
                <Input
                    id={`chatwootUrl-${row.organizationId}`}
                    placeholder={SELF_HOSTED_URL_EXAMPLE}
                    value={chatwootUrl}
                    onChange={(event) => setChatwootUrl(event.target.value)}
                    disabled={isPending}
                    aria-invalid={Boolean(hasUrlText && resolution.error)}
                />
                {!hasUrlText ? (
                    <p className="text-xs text-muted-foreground">
                        Déjala vacía si el negocio usa Chatwoot Cloud (app.chatwoot.com) y escribe solo el Account ID abajo.
                    </p>
                ) : resolution.error ? (
                    <p className="text-xs font-medium text-destructive">⚠ {resolution.error}</p>
                ) : (
                    <p className="text-xs text-muted-foreground">
                        ✓ Instancia detectada: <span className="text-foreground">{resolution.baseUrl}</span> · Account ID <span className="text-foreground">{resolution.accountId}</span>
                    </p>
                )}
            </div>
            <div className="space-y-2">
                <Label htmlFor={`apiToken-${row.organizationId}`}>API access token de Chatwoot</Label>
                <div className="relative">
                    <Input
                        id={`apiToken-${row.organizationId}`}
                        type={showApiToken ? "text" : "password"}
                        autoComplete="off"
                        value={apiToken}
                        onChange={(event) => setApiToken(event.target.value)}
                        disabled={isPending}
                        className="pr-10"
                    />
                    <button
                        type="button"
                        onClick={() => setShowApiToken((current) => !current)}
                        className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground"
                        aria-label={showApiToken ? "Ocultar token" : "Mostrar token"}
                        tabIndex={-1}
                    >
                        {showApiToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                </div>
            </div>
            <div className="space-y-2">
                <Label htmlFor={`accountId-${row.organizationId}`}>Account ID de Chatwoot</Label>
                <Input
                    id={`accountId-${row.organizationId}`}
                    inputMode="numeric"
                    placeholder="1"
                    value={accountIdFieldValue}
                    onChange={(event) => setManualAccountId(event.target.value)}
                    disabled={isSelfHosted || isPending}
                    readOnly={isSelfHosted}
                />
                <p className="text-xs text-muted-foreground">
                    {isSelfHosted
                        ? "Se toma automáticamente de la URL self-hosted. Para cambiarlo, corrige la URL de arriba."
                        : "Chatwoot Cloud: escribe solo el número de la cuenta (por ejemplo, 1)."}
                </p>
            </div>
            <div className="flex items-center gap-2 pt-2">
                <h4 className="text-sm font-semibold text-foreground">OpenAI</h4>
                <span className="h-px flex-1 bg-border" />
            </div>
            <div className="space-y-2 rounded-lg border border-dashed p-3">
                <Label htmlFor={`appOpenAiKey-${row.organizationId}`}>API key de OpenAI de la app</Label>
                <div className="relative">
                    <Input
                        id={`appOpenAiKey-${row.organizationId}`}
                        type={showAppOpenAiKey ? "text" : "password"}
                        autoComplete="off"
                        placeholder="sk-..."
                        value={appOpenAiKey}
                        onChange={(event) => setAppOpenAiKey(event.target.value)}
                        disabled={isPending}
                        className="pr-10"
                    />
                    <button
                        type="button"
                        onClick={() => setShowAppOpenAiKey((current) => !current)}
                        className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground"
                        aria-label={showAppOpenAiKey ? "Ocultar API key" : "Mostrar API key"}
                        tabIndex={-1}
                    >
                        {showAppOpenAiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                </div>
                <div className="text-xs text-muted-foreground">
                    <p>
                        Clave de <strong>Simplia</strong> (nosotros asumimos este costo). Cubre el dashboard, los reportes
                        y Asistente de Ventas. No confundir con la del bot, que trae el negocio.
                    </p>
                    <p className="mt-1">
                        Estándar: en OpenAI crea el Project{" "}
                        <code className="rounded bg-muted px-1">Simplia Leads SaaS - {row.organizationName}</code>{" "}
                        y dentro una key <strong>Owned by: Service account</strong> llamada{" "}
                        <code className="rounded bg-muted px-1">Simplia Leads SaaS - {row.organizationName} - App</code>.
                        Un Project por cliente es lo que permite ponerle un límite de gasto propio: fíjaselo según su plan.
                    </p>
                    {row.openaiBotConfigured
                        ? <p className="mt-1 text-foreground">✓ El negocio ya cargó su propia key para el bot.</p>
                        : <p className="mt-1 font-medium text-destructive">⚠ El negocio todavía no cargó su key de OpenAI para el bot.</p>}
                </div>
            </div>
            <div className="flex items-center gap-2 pt-2">
                <h4 className="text-sm font-semibold text-foreground">Soporte</h4>
                <span className="h-px flex-1 bg-border" />
            </div>
            <div className="space-y-2">
                <Label htmlFor={`whatsappGroup-${row.organizationId}`}>Grupo de WhatsApp del negocio <span className="text-muted-foreground font-normal">(opcional)</span></Label>
                <Input
                    id={`whatsappGroup-${row.organizationId}`}
                    placeholder="https://chat.whatsapp.com/..."
                    value={whatsappGroupUrl}
                    onChange={(event) => setWhatsappGroupUrl(event.target.value)}
                    disabled={isPending}
                />
                <p className="text-xs text-muted-foreground">
                    Crea el grupo dedicado a este negocio y pega aquí el link de invitación — se activa como su canal de WhatsApp en Contactarnos. Se puede cargar o cambiar después desde Soporte → Canales.
                </p>
            </div>
            <AlertDialog>
                <AlertDialogTrigger asChild>
                    <Button type="button" disabled={!canSubmit}>
                        {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        {row.chatwootCredentialSaved ? "Reemplazar credenciales y activar" : "Activar dashboard"}
                    </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Confirma la activación</AlertDialogTitle>
                        <AlertDialogDescription>
                            Vas a conectar la cuenta de Chatwoot <strong>{resolution.accountId}</strong>
                            {resolution.baseUrl ? <> en <strong>{resolution.baseUrl}</strong></> : <> en <strong>Chatwoot Cloud</strong></>} con el negocio{" "}
                            <strong>{row.organizationName}</strong> (token termina en <strong>…{apiToken.trim().slice(-4)}</strong>).
                            Esto crea los webhooks, etiquetas y atributos automáticamente, desbloquea su dashboard y le envía el correo de activación.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Revisar de nuevo</AlertDialogCancel>
                        <AlertDialogAction disabled={isPending} onClick={() => mutation.mutate()}>
                            Confirmar y activar
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            {isPending && (
                <p className="text-xs text-muted-foreground">
                    Conectando y creando webhooks, etiquetas y atributos en Chatwoot… puede tardar unos segundos.
                </p>
            )}
        </div>
    );
};

interface PendingActivationsTabProps {
    orgFilter: OrgFilter | null;
    onClearOrgFilter: () => void;
}

export const PendingActivationsTab = ({ orgFilter, onClearOrgFilter }: PendingActivationsTabProps) => {
    const queryClient = useQueryClient();
    const queryKey = ["admin", "pending-activations"];
    const query = useQuery({ queryKey, queryFn: listPendingActivations });
    const [openOrganizationId, setOpenOrganizationId] = useState<string | null>(null);
    const [searchText, setSearchText] = useState("");

    useEffect(() => {
        if (orgFilter) {
            setSearchText(orgFilter.organizationName);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [orgFilter?.organizationId]);

    if (query.isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" /> Cargando activaciones pendientes...
            </div>
        );
    }

    if (query.error) {
        return (
            <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>No se pudieron cargar las activaciones</AlertTitle>
                <AlertDescription>{query.error instanceof Error ? query.error.message : String(query.error)}</AlertDescription>
            </Alert>
        );
    }

    const rows = query.data ?? [];

    const filteredRows = rows.filter((row) => {
        const needle = searchText.trim().toLowerCase();
        if (!needle) return true;
        return row.organizationName.toLowerCase().includes(needle);
    });

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                    Negocios que completaron su onboarding y esperan que Simplia cree su cuenta de Chatwoot.
                </p>
                <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => void query.refetch()}>
                    <RefreshCw className="mr-2 h-4 w-4" />
                    Actualizar
                </Button>
            </div>

            <div className="relative w-full sm:w-72">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                    className="h-10 pl-9"
                    placeholder="Buscar por negocio..."
                    value={searchText}
                    onChange={(event) => setSearchText(event.target.value)}
                />
            </div>

            {orgFilter && (
                <Badge variant="secondary" className="gap-1 pr-1">
                    Filtrado por: {orgFilter.organizationName}
                    <button
                        type="button"
                        onClick={onClearOrgFilter}
                        className="ml-1 rounded-sm p-0.5 hover:bg-muted-foreground/20"
                        aria-label="Quitar filtro"
                    >
                        <X className="h-3 w-3" />
                    </button>
                </Badge>
            )}

            {filteredRows.length === 0 ? (
                <Card>
                    <CardContent className="flex items-center gap-3 py-10 text-muted-foreground">
                        <CheckCircle2 className="h-5 w-5 text-primary" />
                        {rows.length === 0 ? "No hay activaciones pendientes." : "Ningún negocio coincide con la búsqueda."}
                    </CardContent>
                </Card>
            ) : (
                <Card>
                    <CardContent className="pt-6 overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Negocio</TableHead>
                                    <TableHead>Correo del administrador</TableHead>
                                    <TableHead>Onboarding finalizado</TableHead>
                                    <TableHead>Integraciones del cliente</TableHead>
                                    <TableHead>Revisión</TableHead>
                                    <TableHead className="text-right">Acciones</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredRows.map((row) => (
                                    <TableRow key={row.organizationId}>
                                        <TableCell className="font-medium">{row.organizationName}</TableCell>
                                        <TableCell>{row.adminEmail || "—"}</TableCell>
                                        <TableCell>{formatDate(row.completedAt)}</TableCell>
                                        <TableCell>
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <Badge variant={row.clientIntegrationsReady ? "default" : "secondary"}>
                                                    {row.clientIntegrationsReady ? "Completas" : "Pendientes"}
                                                </Badge>
                                                {/*
                                                  Meta es opcional (SL-PMO-014): informativo,
                                                  nunca bloquea la activación. Si está, se copia
                                                  a cw.meta_*_configs al guardar Chatwoot.
                                                */}
                                                <Badge variant="outline" className="text-[10px] font-normal">
                                                    Meta:{" "}
                                                    {row.metaAdsConfigured && row.metaCapiConfigured
                                                        ? "Ads + CAPI"
                                                        : row.metaAdsConfigured
                                                            ? "solo Ads"
                                                            : row.metaCapiConfigured
                                                                ? "solo CAPI"
                                                                : "sin configurar"}
                                                </Badge>
                                            </div>
                                        </TableCell>
                                        <TableCell>
                                            <Badge variant="outline" className={reviewStatusBadgeClassName(row.reviewStatus)}>
                                                {REVIEW_STATUS_LABELS[row.reviewStatus] ?? row.reviewStatus}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <div className="flex items-center justify-end gap-2">
                                                <Button variant="ghost" size="sm" asChild>
                                                    <Link to={onboardingProjectPath(row.projectId)}>
                                                        <ExternalLink className="mr-1 h-4 w-4" />
                                                        Revisar
                                                    </Link>
                                                </Button>
                                                <Button
                                                    variant={openOrganizationId === row.organizationId ? "secondary" : "default"}
                                                    size="sm"
                                                    onClick={() => setOpenOrganizationId(
                                                        openOrganizationId === row.organizationId ? null : row.organizationId,
                                                    )}
                                                >
                                                    Conectar
                                                </Button>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}

            {rows.filter((row) => row.organizationId === openOrganizationId).map((row) => (
                <Card key={row.organizationId} className="border-primary/40">
                    <CardHeader>
                        <CardTitle className="text-lg">Activar {row.organizationName}</CardTitle>
                        <CardDescription>
                            Dos cosas para dejar operativo el negocio: la cuenta de <strong>Chatwoot</strong> que creó Simplia
                            y la API key de <strong>OpenAI</strong> de la app. Ambas son obligatorias.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <ActivationForm
                            row={row}
                            onActivated={() => {
                                setOpenOrganizationId(null);
                                void queryClient.invalidateQueries({ queryKey });
                            }}
                        />
                    </CardContent>
                </Card>
            ))}
        </div>
    );
};
