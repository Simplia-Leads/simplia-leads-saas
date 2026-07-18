import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Eye, EyeOff, ExternalLink, Loader2, RefreshCw, Search, X } from "lucide-react";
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
import { listPendingActivations, adminSaveChatwootCredentials } from "@/infrastructure/supabase/AdminPortalClient";
import type { OrgFilter, PendingActivationRow } from "@/features/admin/model/types";
import { REVIEW_STATUS_LABELS, reviewStatusBadgeClassName } from "@/features/admin/model/statusLabels";
import { parseChatwootConnectionUrl } from "@/features/admin/model/chatwootConnectionInput";

const formatDate = (value: string | null) =>
    value ? new Date(value).toLocaleString("es-EC", { dateStyle: "medium", timeStyle: "short" }) : "—";

const ActivationForm = ({ row, onActivated }: { row: PendingActivationRow; onActivated: () => void }) => {
    const [chatwootUrl, setChatwootUrl] = useState("");
    const [baseUrl, setBaseUrl] = useState<string | null>(null);
    const [apiToken, setApiToken] = useState("");
    const [showApiToken, setShowApiToken] = useState(false);
    const [accountId, setAccountId] = useState("");
    const [error, setError] = useState("");
    const [warning, setWarning] = useState("");

    const handleUrlChange = (value: string) => {
        setChatwootUrl(value);
        const parsed = parseChatwootConnectionUrl(value);
        setBaseUrl(parsed.baseUrl);
        if (parsed.accountId !== null) setAccountId(String(parsed.accountId));
    };

    const mutation = useMutation({
        mutationFn: async () => {
            const numericAccountId = Number(accountId.trim());
            if (!Number.isFinite(numericAccountId) || numericAccountId <= 0) {
                throw new Error("El account ID debe ser un número válido.");
            }
            return adminSaveChatwootCredentials(row.organizationId, apiToken.trim(), numericAccountId, baseUrl);
        },
        onSuccess: ({ warning: saveWarning }) => {
            setWarning(saveWarning ?? "");
            toast.success(`Dashboard de ${row.organizationName} activado`);
            onActivated();
        },
        onError: (err) => setError(err instanceof Error ? err.message : "No se pudo activar el dashboard."),
    });

    const canSubmit = apiToken.trim().length > 0 && accountId.trim().length > 0 && !mutation.isPending;

    return (
        <div className="space-y-4">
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
            <div className="rounded-md border border-muted bg-muted/40 p-3 text-xs text-muted-foreground space-y-1">
                <p><strong className="text-foreground">¿Cómo lleno esto?</strong></p>
                <p><strong className="text-foreground">Chatwoot self-hosted</strong> (instancia propia, ej. Railway): pega abajo la <strong>URL completa</strong> de la cuenta, tal cual la ves en tu navegador (ej. <code>https://tu-instancia.up.railway.app/app/accounts/1/...</code>). Detecta la instancia y el Account ID automáticamente.</p>
                <p><strong className="text-foreground">Chatwoot Cloud</strong> (app.chatwoot.com): deja la URL vacía y escribe solo el número en Account ID.</p>
            </div>
            <div className="space-y-2">
                <Label htmlFor={`chatwootUrl-${row.organizationId}`}>URL de la cuenta de Chatwoot <span className="text-muted-foreground font-normal">(solo self-hosted)</span></Label>
                <Input
                    id={`chatwootUrl-${row.organizationId}`}
                    placeholder="https://tu-instancia.up.railway.app/app/accounts/1/profile/settings"
                    value={chatwootUrl}
                    onChange={(event) => handleUrlChange(event.target.value)}
                    disabled={mutation.isPending}
                />
                <p className="text-xs text-muted-foreground">
                    {baseUrl
                        ? `✓ Instancia detectada: ${baseUrl}${accountId.trim() ? ` · Account ID ${accountId.trim()}` : " · escribe el Account ID abajo"}`
                        : "Pega la URL completa (con /accounts/N/…). Déjala vacía si usas Chatwoot Cloud."}
                </p>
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
                        disabled={mutation.isPending}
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
                    value={accountId}
                    onChange={(event) => setAccountId(event.target.value)}
                    disabled={mutation.isPending}
                />
                <p className="text-xs text-muted-foreground">
                    Se autocompleta al pegar la URL (self-hosted). Para Chatwoot Cloud, escribe solo el número.
                </p>
            </div>
            <AlertDialog>
                <AlertDialogTrigger asChild>
                    <Button type="button" disabled={!canSubmit}>
                        {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Activar dashboard
                    </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Confirma la activación</AlertDialogTitle>
                        <AlertDialogDescription>
                            Vas a conectar la cuenta de Chatwoot <strong>{accountId.trim()}</strong>
                            {baseUrl ? <> en <strong>{baseUrl}</strong></> : null} con el negocio{" "}
                            <strong>{row.organizationName}</strong> (token termina en <strong>…{apiToken.trim().slice(-4)}</strong>).
                            Esto crea los webhooks, etiquetas y atributos automáticamente, desbloquea su dashboard y le envía el correo de activación.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Revisar de nuevo</AlertDialogCancel>
                        <AlertDialogAction disabled={mutation.isPending} onClick={() => mutation.mutate()}>
                            Confirmar y activar
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            {mutation.isPending && (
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
                                            <Badge variant={row.clientIntegrationsReady ? "default" : "secondary"}>
                                                {row.clientIntegrationsReady ? "Completas" : "Pendientes"}
                                            </Badge>
                                        </TableCell>
                                        <TableCell>
                                            <Badge variant="outline" className={reviewStatusBadgeClassName(row.reviewStatus)}>
                                                {REVIEW_STATUS_LABELS[row.reviewStatus] ?? row.reviewStatus}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <div className="flex items-center justify-end gap-2">
                                                <Button variant="ghost" size="sm" asChild>
                                                    <Link to={`/onboarding-bre/${row.projectId}`}>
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
                                                    Conectar Chatwoot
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
                            Self-hosted: pega la URL de la cuenta (autocompleta el account ID). Cloud: solo el account ID. Más el API access token que Simplia creó para este negocio.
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
