import { useEffect, useMemo, useState } from "react";
import { Loader2, MessageSquareText, RefreshCw, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { buildWindowedListState, WINDOWED_TABLE_MAX_HEIGHT_PX } from "@/lib/windowedList";
import { TablePaginationControls } from "@/shared/ui/dashboard/TablePaginationControls";
import {
    EMPTY_LEAD_ATTEND_FILTERS,
    LEAD_ATTEND_REASON_LABEL,
    describeLeadToAttend,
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

const PRIORITY_CLASS: Record<LeadAttendPriorityLevel, string> = {
    Alta: "border-rose-300 bg-rose-50 text-rose-700",
    Media: "border-amber-300 bg-amber-50 text-amber-700",
    Baja: "border-[#DFDDED] bg-[#F5F5F8] text-[#5F6F8C]",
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
    onOpen: (lead: LeadToAttend) => void;
    onRefresh: () => void;
};

/**
 * Conversaciones → «Leads por atender» (2026-12-01): la bandeja de cada asesor, una fila por CONVERSACIÓN (no por
 * persona: «Ana Pérez» puede tener varias, por eso cada fila lleva su ID). Primero lo más urgente. Lo que dejó el
 * asistente cubre los últimos 30 días; lo que le mandaron a un asesor se queda hasta que lo gestiona.
 *
 * Estado: «Sin responder» hasta que una persona le responde desde la app, y entonces «Activo». Sale de aquí al
 * Historial de leads con una cita, una venta o «Enviar al historial» (los tres botones del diálogo).
 */
export const LeadsToAttendTable = ({ leads, advisorFilter, seesEverything, loading, resolveName, onOpen, onRefresh }: LeadsToAttendTableProps) => {
    const [filters, setFilters] = useState<LeadToAttendFilters>(EMPTY_LEAD_ATTEND_FILTERS);
    const [page, setPage] = useState(1);

    // Solo los motivos que de verdad hay en la lista: un desplegable con ocho opciones de las que siete no
    // existen en este negocio solo hace perder el tiempo.
    const reasonOptions = useMemo(() => {
        const present = new Set(leads.map((lead) => lead.reason));
        return (Object.keys(LEAD_ATTEND_REASON_LABEL) as LeadAttendReason[]).filter((reason) => present.has(reason));
    }, [leads]);

    const filtered = useMemo(
        () => filterLeadsToAttend(leads, { ...filters, advisor: advisorFilter }, resolveName),
        [leads, filters, advisorFilter, resolveName],
    );
    const windowed = buildWindowedListState(filtered, page);
    const filtersActive = hasLeadAttendFilters(filters);
    const columnCount = seesEverything ? 10 : 9;

    // Al cambiar un filtro o de asesor, la página 4 puede dejar de existir.
    useEffect(() => { setPage(1); }, [filters, advisorFilter]);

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
                {filtersActive && (
                    <Button type="button" variant="ghost" size="sm" className="h-9 gap-1 text-xs" onClick={() => setFilters(EMPTY_LEAD_ATTEND_FILTERS)}>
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
                    <table className="w-full min-w-[1400px] border-collapse text-left text-sm">
                        <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur supports-[backdrop-filter]:bg-muted/80">
                            <tr className="border-b text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                                <th className="px-6 py-4">Prioridad</th>
                                <th className="px-6 py-4">Nombre del lead</th>
                                <th className="px-6 py-4">Estado</th>
                                <th className="px-6 py-4">Motivo</th>
                                <th className="px-6 py-4">Qué hacer</th>
                                <th className="px-6 py-4">Espera</th>
                                {seesEverything && <th className="px-6 py-4">Asesor</th>}
                                <th className="px-6 py-4">Producto</th>
                                <th className="px-6 py-4">Contacto</th>
                                <th className="px-6 py-4">Historial de mensajes</th>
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
                                return (
                                    <tr key={lead.conversationId} className="transition-colors hover:bg-muted/20">
                                        <td className="px-6 py-4">
                                            <Badge variant="outline" className={`text-[10px] font-bold ${PRIORITY_CLASS[level]}`}>{level}</Badge>
                                        </td>
                                        <td className="px-6 py-4">
                                            <div className="font-semibold text-foreground">{resolveName(lead)}</div>
                                            {/* Mismo formato que el Listado: así se distinguen dos conversaciones de la misma persona. */}
                                            <div className="font-mono text-[10px] text-muted-foreground">ID {lead.conversationId}</div>
                                        </td>
                                        <td className="whitespace-nowrap px-6 py-4 text-xs">
                                            {status === "Activo" ? (
                                                <div>
                                                    <Badge variant="outline" className="border-emerald-300 bg-emerald-50 text-[10px] font-bold text-emerald-700">Activo</Badge>
                                                    {lead.lastHumanReplyAt && (
                                                        <div className="mt-1 text-[10px] text-muted-foreground">
                                                            Respondido {formatWaitingTime(lead.lastHumanReplyAt).toLowerCase()}
                                                        </div>
                                                    )}
                                                </div>
                                            ) : (
                                                <Badge variant="outline" className="border-rose-300 bg-rose-50 text-[10px] font-bold text-rose-700">Sin responder</Badge>
                                            )}
                                        </td>
                                        <td className="px-6 py-4">
                                            <Badge variant="outline" className={`whitespace-nowrap text-[10px] font-bold ${REASON_CLASS[lead.reason]}`}>
                                                {LEAD_ATTEND_REASON_LABEL[lead.reason]}
                                            </Badge>
                                        </td>
                                        <td className="max-w-[280px] px-6 py-4 text-xs text-foreground">{describeLeadToAttend(lead)}</td>
                                        <td className="whitespace-nowrap px-6 py-4 text-xs text-muted-foreground">{formatWaitingTime(lead.waitingSince)}</td>
                                        {seesEverything && (
                                            <td className="px-6 py-4 text-xs">
                                                {lead.assignedUserName || <span className="text-muted-foreground">Sin asignar</span>}
                                            </td>
                                        )}
                                        <td className="px-6 py-4 text-xs font-medium text-foreground">{lead.product || "-"}</td>
                                        <td className="break-words px-6 py-4 text-xs text-muted-foreground">{lead.contact || "-"}</td>
                                        <td className="px-6 py-4">
                                            <button
                                                type="button"
                                                onClick={() => onOpen(lead)}
                                                className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-1 text-xs font-semibold text-primary hover:bg-primary/15"
                                            >
                                                <MessageSquareText className="h-3.5 w-3.5" />
                                                Ver historial de conversación
                                            </button>
                                        </td>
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
