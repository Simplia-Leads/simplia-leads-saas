import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    AlertCircle,
    BellRing,
    CheckCircle2,
    Clock3,
    ExternalLink,
    Info,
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

const MonitorExplainerCard = () => (
    <Card className="border-blue-200 bg-blue-50/40">
        <CardHeader className="pb-4">
            <div className="flex items-start gap-3">
                <span className="rounded-full bg-blue-100 p-2 text-blue-700">
                    <Info className="h-5 w-5" />
                </span>
                <div className="space-y-1">
                    <CardTitle className="text-lg">Cómo funciona este módulo</CardTitle>
                    <CardDescription>
                        El monitoreo automático, los correos internos y los avisos para clientes son acciones diferentes.
                    </CardDescription>
                </div>
            </div>
        </CardHeader>
        <CardContent className="space-y-4">
            <Alert className="border-blue-200 bg-white/80">
                <Info className="h-4 w-4 text-blue-700" />
                <AlertTitle>Consultar cada 5 minutos no significa enviar un correo cada 5 minutos</AlertTitle>
                <AlertDescription>
                    La consulta es silenciosa. Solo se envía correo cuando aparece una novedad real o cuando el propio monitor acumula tres fallos consecutivos.
                </AlertDescription>
            </Alert>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {[
                    {
                        step: "1",
                        title: "Consulta automática",
                        description: "Cada 5 minutos lee el estado oficial de Chatwoot y registra la ejecución.",
                    },
                    {
                        step: "2",
                        title: "Detecta cambios",
                        description: "Compara con el dato anterior y evita duplicar incidentes, actualizaciones o correos.",
                    },
                    {
                        step: "3",
                        title: "Alerta al equipo",
                        description: "Envía correo solo por incidente, actualización, resolución, fallo prolongado o recuperación.",
                    },
                    {
                        step: "4",
                        title: "Simplia decide",
                        description: "Un administrador revisa el impacto y, solo si hace falta, crea un banner para clientes.",
                    },
                ].map((item) => (
                    <div key={item.step} className="rounded-lg border bg-white p-4">
                        <div className="mb-2 flex items-center gap-2">
                            <Badge className="h-6 w-6 justify-center rounded-full p-0">{item.step}</Badge>
                            <p className="text-sm font-semibold">{item.title}</p>
                        </div>
                        <p className="text-xs leading-5 text-muted-foreground">{item.description}</p>
                    </div>
                ))}
            </div>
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
                    <div className="flex gap-3 rounded-md border border-blue-200 bg-blue-50 p-3 md:col-span-2">
                        <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
                        <div className="space-y-1">
                            <p className="text-sm font-semibold">Gestión interna de Simplia</p>
                            <p className="text-xs leading-5 text-muted-foreground">
                                Asigna quién dará seguimiento, registra el posible impacto y marca el incidente como revisado.
                                Esto no modifica el estado oficial, no cierra el incidente y no avisa a ningún cliente.
                            </p>
                        </div>
                    </div>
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
                        <p className="text-xs text-muted-foreground">
                            Persona del equipo que coordinará el seguimiento. El cambio se guarda al seleccionarla.
                        </p>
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
                        <p className="text-xs text-muted-foreground">
                            Solo la ven los administradores de Simplia; nunca se muestra al cliente.
                        </p>
                    </div>
                    <div className="space-y-2 md:col-span-2">
                        <div className="flex flex-wrap gap-2">
                            <Button
                                size="sm"
                                onClick={() => acknowledge.mutate()}
                                disabled={acknowledge.isPending}
                            >
                                {acknowledge.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                {incident.acknowledgedAt ? "Guardar nota interna" : "Marcar como revisado"}
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => onPublishNotice(incident)}>
                                <BellRing className="mr-2 h-4 w-4" /> Crear banner para clientes
                            </Button>
                        </div>
                        <p className="text-xs text-muted-foreground">
                            “Marcar como revisado” deja constancia interna. “Crear banner” abre un formulario y no publica nada hasta la confirmación final.
                        </p>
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
                    <DialogTitle>Crear banner informativo para clientes</DialogTitle>
                    <DialogDescription>
                        Redacta un mensaje propio de Simplia, selecciona quién debe verlo y revisa la vista previa antes de publicarlo.
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                    <Alert className="border-blue-200 bg-blue-50">
                        <Info className="h-4 w-4 text-blue-700" />
                        <AlertTitle>Este aviso aparece dentro del portal del cliente</AlertTitle>
                        <AlertDescription>
                            No envía correo ni WhatsApp. Tampoco copia automáticamente el nombre Chatwoot, el texto técnico del proveedor ni las notas internas.
                        </AlertDescription>
                    </Alert>
                    {incident && (
                        <Alert>
                            <Siren className="h-4 w-4" />
                            <AlertTitle>Incidente de referencia — solo para el administrador</AlertTitle>
                            <AlertDescription>
                                {incident.title}. Esta referencia no será visible en el banner del cliente.
                            </AlertDescription>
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
                        <p className="text-xs text-muted-foreground">
                            “Todas” muestra el banner a cada organización. “Seleccionadas” limita exactamente qué negocios podrán verlo.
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
                    <Card className="bg-slate-50">
                        <CardHeader className="pb-2">
                            <CardDescription>Vista previa · así aparecerá dentro del portal del cliente</CardDescription>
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
                        Publicar banner en el portal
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
                    Configuración interna e independiente de pagos, activaciones y soporte.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
                <Alert className="border-amber-200 bg-amber-50">
                    <Info className="h-4 w-4 text-amber-700" />
                    <AlertTitle>El sondeo y el correo son controles separados</AlertTitle>
                    <AlertDescription>
                        El sondeo consulta 12 veces por hora. Una ejecución normal no genera correo; las alertas se disparan únicamente cuando cambia algo importante.
                    </AlertDescription>
                </Alert>
                <div className="flex items-center justify-between gap-4">
                    <div>
                        <p className="text-sm font-medium">Consulta automática cada 5 minutos</p>
                        <p className="text-xs text-muted-foreground">
                            Lee y registra el estado. Si se desactiva, el cron no sincroniza.
                        </p>
                    </div>
                    <Switch checked={isEnabled} onCheckedChange={setIsEnabled} />
                </div>
                <div className="flex items-center justify-between gap-4">
                    <div>
                        <p className="text-sm font-medium">Correos por novedades importantes</p>
                        <p className="text-xs text-muted-foreground">
                            Incidente nuevo, actualización, resolución, 3 fallos seguidos y recuperación.
                        </p>
                    </div>
                    <Switch checked={emailEnabled} onCheckedChange={setEmailEnabled} />
                </div>
                <div className="space-y-2">
                    <div>
                        <p className="text-sm font-medium">Quién recibe los correos técnicos</p>
                        <p className="text-xs text-muted-foreground">
                            Desactivar un destinatario lo conserva en la lista sin enviarle nuevas alertas.
                        </p>
                    </div>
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
                        {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Guardar configuración
                    </Button>
                    <Button variant="outline" onClick={() => test.mutate()} disabled={test.isPending || recipients.every((item) => !item.isActive)}>
                        {test.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <MailCheck className="mr-2 h-4 w-4" />}
                        Enviar prueba
                    </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                    “Enviar prueba” sí genera un único correo inmediato para comprobar la configuración.
                </p>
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
                <div>
                    <h3 className="text-xl font-semibold">Banners vigentes para clientes</h3>
                    <p className="text-sm text-muted-foreground">
                        Aquí solo aparecen avisos creados manualmente por Simplia. Si no hay banners activos, el cliente no ve ningún mensaje.
                    </p>
                </div>
                {activeNotices.length === 0 && <p className="text-sm text-muted-foreground">No hay banners activos; los portales de clientes no muestran avisos operativos.</p>}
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
                        <CardDescription>
                            Una fila “Exitosa” cada 5 minutos es normal: confirma la consulta técnica y no representa un correo enviado.
                        </CardDescription>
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
                    <CardTitle className="text-lg">Correos técnicos procesados</CardTitle>
                    <CardDescription>
                        A diferencia de las ejecuciones del monitor, cada fila de esta sección sí representa una alerta o prueba procesada por Resend.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                    {dashboard.deliveries.length === 0 && (
                        <p className="text-sm text-muted-foreground">Todavía no hay entregas registradas.</p>
                    )}
                    {dashboard.deliveries.slice(0, 10).map((delivery) => (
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
