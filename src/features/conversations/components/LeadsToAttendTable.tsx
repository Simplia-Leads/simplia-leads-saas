import { useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCw, Search, X } from "lucide-react";
import { describeLeadChannel } from "@/domain/channels/leadChannel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { describeAttendWindow, sortLeadsToAttendByWindow, type AttendWindowTone } from "@/domain/lead/attendWindow";
import { buildWindowedListState, WINDOWED_TABLE_MAX_HEIGHT_PX } from "@/lib/windowedList";
import { TablePaginationControls } from "@/shared/ui/dashboard/TablePaginationControls";
import {
    LeadChannelCell,
    LeadHistoryCell,
    LeadNameCell,
    LeadUrlCell,
    type LeadRowDetails,
} from "@/shared/ui/lead-table/LeadTableCells";
import {
    EMPTY_LEAD_ATTEND_FILTERS,
    LEAD_ATTEND_REASON_LABEL,
    filterLeadsToAttend,
    formatWaitingTime,
    hasLeadAttendFilters,
    leadAttendPriorityLevel,
    leadAttendStatus,
    type LeadAttendPriorityLevel,
    type LeadAttendReason,
    type LeadToAttend,
    type LeadToAttendFilters,
} from "@/domain/lead/leadCard";

const REASON_CLASS: Record<LeadAttendReason, string> = {
    assistant_failed: "border-rose-300 text-rose-700",
    out_of_hours: "border-sky-300 text-sky-700",
    asked_for_person: "border-rose-300 text-rose-700",
    handed_off: "border-amber-300 text-amber-700",
    data_complete: "border-emerald-300 text-emerald-700",
    data_missing: "border-amber-300 text-amber-700",
    postponed: "border-sky-300 text-sky-700",
    booked: "border-violet-300 text-violet-700",
    assigned: "border-[#8F64F4] text-[#773AFB]",
};

/**
 * The priority is a colored stripe on the row's left edge instead of a column (2026-12-26): the table had grown to
 * twelve columns, and the stripe still says «this one first» at a glance.
 */
const PRIORITY_STRIPE_CLASS: Record<LeadAttendPriorityLevel, string> = {
    Alta: "border-l-rose-400",
    Media: "border-l-amber-400",
    Baja: "border-l-transparent",
};

/** La columna «Ventana»: verde con más de 6 h, ámbar con 6 h o menos, gris cerrada (decisión del dueño, 2026-12-26). */
const WINDOW_CLASS: Record<AttendWindowTone, string> = {
    open: "border-emerald-300 bg-emerald-50 text-emerald-700",
    closing: "border-amber-300 bg-amber-50 text-amber-800",
    closed: "border-[#DFDDED] bg-[#F5F5F8] text-[#5F6F8C]",
    none: "",
};

/** La hora con la que se mide la ventana; se mueve sola cada minuto. */
const useMinuteClock = () => {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 60_000);
        return () => window.clearInterval(timer);
    }, []);
    return now;
};

/** Antigüedad de la espera. No es un rango de calendario a propósito: esto es una cola de trabajo. */
const WAITING_OPTIONS: Array<{ value: string; label: string; hours: number | null }> = [
    { value: "all", label: "Cualquier espera", hours: null },
    { value: "1", label: "Esperan más de 1 h", hours: 1 },
    { value: "24", label: "Esperan más de 1 día", hours: 24 },
    { value: "72", label: "Esperan más de 3 días", hours: 72 },
    { value: "168", label: "Esperan más de 7 días", hours: 168 },
];

type LeadsToAttendTableProps = {
    leads: LeadToAttend[];
    /** La pastilla «Viendo los leads de…» (solo administradores). Un asesor ya recibe solo lo suyo del servidor. */
    advisorFilter: string;
    /** Administradores y Simplia: ven la columna de asesor y la bandeja de todos. */
    seesEverything: boolean;
    loading: boolean;
    /** El nombre que ya conoce el dashboard, por si el lead todavía no lo dio al asistente. */
    resolveName: (lead: LeadToAttend) => string;
    /** Canal, campaña, URL y fechas que ya conoce el dashboard (la función SQL no los trae). */
    describeRow: (conversationId: string) => LeadRowDetails | null;
    onOpen: (lead: LeadToAttend) => void;
    onRefresh: () => void;
    /**
     * Los filtros de la barra común (canal, campaña, producto, etiquetas), ya aplicados antes de llegar aquí. "" = ninguno.
     * Cambiarlos vuelve a la página 1; una recarga de la lista no.
     */
    externalFiltersKey?: string;
};

