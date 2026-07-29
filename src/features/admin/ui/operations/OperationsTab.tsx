import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    AlertCircle,
    BellRing,
    CheckCircle2,
    Clock3,
    ExternalLink,
    Loader2,
    MailCheck,
    Plus,
    RefreshCw,
    Send,
    Siren,
    X,
} from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
    effectiveProviderStatus,
    isProviderStatusStale,
    PROVIDER_STATUS_EXPLANATIONS,
    PROVIDER_STATUS_LABELS,
    providerStatusClasses,
    sortProviderIncidents,
    type CustomerServiceNotice,
    type ProviderIncident,
    type ProviderStatusDashboard,
    type ProviderStatusRecipient,
} from "@/features/provider-status/model/types";
import {
    acknowledgeProviderIncident,
    assignProviderIncident,
    closeCustomerServiceNotice,
    getProviderStatusDashboard,
    manualSyncProviderStatus,
    publishCustomerServiceNotice,
    sendProviderStatusTestEmail,
    updateProviderStatusSettings,
} from "@/infrastructure/supabase/ProviderStatusClient";

export const PROVIDER_STATUS_QUERY_KEY = ["admin", "provider-status"] as const;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const formatUtc = (value: string | null): string => {
    if (!value) return "Sin dato";
    return new Intl.DateTimeFormat("es-EC", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
    }).format(new Date(value)) + " UTC";
};

const formatEcuador = (value: string | null): string => {
    if (!value) return "Sin dato";
    return new Intl.DateTimeFormat("es-EC", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "America/Guayaquil",
    }).format(new Date(value));
};

const StatusBadge = ({ status }: { status: keyof typeof PROVIDER_STATUS_LABELS }) => (
    <Badge variant="outline" className={providerStatusClasses(status)}>
        {PROVIDER_STATUS_LABELS[status]}
    </Badge>
);

