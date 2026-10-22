import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DateRange } from "react-day-picker";
import {
    AlertCircle,
    BellRing,
    CheckCircle2,
    ChevronDown,
    CircleHelp,
    Clock3,
    ExternalLink,
    Loader2,
    MailCheck,
    Plus,
    RefreshCw,
    Send,
    X,
} from "lucide-react";
import { toast } from "sonner";
import { N8nAlertRecipientsCard } from "./N8nAlertRecipientsCard";
import { ContactPurgePanel } from "./ContactPurgePanel";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/useAuth";
import { hasInternalCapability } from "@/domain/auth/internalPermissions";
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
import { AdminDateRangeFilter } from "../shared/AdminDateRangeFilter";

export const PROVIDER_STATUS_QUERY_KEY = ["admin", "provider-status"] as const;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const DELIVERY_EVENT_LABELS: Record<string, string> = {
    bootstrap_active: "Resumen inicial del incidente activo",
    incident_new: "Incidente nuevo",
    incident_update: "Nueva actualización del proveedor",
    incident_resolved: "Incidente resuelto",
    monitor_failure: "Monitor sin respuesta durante 15 minutos",
    monitor_recovered: "Monitor recuperado",
    test: "Correo de prueba solicitado manualmente",
};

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

const ExpandableHelp = ({
    label,
    children,
    contentClassName = "",
}: {
    label: string;
    children: ReactNode;
    contentClassName?: string;
}) => {
    const [open, setOpen] = useState(false);

    return (
        <Collapsible open={open} onOpenChange={setOpen}>
            <CollapsibleTrigger asChild>
                <Button type="button" variant="ghost" size="sm" className="h-8 gap-2 px-2 text-muted-foreground">
                    <CircleHelp className="h-4 w-4" />
                    {label}
                    <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
                </Button>
            </CollapsibleTrigger>
            <CollapsibleContent>
                <div className={`mt-2 rounded-lg border bg-muted/20 p-4 text-sm ${contentClassName}`}>
                    {children}
                </div>
            </CollapsibleContent>
        </Collapsible>
    );
};