/**
 * Conversaciones → «Leads por atender» (2026-12-01): la bandeja de cada asesor, una fila por CONVERSACIÓN (no por
 * persona: «Ana Pérez» puede tener varias, por eso cada fila lleva su ID). Primero lo más urgente. Lo que dejó el
 * asistente cubre los últimos 30 días; lo que le mandaron a un asesor se queda hasta que lo gestiona.
 *
 * Estado: «Sin responder» hasta que una persona le responde desde la app, y entonces «Activo». Sale de aquí al
 * Historial de leads con una cita, una venta o «Enviar al historial» (los tres botones del diálogo).
 *
 * Ventana (2026-12-26): cuánto le queda para responderle sin plantilla; dentro de la misma prioridad, la que está por
 * cerrar va primero (`sortLeadsToAttendByWindow`). Punto verde: mensajes que esta persona no ha leído.
 */
export const LeadsToAttendTable = ({ leads, advisorFilter, seesEverything, loading, resolveName, describeRow, onOpen, onRefresh, externalFiltersKey = "" }: LeadsToAttendTableProps) => {
    const [filters, setFilters] = useState<LeadToAttendFilters>(EMPTY_LEAD_ATTEND_FILTERS);
    const [onlyClosingWindow, setOnlyClosingWindow] = useState(false);
    const [page, setPage] = useState(1);
    const now = useMinuteClock();

    // Solo los motivos que de verdad hay en la lista: un desplegable con ocho opciones de las que siete no
    // existen en este negocio solo hace perder el tiempo.
    const reasonOptions = useMemo(() => {
        const present = new Set(leads.map((lead) => lead.reason));
        return (Object.keys(LEAD_ATTEND_REASON_LABEL) as LeadAttendReason[]).filter((reason) => present.has(reason));
    }, [leads]);

    const filtered = useMemo(() => {
        const base = filterLeadsToAttend(leads, { ...filters, advisor: advisorFilter }, resolveName);
        const narrowed = onlyClosingWindow ? base.filter((lead) => describeAttendWindow(lead, now).tone === "closing") : base;
        return sortLeadsToAttendByWindow(narrowed, now);
    }, [leads, filters, advisorFilter, resolveName, onlyClosingWindow, now]);
    const windowed = buildWindowedListState(filtered, page);
    const filtersActive = hasLeadAttendFilters(filters) || onlyClosingWindow || externalFiltersKey !== "";
    const columnCount = seesEverything ? 12 : 11;

    // Al cambiar un filtro o de asesor, la página 4 puede dejar de existir.
    useEffect(() => { setPage(1); }, [filters, advisorFilter, onlyClosingWindow, externalFiltersKey]);

    return (
        <div className="space-y-4">
            {/* Lo que tiene que hacer el asesor, siempre a la vista: sin activar «Seguimiento manual», el
                asistente le sigue respondiendo al cliente por encima de la persona. */}
            <div className="rounded-xl border border-[#DFDDED] bg-[#F5F5F8] px-4 py-3 text-sm text-[#5F6F8C]">
                <p className="font-semibold text-[#071D4F]">Cómo atender un lead</p>
                <ol className="mt-1 grid gap-1 sm:grid-cols-2 xl:grid-cols-4">
                    <li><span className="font-semibold text-[#773AFB]">1.</span> Abre <span className="font-medium text-[#071D4F]">Ver historial de conversación</span> y revisa qué pidió y sus datos.</li>
                    <li><span className="font-semibold text-[#773AFB]">2.</span> Activa <span className="font-medium text-[#071D4F]">Seguimiento manual</span>: el asistente deja de responder.</li>
                    <li><span className="font-semibold text-[#773AFB]">3.</span> Respóndele y resuelve sus dudas: el lead pasa a <span className="font-medium text-[#071D4F]">Activo</span>.</li>
                    <li><span className="font-semibold text-[#773AFB]">4.</span> Al terminar: <span className="font-medium text-[#071D4F]">Cita agendada</span>, <span className="font-medium text-[#071D4F]">Venta exitosa</span> o <span className="font-medium text-[#071D4F]">Enviar al historial</span>.</li>
                </ol>
                <p className="mt-1 text-xs">Con cualquiera de esos tres sale de esta lista y pasa al Historial de leads. Lo que hagas queda registrado a tu nombre.</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[220px] flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={filters.search}
                        onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))}
                        placeholder="Buscar por nombre, contacto, producto o ID"
                        aria-label="Buscar en los leads por atender"
                        className="h-9 pl-9"
                    />
                </div>
                <Select
                    value={filters.reason}
                    onValueChange={(value) => setFilters((current) => ({ ...current, reason: value as LeadAttendReason | "all" }))}
                >
                    <SelectTrigger className="h-9 w-56" aria-label="Filtrar por motivo">
                        <SelectValue placeholder="Motivo" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">Todos los motivos</SelectItem>
                        {reasonOptions.map((reason) => (
                            <SelectItem key={reason} value={reason}>{LEAD_ATTEND_REASON_LABEL[reason]}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <Select
                    value={String(filters.waitingAtLeastHours ?? "all")}
                    onValueChange={(value) => setFilters((current) => ({
                        ...current,
                        waitingAtLeastHours: WAITING_OPTIONS.find((option) => option.value === value)?.hours ?? null,
                    }))}
                >
                    <SelectTrigger className="h-9 w-52" aria-label="Filtrar por tiempo de espera">
                        <SelectValue placeholder="Tiempo esperando" />
                    </SelectTrigger>
                    <SelectContent>
                        {WAITING_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <div className="flex h-9 items-center gap-2 rounded-md border px-3">
                    <Checkbox
                        id="leads-to-attend-unanswered"
                        checked={filters.onlyUnanswered === true}
                        onCheckedChange={(checked) => setFilters((current) => ({ ...current, onlyUnanswered: checked === true }))}
                    />
                    <Label htmlFor="leads-to-attend-unanswered" className="cursor-pointer text-sm font-normal">
                        Solo sin responder
                    </Label>
                </div>
                <div className="flex h-9 items-center gap-2 rounded-md border px-3">
                    <Checkbox
                        id="leads-to-attend-closing-window"
                        checked={onlyClosingWindow}
                        onCheckedChange={(checked) => setOnlyClosingWindow(checked === true)}
                    />
                    <Label
                        htmlFor="leads-to-attend-closing-window"
                        className="cursor-pointer text-sm font-normal"
                        title="Les quedan 6 horas o menos para responderles sin plantilla."
                    >
                        Ventana por cerrar
                    </Label>
                </div>
                {(hasLeadAttendFilters(filters) || onlyClosingWindow) && (
                    <Button type="button" variant="ghost" size="sm" className="h-9 gap-1 text-xs" onClick={() => { setFilters(EMPTY_LEAD_ATTEND_FILTERS); setOnlyClosingWindow(false); }}>
                        <X className="h-3.5 w-3.5" />
                        Limpiar filtros
                    </Button>
                )}
                <Button type="button" variant="outline" size="icon" className="h-9 w-9" aria-label="Actualizar la lista" onClick={onRefresh} disabled={loading}>
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                </Button>
            </div>

            <div className="overflow-hidden rounded-xl border border-border bg-background shadow-sm">
                <div
                    className={windowed.hasVerticalScroll ? "overflow-auto overscroll-contain" : "overflow-x-auto"}
                    style={windowed.hasVerticalScroll ? { maxHeight: `${WINDOWED_TABLE_MAX_HEIGHT_PX}px` } : undefined}
                >
                    <table className="w-full min-w-[1620px] border-collapse text-left text-sm">
                        <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur supports-[backdrop-filter]:bg-muted/80">
                            {/* Las mismas columnas que el Listado y Seguimiento (dueño, 2026-12-26), más lo propio de la
                                bandeja: estado con su motivo, espera y asesor. «Qué hacer» vive en la ficha del lead. */}
                            <tr className="border-b text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                                <th className="px-6 py-4">Nombre del lead</th>
                                <th className="px-6 py-4">Canal</th>
                                <th className="px-6 py-4">Campaña</th>
                                <th className="px-6 py-4">Producto</th>
                                <th className="px-6 py-4">Estado</th>
                                <th className="px-6 py-4" title="Cuánto queda para responderle sin plantilla (24 h desde su último mensaje en WhatsApp, Instagram y Facebook).">Ventana</th>
                                <th className="px-6 py-4">Espera</th>
                                {seesEverything && <th className="px-6 py-4">Asesor</th>}
                                <th className="px-6 py-4">Historial de mensajes</th>
                                <th className="px-6 py-4">URL</th>
                                <th className="px-6 py-4">Fecha de ingreso</th>
                                <th className="px-6 py-4">Última interacción</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            {windowed.visibleItems.length === 0 ? (
                                <tr>
                                    <td colSpan={columnCount} className="px-6 py-16 text-center text-sm text-muted-foreground">
                                        {loading
                                            ? "Cargando..."
                                            : filtersActive
                                                ? "Ningún lead coincide con estos filtros."
                                                : !seesEverything
                                                    ? "No tienes leads por atender."
                                                    : leads.length > 0
                                                        ? "Este asesor no tiene leads por atender. Cambia de asesor arriba para ver los de otro."
                                                        : "Ningún lead está esperando a una persona."}
                                    </td>
                                </tr>
                            ) : windowed.visibleItems.map((lead) => {
                                const level = leadAttendPriorityLevel(lead.priority);
                                const status = leadAttendStatus(lead);
                                const details = describeRow(lead.conversationId);
                                const replyWindow = describeAttendWindow(lead, now);
                                return (
                                    <tr key={lead.conversationId} className="transition-colors hover:bg-muted/20">
                                        <td
                                            className={`border-l-4 px-6 py-4 ${PRIORITY_STRIPE_CLASS[level]}`}
                                            title={`Prioridad ${level.toLowerCase()}`}
                                        >
                                            <LeadNameCell
                                                name={resolveName(lead)}
                                                conversationId={lead.conversationId}
                                                contact={lead.contact || details?.phone || null}
                                                unread={lead.unreadCount ?? 0}
                                            />
                                        </td>
                                        <td className="px-6 py-4">
                                            {details ? <LeadChannelCell channel={describeLeadChannel(details.channelName)} /> : <span className="text-xs text-muted-foreground">-</span>}
                                        </td>
                                        <td className="px-6 py-4 text-xs font-medium text-foreground">{details?.campaign ?? "-"}</td>
                                        <td className="px-6 py-4 text-xs font-medium text-foreground">{lead.product || "-"}</td>
                                        <td className="px-6 py-4 text-xs">
                                            <div className="flex flex-col items-start gap-1">
                                                {status === "Activo" ? (
                                                    <Badge variant="outline" className="border-emerald-300 bg-emerald-50 text-[10px] font-bold text-emerald-700">Activo</Badge>
                                                ) : (
                                                    <Badge variant="outline" className="border-rose-300 bg-rose-50 text-[10px] font-bold text-rose-700">Sin responder</Badge>
                                                )}
                                                <Badge variant="outline" className={`whitespace-nowrap text-[10px] font-bold ${REASON_CLASS[lead.reason]}`}>
                                                    {LEAD_ATTEND_REASON_LABEL[lead.reason]}
                                                </Badge>
                                                {status === "Activo" && lead.lastHumanReplyAt && (
                                                    <span className="text-[10px] text-muted-foreground">
                                                        Respondido {formatWaitingTime(lead.lastHumanReplyAt).toLowerCase()}
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="whitespace-nowrap px-6 py-4 text-xs" title={replyWindow.detail}>
                                            {replyWindow.tone === "none" ? (
                                                <span className="text-muted-foreground">—</span>
                                            ) : (
                                                <Badge variant="outline" className={`whitespace-nowrap text-[10px] font-bold ${WINDOW_CLASS[replyWindow.tone]}`}>
                                                    {replyWindow.label}
                                                </Badge>
                                            )}
                                        </td>
                                        <td className="whitespace-nowrap px-6 py-4 text-xs text-muted-foreground">{formatWaitingTime(lead.waitingSince)}</td>
                                        {seesEverything && (
                                            <td className="px-6 py-4 text-xs">
                                                {lead.assignedUserName || <span className="text-muted-foreground">Sin asignar</span>}
                                            </td>
                                        )}
                                        <td className="px-6 py-4">
                                            <LeadHistoryCell onOpen={() => onOpen(lead)} />
                                        </td>
                                        <td className="px-6 py-4">
                                            <LeadUrlCell url={details?.externalUrl} />
                                        </td>
                                        <td className="whitespace-nowrap px-6 py-4 text-xs text-muted-foreground">{details?.createdAt ?? "-"}</td>
                                        <td className="whitespace-nowrap px-6 py-4 text-xs text-muted-foreground">{details?.lastInteractionAt ?? "-"}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                <TablePaginationControls pageState={windowed} onPageChange={setPage} />
            </div>
        </div>
    );
};