const IncidentCard = ({
    incident,
    dashboard,
    onPublishNotice,
}: {
    incident: ProviderIncident;
    dashboard: ProviderStatusDashboard;
    onPublishNotice: (incident: ProviderIncident) => void;
}) => {
    const queryClient = useQueryClient();
    const [note, setNote] = useState(incident.internalNote ?? "");
    const invalidate = () => queryClient.invalidateQueries({ queryKey: PROVIDER_STATUS_QUERY_KEY });
    const acknowledge = useMutation({
        mutationFn: () => acknowledgeProviderIncident(incident.id, note),
        onSuccess: () => {
            toast.success("Incidente acusado y nota guardada.");
            void invalidate();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo acusar el incidente."),
    });
    const assign = useMutation({
        mutationFn: (assignedTo: string | null) => assignProviderIncident(incident.id, assignedTo),
        onSuccess: () => {
            toast.success("Responsable actualizado.");
            void invalidate();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo asignar el incidente."),
    });

    return (
        <Card className={incident.status === "resolved" ? "opacity-90" : "border-l-4 border-l-amber-400"}>
            <CardHeader className="gap-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge status={incident.status} />
                            {incident.acknowledgedAt && (
                                <Badge variant="secondary" className="gap-1">
                                    <CheckCircle2 className="h-3 w-3" /> Acusado
                                </Badge>
                            )}
                        </div>
                        <CardTitle className="text-lg">{incident.title}</CardTitle>
                        <CardDescription>
                            Inicio: {formatUtc(incident.startsAt)} · Ecuador: {formatEcuador(incident.startsAt)}
                        </CardDescription>
                    </div>
                    <Button asChild variant="outline" size="sm">
                        <a href={incident.sourceUrl} target="_blank" rel="noreferrer">
                            Fuente oficial <ExternalLink className="ml-2 h-4 w-4" />
                        </a>
                    </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                    {incident.affectedComponents.map((component) => (
                        <Badge key={component} variant="secondary">{component}</Badge>
                    ))}
                </div>
            </CardHeader>
            <CardContent className="space-y-5">
                <div className="space-y-3 border-l-2 pl-4">
                    {incident.updates.length === 0 && (
                        <p className="text-sm text-muted-foreground">El proveedor no publicó actualizaciones detalladas.</p>
                    )}
                    {[...incident.updates].reverse().map((update) => (
                        <div key={update.id} className="space-y-1">
                            <p className="text-xs font-medium text-muted-foreground">
                                {formatUtc(update.publishedAt)} · Ecuador: {formatEcuador(update.publishedAt)}
                            </p>
                            <p className="whitespace-pre-wrap text-sm leading-6">{update.message}</p>
                        </div>
                    ))}
                </div>

                <div className="grid gap-4 rounded-lg border bg-muted/20 p-4 md:grid-cols-2">
                    <div className="space-y-2">
                        <Label>Responsable interno</Label>
                        <Select
                            value={incident.assignedTo ?? "__none__"}
                            onValueChange={(value) => assign.mutate(value === "__none__" ? null : value)}
                            disabled={assign.isPending}
                        >
                            <SelectTrigger><SelectValue placeholder="Sin asignar" /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="__none__">Sin asignar</SelectItem>
                                {dashboard.admins.map((admin) => (
                                    <SelectItem key={admin.id} value={admin.id}>
                                        {admin.displayName || admin.email}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor={`note-${incident.id}`}>Nota interna de impacto</Label>
                        <Textarea
                            id={`note-${incident.id}`}
                            value={note}
                            onChange={(event) => setNote(event.target.value)}
                            placeholder="Qué procesos o clientes podrían estar afectados..."
                            rows={3}
                        />
                    </div>
                    <div className="flex flex-wrap gap-2 md:col-span-2">
                        <Button
                            size="sm"
                            onClick={() => acknowledge.mutate()}
                            disabled={acknowledge.isPending}
                        >
                            {acknowledge.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            {incident.acknowledgedAt ? "Guardar nota" : "Acusar incidente"}
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => onPublishNotice(incident)}>
                            <BellRing className="mr-2 h-4 w-4" /> Publicar aviso para clientes
                        </Button>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
};

const NoticeDialog = ({
    dashboard,
    incident,
    open,
    onOpenChange,
}: {
    dashboard: ProviderStatusDashboard;
    incident: ProviderIncident | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) => {
    const queryClient = useQueryClient();
    const [title, setTitle] = useState("");
    const [message, setMessage] = useState("");
    const [scope, setScope] = useState<"all" | "selected">("all");
    const [selectedIds, setSelectedIds] = useState<string[]>([]);

    useEffect(() => {
        if (!open) return;
        setTitle("");
        setMessage("");
        setScope("all");
        setSelectedIds([]);
    }, [open, incident?.id]);

    const publish = useMutation({
        mutationFn: () => publishCustomerServiceNotice({
            incidentId: incident?.id ?? null,
            title,
            message,
            scope,
            targetOrganizationIds: selectedIds,
        }),
        onSuccess: () => {
            toast.success("Aviso publicado en el portal de clientes.");
            onOpenChange(false);
            void queryClient.invalidateQueries({ queryKey: PROVIDER_STATUS_QUERY_KEY });
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo publicar el aviso."),
    });

    const toggleOrganization = (id: string, checked: boolean) => {
        setSelectedIds((current) => checked ? [...new Set([...current, id])] : current.filter((item) => item !== id));
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Publicar aviso para clientes</DialogTitle>
                    <DialogDescription>
                        Redacta el mensaje en español. No se copiará ni traducirá automáticamente el comunicado de Chatwoot.
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                    {incident && (
                        <Alert>
                            <Siren className="h-4 w-4" />
                            <AlertTitle>Fuente interna vinculada</AlertTitle>
                            <AlertDescription>{incident.title}</AlertDescription>
                        </Alert>
                    )}
                    <div className="space-y-2">
                        <Label htmlFor="notice-title">Título visible al cliente</Label>
                        <Input
                            id="notice-title"
                            value={title}
                            onChange={(event) => setTitle(event.target.value)}
                            placeholder="Intermitencia temporal en algunos canales"
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="notice-message">Mensaje</Label>
                        <Textarea
                            id="notice-message"
                            value={message}
                            onChange={(event) => setMessage(event.target.value)}
                            rows={6}
                            placeholder="Estamos observando intermitencias en algunas funciones. Nuestro equipo mantiene seguimiento..."
                        />
                    </div>
                    <div className="space-y-2">
                        <Label>Alcance obligatorio</Label>
                        <Select value={scope} onValueChange={(value) => setScope(value as "all" | "selected")}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">Todas las organizaciones</SelectItem>
                                <SelectItem value="selected">Organizaciones seleccionadas</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    {scope === "selected" && (
                        <div className="max-h-48 space-y-2 overflow-y-auto rounded-md border p-3">
                            {dashboard.organizations.map((organization) => (
                                <label key={organization.id} className="flex cursor-pointer items-center gap-2 text-sm">
                                    <Checkbox
                                        checked={selectedIds.includes(organization.id)}
                                        onCheckedChange={(checked) => toggleOrganization(organization.id, checked === true)}
                                    />
                                    {organization.name}
                                </label>
                            ))}
                        </div>
                    )}
                    <Card className="bg-slate-50">
                        <CardHeader className="pb-2">
                            <CardDescription>Vista previa</CardDescription>
                            <CardTitle className="text-base">{title || "Título del aviso"}</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <p className="whitespace-pre-wrap text-sm">{message || "El mensaje aparecerá aquí."}</p>
                        </CardContent>
                    </Card>
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
                    <Button
                        onClick={() => publish.mutate()}
                        disabled={publish.isPending || title.trim().length < 3 || message.trim().length < 10 || (scope === "selected" && selectedIds.length === 0)}
                    >
                        {publish.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                        Publicar aviso
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

const TechnicalRecipientsCard = ({ dashboard }: { dashboard: ProviderStatusDashboard }) => {
    const queryClient = useQueryClient();
    const [isEnabled, setIsEnabled] = useState(dashboard.source.isEnabled);
    const [emailEnabled, setEmailEnabled] = useState(dashboard.source.emailNotificationsEnabled);
    const [recipients, setRecipients] = useState<ProviderStatusRecipient[]>(dashboard.recipients);
    const [draft, setDraft] = useState("");

    useEffect(() => {
        setIsEnabled(dashboard.source.isEnabled);
        setEmailEnabled(dashboard.source.emailNotificationsEnabled);
        setRecipients(dashboard.recipients);
    }, [dashboard]);

    const invalidate = () => queryClient.invalidateQueries({ queryKey: PROVIDER_STATUS_QUERY_KEY });
    const save = useMutation({
        mutationFn: () => updateProviderStatusSettings({
            isEnabled,
            emailNotificationsEnabled: emailEnabled,
            recipients,
        }),
        onSuccess: () => {
            toast.success("Configuración técnica guardada.");
            void invalidate();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo guardar."),
    });
    const test = useMutation({
        mutationFn: sendProviderStatusTestEmail,
        onSuccess: () => {
            toast.success("Correo de prueba procesado. Revisa la auditoría de entregas.");
            void invalidate();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo enviar la prueba."),
    });
    const addRecipient = () => {
        const email = draft.trim().toLowerCase();
        if (!EMAIL_PATTERN.test(email)) {
            toast.error("Ingresa un correo válido.");
            return;
        }
        setRecipients((current) => current.some((recipient) => recipient.email === email)
            ? current
            : [...current, { email, isActive: true }]);
        setDraft("");
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-lg">Monitor y destinatarios técnicos</CardTitle>
                <CardDescription>
                    Lista independiente de pagos, activaciones y soporte. Los destinatarios inactivos se conservan sin recibir alertas.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
                <div className="flex items-center justify-between gap-4">
                    <div>
                        <p className="text-sm font-medium">Sondeo cada 5 minutos</p>
                        <p className="text-xs text-muted-foreground">El cron omite la sincronización si está desactivado.</p>
                    </div>
                    <Switch checked={isEnabled} onCheckedChange={setIsEnabled} />
                </div>
                <div className="flex items-center justify-between gap-4">
                    <div>
                        <p className="text-sm font-medium">Alertas internas por correo</p>
                        <p className="text-xs text-muted-foreground">Incidente, actualización, resolución, fallo y recuperación.</p>
                    </div>
                    <Switch checked={emailEnabled} onCheckedChange={setEmailEnabled} />
                </div>
                <div className="space-y-2">
                    {recipients.map((recipient) => (
                        <div key={recipient.email} className="flex items-center gap-2 rounded-md border p-2">
                            <Switch
                                checked={recipient.isActive}
                                onCheckedChange={(checked) => setRecipients((current) => current.map((item) =>
                                    item.email === recipient.email ? { ...item, isActive: checked } : item))}
                            />
                            <span className="min-w-0 flex-1 truncate text-sm">{recipient.email}</span>
                            <Button
                                size="icon"
                                variant="ghost"
                                aria-label={`Quitar ${recipient.email}`}
                                onClick={() => setRecipients((current) => current.filter((item) => item.email !== recipient.email))}
                            >
                                <X className="h-4 w-4" />
                            </Button>
                        </div>
                    ))}
                    <div className="flex gap-2">
                        <Input
                            type="email"
                            value={draft}
                            onChange={(event) => setDraft(event.target.value)}
                            placeholder="operaciones@simpliaconsulting.com"
                            onKeyDown={(event) => {
                                if (event.key === "Enter") {
                                    event.preventDefault();
                                    addRecipient();
                                }
                            }}
                        />
                        <Button variant="outline" onClick={addRecipient}><Plus className="mr-2 h-4 w-4" /> Agregar</Button>
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button onClick={() => save.mutate()} disabled={save.isPending || recipients.length === 0}>
                        {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Guardar
                    </Button>
                    <Button variant="outline" onClick={() => test.mutate()} disabled={test.isPending || recipients.every((item) => !item.isActive)}>
                        {test.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <MailCheck className="mr-2 h-4 w-4" />}
                        Enviar prueba
                    </Button>
                </div>
            </CardContent>
        </Card>
    );
};

const CloseNoticeDialog = ({
    notice,
    open,
    onOpenChange,
}: {
    notice: CustomerServiceNotice | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) => {
    const queryClient = useQueryClient();
    const [publishResolution, setPublishResolution] = useState(true);
    const [finalTitle, setFinalTitle] = useState("Servicio restablecido");
    const [finalMessage, setFinalMessage] = useState(
        "La intermitencia reportada fue resuelta y las funciones afectadas operan con normalidad. Continuaremos monitoreando el servicio.",
    );

    useEffect(() => {
        if (!open) return;
        setPublishResolution(notice?.noticeType !== "resolution");
        setFinalTitle("Servicio restablecido");
        setFinalMessage("La intermitencia reportada fue resuelta y las funciones afectadas operan con normalidad. Continuaremos monitoreando el servicio.");
    }, [open, notice?.id]);

    const closeNotice = useMutation({
        mutationFn: () => closeCustomerServiceNotice({
            noticeId: notice?.id ?? "",
            publishResolution,
            finalTitle,
            finalMessage,
        }),
        onSuccess: () => {
            toast.success(publishResolution ? "Aviso cerrado y banner final publicado." : "Aviso cerrado.");
            onOpenChange(false);
            void queryClient.invalidateQueries({ queryKey: PROVIDER_STATUS_QUERY_KEY });
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo cerrar el aviso."),
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-xl">
                <DialogHeader>
                    <DialogTitle>Cerrar aviso para clientes</DialogTitle>
                    <DialogDescription>
                        El incidente del proveedor y este aviso tienen ciclos independientes. Confirma qué verán los clientes al cerrar.
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                    <div className="flex items-center justify-between gap-4 rounded-md border p-3">
                        <div>
                            <p className="text-sm font-medium">Publicar banner final de resolución</p>
                            <p className="text-xs text-muted-foreground">Conserva el mismo alcance del aviso actual.</p>
                        </div>
                        <Switch checked={publishResolution} onCheckedChange={setPublishResolution} />
                    </div>
                    {publishResolution && (
                        <>
                            <div className="space-y-2">
                                <Label htmlFor="resolution-title">Título final</Label>
                                <Input id="resolution-title" value={finalTitle} onChange={(event) => setFinalTitle(event.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="resolution-message">Mensaje final</Label>
                                <Textarea
                                    id="resolution-message"
                                    rows={5}
                                    value={finalMessage}
                                    onChange={(event) => setFinalMessage(event.target.value)}
                                />
                            </div>
                        </>
                    )}
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
                    <Button
                        onClick={() => closeNotice.mutate()}
                        disabled={closeNotice.isPending || !notice || (publishResolution && (finalTitle.trim().length < 3 || finalMessage.trim().length < 10))}
                    >
                        {closeNotice.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Confirmar cierre
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export const OperationsTab = () => {
    const queryClient = useQueryClient();
    const query = useQuery({
        queryKey: PROVIDER_STATUS_QUERY_KEY,
        queryFn: getProviderStatusDashboard,
        refetchInterval: 60_000,
    });
    const [noticeIncident, setNoticeIncident] = useState<ProviderIncident | null>(null);
    const [noticeOpen, setNoticeOpen] = useState(false);
    const [closingNotice, setClosingNotice] = useState<CustomerServiceNotice | null>(null);
    const [closeNoticeOpen, setCloseNoticeOpen] = useState(false);
    const manualSync = useMutation({
        mutationFn: manualSyncProviderStatus,
        onSuccess: () => {
            toast.success("Sincronización completada.");
            void queryClient.invalidateQueries({ queryKey: PROVIDER_STATUS_QUERY_KEY });
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo sincronizar."),
    });
    const dashboard = query.data;
    const groupedComponents = useMemo(() => {
        const groups = new Map<string, NonNullable<typeof dashboard>["components"]>();
        for (const component of dashboard?.components ?? []) {
            groups.set(component.sectionName, [...(groups.get(component.sectionName) ?? []), component]);
        }
        return [...groups.entries()];
    }, [dashboard]);

    if (query.isLoading) {
        return <div className="flex justify-center gap-2 py-20 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /> Cargando operación...</div>;
    }
    if (query.error || !dashboard) {
        return (
            <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>No se pudo cargar Operación</AlertTitle>
                <AlertDescription>{query.error instanceof Error ? query.error.message : "Sin datos."}</AlertDescription>
            </Alert>
        );
    }

    const status = effectiveProviderStatus(dashboard.source);
    const stale = isProviderStatusStale(dashboard.source.lastSuccessAt);
    const incidents = sortProviderIncidents(dashboard.incidents);
    const activeIncidents = incidents.filter((incident) => incident.status !== "resolved");
    const resolvedIncidents = incidents.filter((incident) => incident.status === "resolved").slice(0, 10);
    const activeNotices = dashboard.notices.filter((notice) => notice.status === "active");

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h2 className="text-2xl font-bold">Operación · Estado de servicios</h2>
                    <p className="text-muted-foreground">Seguimiento global del proveedor. No diagnostica una cuenta o credencial particular.</p>
                </div>
                <Button onClick={() => manualSync.mutate()} disabled={manualSync.isPending}>
                    <RefreshCw className={`mr-2 h-4 w-4 ${manualSync.isPending ? "animate-spin" : ""}`} />
                    Actualizar ahora
                </Button>
            </div>

            <Card className={providerStatusClasses(status)}>
                <CardContent className="flex flex-col gap-4 p-6 md:flex-row md:items-center md:justify-between">
                    <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xl font-bold">{dashboard.source.displayName}</span>
                            <StatusBadge status={status} />
                        </div>
                        <p className="max-w-3xl text-sm">{PROVIDER_STATUS_EXPLANATIONS[status]}</p>
                        <p className="text-xs">
                            Última verificación exitosa: {formatEcuador(dashboard.source.lastSuccessAt)}
                            {stale && " · El dato superó 15 minutos y se considera no verificado."}
                        </p>
                    </div>
                    <Button asChild variant="outline">
                        <a href={dashboard.source.statusPageUrl} target="_blank" rel="noreferrer">
                            Estado oficial <ExternalLink className="ml-2 h-4 w-4" />
                        </a>
                    </Button>
                </CardContent>
            </Card>

            {dashboard.source.lastError && (
                <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>Error del monitor ({dashboard.source.consecutiveFailures} consecutivos)</AlertTitle>
                    <AlertDescription>{dashboard.source.lastError}</AlertDescription>
                </Alert>
            )}

            <div className="grid gap-4 md:grid-cols-2">
                {groupedComponents.map(([sectionName, components]) => (
                    <Card key={sectionName}>
                        <CardHeader>
                            <CardTitle className="text-lg">{sectionName}</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            {components.map((component) => (
                                <div key={component.id} className="flex items-center justify-between gap-3 border-b pb-3 last:border-0 last:pb-0">
                                    <div>
                                        <p className="text-sm font-medium">{component.publicName}</p>
                                        <p className="text-xs text-muted-foreground">
                                            Disponibilidad histórica: {component.availability === null ? "Sin dato" : `${component.availability}%`}
                                        </p>
                                    </div>
                                    <StatusBadge status={component.status} />
                                </div>
                            ))}
                        </CardContent>
                    </Card>
                ))}
            </div>

            <section className="space-y-4">
                <div>
                    <h3 className="text-xl font-semibold">Incidentes activos</h3>
                    <p className="text-sm text-muted-foreground">El texto se conserva en su idioma original como fuente oficial.</p>
                </div>
                {activeIncidents.length === 0 && (
                    <Alert>
                        <CheckCircle2 className="h-4 w-4" />
                        <AlertTitle>Sin incidentes activos</AlertTitle>
                        <AlertDescription>No hay reportes abiertos en la última sincronización.</AlertDescription>
                    </Alert>
                )}
                {activeIncidents.map((incident) => (
                    <IncidentCard
                        key={incident.id}
                        incident={incident}
                        dashboard={dashboard}
                        onPublishNotice={(selected) => {
                            setNoticeIncident(selected);
                            setNoticeOpen(true);
                        }}
                    />
                ))}
            </section>

            <section className="space-y-4">
                <h3 className="text-xl font-semibold">Avisos vigentes para clientes</h3>
                {activeNotices.length === 0 && <p className="text-sm text-muted-foreground">No hay banners activos.</p>}
                {activeNotices.map((notice) => (
                    <Card key={notice.id}>
                        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                            <div>
                                <p className="font-medium">{notice.title}</p>
                                <p className="whitespace-pre-wrap text-sm text-muted-foreground">{notice.message}</p>
                                <p className="mt-2 text-xs text-muted-foreground">
                                    {notice.scope === "all" ? "Todas las organizaciones" : `${notice.targetOrganizationIds.length} organizaciones`} · {formatEcuador(notice.publishedAt)}
                                </p>
                            </div>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                    setClosingNotice(notice);
                                    setCloseNoticeOpen(true);
                                }}
                            >
                                Cerrar aviso
                            </Button>
                        </CardContent>
                    </Card>
                ))}
            </section>

            <div className="grid gap-6 lg:grid-cols-2">
                <TechnicalRecipientsCard dashboard={dashboard} />
                <Card>
                    <CardHeader>
                        <CardTitle className="text-lg">Ejecuciones del monitor</CardTitle>
                        <CardDescription>La evidencia propia confirma si la función terminó, no solo si pg_cron despachó HTTP.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        {dashboard.syncRuns.slice(0, 10).map((run) => (
                            <div key={run.id} className="flex items-start justify-between gap-3 border-b pb-3 last:border-0">
                                <div>
                                    <p className="flex items-center gap-2 text-sm font-medium">
                                        <Clock3 className="h-4 w-4" /> {formatEcuador(run.startedAt)}
                                    </p>
                                    {run.errorMessage && <p className="mt-1 text-xs text-destructive">{run.errorMessage}</p>}
                                </div>
                                <Badge variant={run.status === "error" ? "destructive" : "secondary"}>
                                    {run.status === "success" ? "Exitosa" : run.status === "running" ? "En curso" : "Error"}
                                </Badge>
                            </div>
                        ))}
                    </CardContent>
                </Card>
            </div>

            <Card>
                <CardHeader>
                    <CardTitle className="text-lg">Auditoría de alertas técnicas</CardTitle>
                    <CardDescription>Deduplicación, reintentos y resultado devuelto por Resend.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                    {dashboard.deliveries.length === 0 && (
                        <p className="text-sm text-muted-foreground">Todavía no hay entregas registradas.</p>
                    )}
                    {dashboard.deliveries.slice(0, 10).map((delivery) => (
                        <div key={delivery.id} className="flex flex-col gap-2 border-b pb-3 last:border-0 sm:flex-row sm:items-start sm:justify-between">
                            <div>
                                <p className="text-sm font-medium">{delivery.eventType.replace(/_/g, " ")}</p>
                                <p className="text-xs text-muted-foreground">
                                    {formatEcuador(delivery.createdAt)} · {delivery.recipients.join(", ") || "Sin destinatarios"} · intento {delivery.attempts}
                                </p>
                                {delivery.lastError && <p className="mt-1 text-xs text-destructive">{delivery.lastError}</p>}
                            </div>
                            <Badge variant={delivery.status === "failed" ? "destructive" : "secondary"}>
                                {delivery.status === "sent" ? "Enviado" : delivery.status === "suppressed" ? "Suprimido" : delivery.status}
                            </Badge>
                        </div>
                    ))}
                </CardContent>
            </Card>

            <section className="space-y-4">
                <h3 className="text-xl font-semibold">Historial reciente</h3>
                {resolvedIncidents.map((incident) => (
                    <IncidentCard
                        key={incident.id}
                        incident={incident}
                        dashboard={dashboard}
                        onPublishNotice={(selected) => {
                            setNoticeIncident(selected);
                            setNoticeOpen(true);
                        }}
                    />
                ))}
            </section>

            <NoticeDialog
                dashboard={dashboard}
                incident={noticeIncident}
                open={noticeOpen}
                onOpenChange={setNoticeOpen}
            />
            <CloseNoticeDialog
                notice={closingNotice}
                open={closeNoticeOpen}
                onOpenChange={setCloseNoticeOpen}
            />
        </div>
    );
};

export default OperationsTab;