const MonitorExplainerCard = () => (
    <Card className="border-blue-200">
        <CardContent className="space-y-3 p-4">
            <div className="flex items-start gap-3">
                <span className="rounded-full bg-blue-100 p-2 text-blue-700">
                    <RefreshCw className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold">Monitoreo automático de Chatwoot</p>
                        <Badge variant="secondary">Cada 5 minutos</Badge>
                    </div>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">
                        Simplia consulta la página oficial de Chatwoot cada 5 minutos. Si detecta un incidente o una actualización,
                        envía un correo a los destinatarios activos de “Monitor y correos técnicos”.
                    </p>
                </div>
            </div>
            <ExpandableHelp label="Ver proceso y tipos de correo">
                <div className="grid gap-4 md:grid-cols-2">
                    <div>
                        <p className="font-medium">Proceso automático</p>
                        <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground">
                            <li>Consulta el estado oficial.</li>
                            <li>Compara el resultado con la consulta anterior.</li>
                            <li>Registra los cambios sin duplicarlos.</li>
                            <li>Notifica al equipo técnico cuando existe una novedad.</li>
                        </ol>
                    </div>
                    <div>
                        <p className="font-medium">Eventos que generan correo</p>
                        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
                            <li>Incidente nuevo o nueva actualización.</li>
                            <li>Resolución publicada por Chatwoot.</li>
                            <li>Tres fallos consecutivos del monitor.</li>
                            <li>Recuperación del monitor o prueba manual.</li>
                        </ul>
                    </div>
                </div>
                <p className="mt-3 border-t pt-3 text-muted-foreground">
                    Los avisos a clientes son independientes: un administrador decide si crea una franja informativa dentro del portal SimpliaLeads.
                </p>
            </ExpandableHelp>
        </CardContent>
    </Card>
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
    const updatesNewestFirst = [...incident.updates].reverse();
    const latestUpdate = updatesNewestFirst[0] ?? null;
    const reviewer = dashboard.admins.find((admin) => admin.id === incident.acknowledgedBy);
    const assignee = dashboard.admins.find((admin) => admin.id === incident.assignedTo);
    const reviewerName = reviewer?.displayName || reviewer?.email || "Administrador de Simplia";
    const assigneeName = assignee?.displayName || assignee?.email || (incident.assignedTo ? "Administrador de Simplia" : "Sin asignar");
    const invalidate = () => queryClient.invalidateQueries({ queryKey: PROVIDER_STATUS_QUERY_KEY });
    const acknowledge = useMutation({
        mutationFn: () => acknowledgeProviderIncident(incident.id, note),
        onSuccess: () => {
            toast.success("Incidente marcado como revisado y nota interna guardada.");
            void invalidate();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo marcar el incidente como revisado."),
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
                                    <CheckCircle2 className="h-3 w-3" /> Revisado internamente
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
                {latestUpdate ? (
                    <div className="rounded-lg border bg-muted/20 p-4">
                        <p className="text-xs font-medium text-muted-foreground">
                            Última actualización · {formatEcuador(latestUpdate.publishedAt)}
                        </p>
                        <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm leading-6">{latestUpdate.message}</p>
                    </div>
                ) : (
                    <p className="text-sm text-muted-foreground">El proveedor no publicó actualizaciones detalladas.</p>
                )}

                <div className="grid gap-3 rounded-xl border border-border bg-muted/35 p-4 sm:grid-cols-3">
                    <div>
                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Revisión interna</p>
                        <p className="mt-1 text-sm font-medium">
                            {incident.acknowledgedAt ? `Revisado por ${reviewerName}` : "Pendiente de revisión"}
                        </p>
                        {incident.acknowledgedAt && (
                            <p className="text-xs text-muted-foreground">{formatEcuador(incident.acknowledgedAt)}</p>
                        )}
                    </div>
                    <div>
                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Responsable</p>
                        <p className="mt-1 text-sm font-medium">{assigneeName}</p>
                    </div>
                    <div>
                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Nota interna guardada</p>
                        <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-sm">
                            {incident.internalNote?.trim() || "Sin nota interna"}
                        </p>
                    </div>
                </div>

                {updatesNewestFirst.length > 0 && (
                    <ExpandableHelp label={`Ver historial del proveedor (${updatesNewestFirst.length})`}>
                        <div className="space-y-4 border-l-2 pl-4">
                            {updatesNewestFirst.map((update) => (
                                <div key={update.id} className="space-y-1">
                                    <p className="text-xs font-medium text-muted-foreground">
                                        {formatUtc(update.publishedAt)} · Ecuador: {formatEcuador(update.publishedAt)}
                                    </p>
                                    <p className="whitespace-pre-wrap text-sm leading-6">{update.message}</p>
                                </div>
                            ))}
                        </div>
                    </ExpandableHelp>
                )}

                <div className="flex flex-wrap items-center gap-2 border-t pt-4">
                    <ExpandableHelp label="Gestionar internamente" contentClassName="max-w-4xl">
                        <div className="space-y-4">
                            <p className="text-muted-foreground">
                                Estas acciones solo organizan el trabajo de Simplia. No modifican Chatwoot, no cierran el incidente y no notifican al cliente.
                            </p>
                            <div className="grid gap-4 md:grid-cols-2">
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
                                    <p className="text-xs text-muted-foreground">Define quién dará seguimiento dentro de Simplia.</p>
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
                                    <p className="text-xs text-muted-foreground">Solo la ven administradores de Simplia.</p>
                                </div>
                            </div>
                            <Button
                                size="sm"
                                onClick={() => acknowledge.mutate()}
                                disabled={acknowledge.isPending}
                            >
                                {acknowledge.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                {incident.acknowledgedAt ? "Guardar nota interna" : "Marcar como revisado"}
                            </Button>
                        </div>
                    </ExpandableHelp>
                    <Button size="sm" variant="outline" onClick={() => onPublishNotice(incident)}>
                        <BellRing className="mr-2 h-4 w-4" /> Crear aviso en el portal
                    </Button>
                    <span className="text-xs text-muted-foreground">Visible dentro de SimpliaLeads; no envía correo.</span>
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
            toast.success("Aviso publicado dentro del portal de clientes.");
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
                    <DialogTitle>Crear aviso dentro del portal del cliente</DialogTitle>
                    <DialogDescription>
                        Redacta el mensaje, selecciona quién debe verlo y confirma la vista previa.
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                    <div className="rounded-lg border border-blue-200 bg-blue-50 p-4">
                        <div className="flex items-start gap-3">
                            <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
                            <div>
                                <p className="font-semibold">Destino: franja superior de SimpliaLeads</p>
                                <p className="mt-1 text-sm text-muted-foreground">
                                    El cliente la verá al iniciar sesión en su portal.
                                </p>
                                <div className="mt-2 flex flex-wrap gap-2">
                                    <Badge>Portal SimpliaLeads</Badge>
                                    <Badge variant="outline">Sin correo</Badge>
                                    <Badge variant="outline">Sin WhatsApp</Badge>
                                </div>
                            </div>
                        </div>
                        <ExpandableHelp label="Ver qué información se publica">
                            <p className="text-muted-foreground">
                                Solo se publica el título y el mensaje redactados en este formulario. El nombre Chatwoot,
                                el comunicado técnico original, el responsable y la nota interna no se muestran al cliente.
                            </p>
                            {incident && (
                                <p className="mt-3 border-t pt-3 text-muted-foreground">
                                    Referencia interna vinculada: <span className="font-medium text-foreground">{incident.title}</span>
                                </p>
                            )}
                        </ExpandableHelp>
                    </div>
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
                        <p className="text-xs text-muted-foreground">
                            “Todas” muestra el aviso a cada organización. “Seleccionadas” limita exactamente qué negocios podrán verlo.
                        </p>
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
                    <Card className="bg-muted/35">
                        <CardHeader className="pb-2">
                            <CardDescription>Vista previa de la franja que verá el cliente</CardDescription>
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
                        Publicar aviso en el portal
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
    const activeRecipientCount = recipients.filter((recipient) => recipient.isActive).length;

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-lg">Monitor y correos técnicos</CardTitle>
                <CardDescription>
                    Aquí se define la consulta automática y quién recibe las alertas internas.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-2">
                    <Badge variant={isEnabled ? "secondary" : "outline"}>
                        Consulta {isEnabled ? "activa" : "desactivada"}
                    </Badge>
                    <Badge variant={emailEnabled ? "secondary" : "outline"}>
                        Correos {emailEnabled ? "activos" : "desactivados"}
                    </Badge>
                    <Badge variant="outline">{activeRecipientCount} destinatario{activeRecipientCount === 1 ? "" : "s"} activo{activeRecipientCount === 1 ? "" : "s"}</Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                    Las novedades detectadas se envían únicamente a los correos activos de esta sección.
                </p>
                <ExpandableHelp label="Configurar monitor y destinatarios" contentClassName="space-y-5">
                    <div className="flex items-center justify-between gap-4">
                        <div>
                            <p className="text-sm font-medium">Consultar la página oficial cada 5 minutos</p>
                            <p className="text-xs text-muted-foreground">Mantiene actualizado el estado mostrado en Operación.</p>
                        </div>
                        <Switch checked={isEnabled} onCheckedChange={setIsEnabled} />
                    </div>
                    <div className="flex items-center justify-between gap-4">
                        <div>
                            <p className="text-sm font-medium">Enviar correos cuando se detecten novedades</p>
                            <p className="text-xs text-muted-foreground">Incluye incidente, actualización, resolución, fallo prolongado y recuperación.</p>
                        </div>
                        <Switch checked={emailEnabled} onCheckedChange={setEmailEnabled} />
                    </div>
                    <div className="space-y-2">
                        <div>
                            <p className="text-sm font-medium">Destinatarios de las alertas</p>
                            <p className="text-xs text-muted-foreground">
                                El interruptor de cada correo permite pausarlo sin eliminarlo.
                            </p>
                        </div>
                        {recipients.map((recipient) => (
                            <div key={recipient.email} className="flex items-center gap-2 rounded-md border bg-background p-2">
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
                    <div className="flex flex-wrap items-center gap-2">
                        <Button onClick={() => save.mutate()} disabled={save.isPending || recipients.length === 0}>
                            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Guardar configuración
                        </Button>
                        <Button variant="outline" onClick={() => test.mutate()} disabled={test.isPending || recipients.every((item) => !item.isActive)}>
                            {test.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <MailCheck className="mr-2 h-4 w-4" />}
                            Enviar correo de prueba
                        </Button>
                        <span className="text-xs text-muted-foreground">La prueba envía un único correo inmediato.</span>
                    </div>
                </ExpandableHelp>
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
            toast.success(publishResolution ? "Aviso cerrado y mensaje final publicado en el portal." : "Aviso cerrado.");
            onOpenChange(false);
            void queryClient.invalidateQueries({ queryKey: PROVIDER_STATUS_QUERY_KEY });
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo cerrar el aviso."),
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-xl">
                <DialogHeader>
                    <DialogTitle>Cerrar aviso del portal</DialogTitle>
                    <DialogDescription>
                        El incidente del proveedor y este aviso tienen ciclos independientes. Confirma qué verán los clientes al cerrar.
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                    <div className="flex items-center justify-between gap-4 rounded-md border p-3">
                        <div>
                            <p className="text-sm font-medium">Publicar mensaje final de resolución</p>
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

const ProviderOperationsPanel = () => {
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
    const [dateRange, setDateRange] = useState<DateRange | undefined>();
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

    // Los destinatarios de los avisos de n8n se renderizan SIEMPRE, tambien
    // cuando el monitor de proveedores esta cargando o ha fallado. Son cosas
    // independientes, y hacer que configurar "a quien avisamos cuando algo se
    // rompe" dependiera de que otro servicio de monitoreo este en pie es
    // exactamente la dependencia equivocada: se caeria justo cuando hace falta.
    if (query.isLoading) {
        return (
            <div className="space-y-6">
                <N8nAlertRecipientsCard />
                <div className="flex justify-center gap-2 py-20 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /> Cargando monitoreo de proveedores...</div>
            </div>
        );
    }
    if (query.error || !dashboard) {
        return (
            <div className="space-y-6">
                <N8nAlertRecipientsCard />
                <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>No se pudo cargar el monitoreo de proveedores</AlertTitle>
                    <AlertDescription>{query.error instanceof Error ? query.error.message : "Sin datos."}</AlertDescription>
                </Alert>
            </div>
        );
    }

    const status = effectiveProviderStatus(dashboard.source);
    const stale = isProviderStatusStale(dashboard.source.lastSuccessAt);
    const fromTime = dateRange?.from ? dateRange.from.getTime() : null;
    const toTime = dateRange?.to ? new Date(new Date(dateRange.to).setHours(23, 59, 59, 999)).getTime() : null;
    const inRange = (value: string | null) => {
        if (fromTime === null && toTime === null) return true;
        if (!value) return false;
        const time = new Date(value).getTime();
        if (fromTime !== null && time < fromTime) return false;
        if (toTime !== null && time > toTime) return false;
        return true;
    };
    const incidents = sortProviderIncidents(dashboard.incidents).filter((incident) => inRange(incident.startsAt));
    const activeIncidents = incidents.filter((incident) => incident.status !== "resolved");
    const resolvedIncidents = incidents.filter((incident) => incident.status === "resolved").slice(0, 10);
    const activeNotices = dashboard.notices.filter((notice) => notice.status === "active");
    const syncRuns = dashboard.syncRuns.filter((run) => inRange(run.startedAt));
    const deliveries = dashboard.deliveries.filter((delivery) => inRange(delivery.createdAt));
    const latestSyncRun = syncRuns[0] ?? null;
    const latestDelivery = deliveries[0] ?? null;

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h2 className="text-2xl font-bold">Operación · Estado de servicios</h2>
                    <p className="text-muted-foreground">Estado oficial de Chatwoot, avisos de errores de n8n y comunicación operativa.</p>
                </div>
                <Button onClick={() => manualSync.mutate()} disabled={manualSync.isPending}>
                    <RefreshCw className={`mr-2 h-4 w-4 ${manualSync.isPending ? "animate-spin" : ""}`} />
                    Actualizar ahora
                </Button>
            </div>

            <N8nAlertRecipientsCard />
            <AdminDateRangeFilter value={dateRange} onChange={setDateRange} />

            <MonitorExplainerCard />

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

            <section className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                        <h3 className="text-xl font-semibold">Servicios supervisados</h3>
                        <p className="text-sm text-muted-foreground">El estado actual de la plataforma y sus canales.</p>
                    </div>
                    <ExpandableHelp label="Cómo leer estos estados">
                        <p className="text-muted-foreground">
                            “Operativo” indica funcionamiento normal; “Degradación parcial” indica que algunas funciones pueden fallar;
                            “Caído” representa indisponibilidad; “Mantenimiento” es una intervención planificada y “Sin verificar”
                            aparece cuando Simplia no obtiene una lectura reciente.
                        </p>
                        <p className="mt-2 text-muted-foreground">
                            La disponibilidad histórica es una referencia acumulada. Para decisiones inmediatas se utiliza siempre el estado actual.
                        </p>
                    </ExpandableHelp>
                </div>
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
            </section>

            <section className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                        <h3 className="text-xl font-semibold">Incidentes activos</h3>
                        <p className="text-sm text-muted-foreground">La novedad más reciente se muestra primero.</p>
                    </div>
                    <ExpandableHelp label="Qué puede hacer un administrador">
                        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                            <li>Consultar el historial original publicado por Chatwoot.</li>
                            <li>Asignar un responsable y guardar una nota solo para Simplia.</li>
                            <li>Marcar el incidente como revisado internamente.</li>
                            <li>Crear opcionalmente un aviso visible dentro del portal del cliente.</li>
                        </ul>
                    </ExpandableHelp>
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
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                        <h3 className="text-xl font-semibold">Avisos dentro del portal de clientes</h3>
                        <p className="text-sm text-muted-foreground">
                            Aparecen como una franja superior cuando el cliente inicia sesión en SimpliaLeads.
                        </p>
                    </div>
                    <ExpandableHelp label="Dónde aparece y cómo se cierra">
                        <p className="text-muted-foreground">
                            El aviso se muestra dentro de la aplicación a todas las organizaciones o únicamente a las seleccionadas.
                            Este canal no envía correo ni WhatsApp.
                        </p>
                        <p className="mt-2 text-muted-foreground">
                            Cuando la situación termina, un administrador cierra el aviso y decide si muestra primero un mensaje final de servicio restablecido.
                        </p>
                    </ExpandableHelp>
                </div>
                {activeNotices.length === 0 && (
                    <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                        No hay avisos activos. Los clientes no ven ninguna franja operativa en su portal.
                    </div>
                )}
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
                        <CardDescription>Historial de consultas realizadas a la página oficial.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        {latestSyncRun ? (
                            <div className="flex items-start justify-between gap-3 rounded-lg border bg-muted/20 p-3">
                                <div>
                                    <p className="flex items-center gap-2 text-sm font-medium">
                                        <Clock3 className="h-4 w-4" /> Última consulta: {formatEcuador(latestSyncRun.startedAt)}
                                    </p>
                                    {latestSyncRun.errorMessage && <p className="mt-1 text-xs text-destructive">{latestSyncRun.errorMessage}</p>}
                                </div>
                                <Badge variant={latestSyncRun.status === "error" ? "destructive" : "secondary"}>
                                    {latestSyncRun.status === "success" ? "Exitosa" : latestSyncRun.status === "running" ? "En curso" : "Error"}
                                </Badge>
                            </div>
                        ) : (
                            <p className="text-sm text-muted-foreground">Todavía no hay ejecuciones registradas.</p>
                        )}
                        <ExpandableHelp label={`Ver últimas ejecuciones (${Math.min(syncRuns.length, 10)})`}>
                            <p className="mb-3 text-muted-foreground">
                                Cada fila confirma una consulta técnica. Los correos generados se registran en la sección “Correos técnicos”.
                            </p>
                            <div className="space-y-3">
                                {syncRuns.slice(0, 10).map((run) => (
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
                            </div>
                        </ExpandableHelp>
                    </CardContent>
                </Card>
            </div>

            <Card>
                <CardHeader>
                    <CardTitle className="text-lg">Correos técnicos</CardTitle>
                    <CardDescription>Alertas enviadas a los destinatarios configurados por Simplia.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                    {!latestDelivery && (
                        <p className="text-sm text-muted-foreground">Todavía no hay entregas registradas.</p>
                    )}
                    {latestDelivery && (
                        <div className="flex flex-col gap-2 rounded-lg border bg-muted/20 p-3 sm:flex-row sm:items-start sm:justify-between">
                            <div>
                                <p className="text-sm font-medium">
                                    Último: {DELIVERY_EVENT_LABELS[latestDelivery.eventType] ?? latestDelivery.eventType.replace(/_/g, " ")}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                    {formatEcuador(latestDelivery.createdAt)} · {latestDelivery.recipients.join(", ") || "Sin destinatarios"}
                                </p>
                                {latestDelivery.lastError && <p className="mt-1 text-xs text-destructive">{latestDelivery.lastError}</p>}
                            </div>
                            <Badge variant={latestDelivery.status === "failed" ? "destructive" : "secondary"}>
                                {latestDelivery.status === "sent" ? "Enviado" : latestDelivery.status === "suppressed" ? "Suprimido" : latestDelivery.status}
                            </Badge>
                        </div>
                    )}
                    <ExpandableHelp label={`Ver historial de correos (${Math.min(deliveries.length, 10)})`}>
                        <div className="space-y-3">
                            {deliveries.slice(0, 10).map((delivery) => (
                                <div key={delivery.id} className="flex flex-col gap-2 border-b pb-3 last:border-0 sm:flex-row sm:items-start sm:justify-between">
                                    <div>
                                        <p className="text-sm font-medium">
                                            {DELIVERY_EVENT_LABELS[delivery.eventType] ?? delivery.eventType.replace(/_/g, " ")}
                                        </p>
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
                        </div>
                    </ExpandableHelp>
                </CardContent>
            </Card>

            <section className="space-y-4">
                <div>
                    <h3 className="text-xl font-semibold">Incidentes resueltos</h3>
                    <p className="text-sm text-muted-foreground">Consulta el historial solo cuando necesites una referencia anterior.</p>
                </div>
                {resolvedIncidents.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Todavía no hay incidentes resueltos registrados.</p>
                ) : (
                    <ExpandableHelp label={`Ver incidentes resueltos (${resolvedIncidents.length})`} contentClassName="space-y-4">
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
                    </ExpandableHelp>
                )}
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

export const OperationsTab = () => {
    const { internalRoles } = useAuth();
    const canSeeServices = hasInternalCapability(internalRoles, "manage_operations")
        || hasInternalCapability(internalRoles, "view_analytics");
    const canManageContacts = hasInternalCapability(internalRoles, "manage_operations")
        || hasInternalCapability(internalRoles, "manage_clients");

    return (
        <Tabs defaultValue={canSeeServices ? "services" : "contact-purge"}>
            <div className="-mx-1 overflow-x-auto px-1 pb-2">
                <TabsList className="h-auto min-w-max justify-start">
                    {canSeeServices && <TabsTrigger value="services">Estado de servicios</TabsTrigger>}
                    {canManageContacts && <TabsTrigger value="contact-purge">Borrado de contactos</TabsTrigger>}
                </TabsList>
            </div>
            {canSeeServices && <TabsContent value="services"><ProviderOperationsPanel /></TabsContent>}
            {canManageContacts && (
                <TabsContent value="contact-purge"><ContactPurgePanel /></TabsContent>
            )}
        </Tabs>
    );
};

export default OperationsTab;
