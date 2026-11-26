import { useEffect, useMemo, useState } from "react";
import { Eye, Filter, Loader2, RefreshCw, Search, UserCheck, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { buildWindowedListState } from "@/lib/windowedList";
import { TablePaginationControls } from "@/shared/ui/dashboard/TablePaginationControls";
import { useQuestionDropoffLeads } from "@/features/followup/hooks/useQuestionDropoffLeads";
import {
    EMPTY_LEAD_ATTEND_FILTERS,
    LEAD_ATTEND_REASON_LABEL,
    QUESTION_DROPOFF_BUCKET_HINT,
    QUESTION_DROPOFF_BUCKET_LABEL,
    describeLeadToAttend,
    dropoffShare,
    filterLeadsToAttend,
    formatWaitingTime,
    hasLeadAttendFilters,
    isSignificantDropoff,
    qualificationStatusLabel,
    questionDropoffCount,
    type LeadAttendReason,
    type LeadToAttend,
    type LeadToAttendFilters,
    type QuestionDropoff,
    type QuestionDropoffBucket,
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
};

/** Antigüedad de la espera. No es un rango de calendario a propósito: esto es una cola de trabajo. */
const WAITING_OPTIONS: Array<{ value: string; label: string; hours: number | null }> = [
    { value: "all", label: "Cualquier espera", hours: null },
    { value: "1", label: "Esperan más de 1 h", hours: 1 },
    { value: "24", label: "Esperan más de 1 día", hours: 24 },
    { value: "72", label: "Esperan más de 3 días", hours: 72 },
    { value: "168", label: "Esperan más de 7 días", hours: 168 },
];

type LeadsToAttendCardProps = {
    leads: LeadToAttend[];
    loading: boolean;
    /** El nombre que ya conoce el dashboard, por si el lead todavía no lo dio al asistente. */
    resolveName: (lead: LeadToAttend) => string;
    onOpen: (lead: LeadToAttend) => void;
    onRefresh: () => void;
};

export const LeadsToAttendCard = ({ leads, loading, resolveName, onOpen, onRefresh }: LeadsToAttendCardProps) => {
    const [filters, setFilters] = useState<LeadToAttendFilters>(EMPTY_LEAD_ATTEND_FILTERS);
    const [page, setPage] = useState(1);

    // Solo los motivos que de verdad hay en la lista: un desplegable con ocho opciones de las que
    // siete no existen en este negocio solo hace perder el tiempo.
    const reasonOptions = useMemo(() => {
        const present = new Set(leads.map((lead) => lead.reason));
        return (Object.keys(LEAD_ATTEND_REASON_LABEL) as LeadAttendReason[]).filter((reason) => present.has(reason));
    }, [leads]);

    const filtered = useMemo(() => filterLeadsToAttend(leads, filters, resolveName), [leads, filters, resolveName]);
    const windowed = buildWindowedListState(filtered, page);
    const filtersActive = hasLeadAttendFilters(filters);

    // Al cambiar un filtro, la página 4 puede dejar de existir.
    useEffect(() => { setPage(1); }, [filters]);

    return (
        <Card className="border-border bg-card">
            <CardHeader className="space-y-4">
                <div className="flex flex-row items-start justify-between gap-3">
                    <div className="space-y-1">
                        <CardTitle className="flex items-center gap-2 text-lg">
                            <UserCheck className="h-5 w-5 text-primary" />
                            Leads para atender
                            {leads.length > 0 && <Badge variant="secondary">{leads.length}</Badge>}
                        </CardTitle>
                        <CardDescription>
                            Quienes necesitan a una persona, con todo lo que le dijeron al asistente. Primero, los más
                            urgentes. Cubre los últimos 30 días; una misma persona aparece una vez por conversación, así
                            que el <span className="font-medium text-foreground">ID</span> de cada fila dice cuál es.
                        </CardDescription>
                    </div>
                    <Button type="button" variant="ghost" size="icon" aria-label="Actualizar la lista" onClick={onRefresh} disabled={loading}>
                        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                    </Button>
                </div>

                {leads.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                        <div className="relative min-w-[220px] flex-1">
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                                value={filters.search}
                                onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))}
                                placeholder="Buscar por nombre, contacto, producto o ID"
                                aria-label="Buscar en los leads para atender"
                                className="h-9 pl-9"
                            />
                        </div>
                        <Select
                            value={filters.reason}
                            onValueChange={(value) =>
                                setFilters((current) => ({ ...current, reason: value as LeadAttendReason | "all" }))
                            }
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
                            onValueChange={(value) =>
                                setFilters((current) => ({
                                    ...current,
                                    waitingAtLeastHours: WAITING_OPTIONS.find((option) => option.value === value)?.hours ?? null,
                                }))
                            }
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
                        {filtersActive && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-9 gap-1 text-xs"
                                onClick={() => setFilters(EMPTY_LEAD_ATTEND_FILTERS)}
                            >
                                <X className="h-3.5 w-3.5" />
                                Quitar filtros
                            </Button>
                        )}
                    </div>
                )}
            </CardHeader>
            <CardContent className="p-0">
                {filtered.length === 0 ? (
                    <p className="px-6 pb-6 text-sm text-muted-foreground">
                        {loading
                            ? "Cargando..."
                            : filtersActive
                                ? "Ningún lead coincide con estos filtros."
                                : "Ningún lead está esperando a una persona."}
                    </p>
                ) : (
                    <>
                        <ul className="divide-y px-6">
                            {windowed.visibleItems.map((lead) => (
                                <li key={lead.conversationId} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="min-w-0 space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="font-medium">{resolveName(lead)}</span>
                                            {/* Mismo formato que las tablas de leads: así se distinguen dos
                                                conversaciones de la misma persona. */}
                                            <span className="text-[10px] text-muted-foreground">ID {lead.conversationId}</span>
                                            <Badge variant="outline" className={REASON_CLASS[lead.reason]}>
                                                {LEAD_ATTEND_REASON_LABEL[lead.reason]}
                                            </Badge>
                                            <span className="text-xs text-muted-foreground">{formatWaitingTime(lead.waitingSince)}</span>
                                        </div>
                                        <p className="text-sm text-muted-foreground">{describeLeadToAttend(lead)}</p>
                                        {(lead.product || lead.contact) && (
                                            <p className="break-words text-xs text-muted-foreground">
                                                {[lead.product, lead.contact].filter(Boolean).join(" · ")}
                                            </p>
                                        )}
                                    </div>
                                    <Button type="button" variant="outline" size="sm" className="shrink-0 gap-2" onClick={() => onOpen(lead)}>
                                        <Eye className="h-4 w-4" />
                                        Ver ficha
                                    </Button>
                                </li>
                            ))}
                        </ul>
                        <TablePaginationControls pageState={windowed} onPageChange={setPage} />
                    </>
                )}
            </CardContent>
        </Card>
    );
};

type QuestionDropoffCardProps = {
    rows: QuestionDropoff[];
    /** Abre la ficha del lead, igual que «Ver ficha» en la tarjeta de arriba. */
    onOpenLead: (conversationId: string, leadName: string | null) => void;
};

type OpenBucket = { row: QuestionDropoff; bucket: QuestionDropoffBucket };

/** Uno de los tres números de una pregunta. En 0 no se puede abrir: no hay a quién mostrar. */
const DropoffCount = ({
    row,
    bucket,
    onOpen,
}: {
    row: QuestionDropoff;
    bucket: QuestionDropoffBucket;
    onOpen: () => void;
}) => {
    const count = questionDropoffCount(row, bucket);
    const label = QUESTION_DROPOFF_BUCKET_LABEL[bucket];
    return (
        <button
            type="button"
            onClick={onOpen}
            disabled={count === 0}
            title={count === 0 ? `${label}: ninguno` : `Ver quiénes: ${label.toLowerCase()}`}
            className="inline-flex items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-xs transition-colors enabled:hover:border-primary enabled:hover:text-primary disabled:cursor-default disabled:opacity-60"
        >
            <span className="text-muted-foreground">{label}</span>
            <span className="font-semibold text-foreground">{count}</span>
        </button>
    );
};

const DropoffLeadsDialog = ({ open, onOpenChange, onOpenLead }: {
    open: OpenBucket | null;
    onOpenChange: (next: boolean) => void;
    onOpenLead: (conversationId: string, leadName: string | null) => void;
}) => {
    const [page, setPage] = useState(1);
    const detail = useQuestionDropoffLeads(open?.row.nodeKey ?? null, open?.bucket ?? null);
    const windowed = buildWindowedListState(detail.leads, page);

    useEffect(() => { setPage(1); }, [open?.row.nodeKey, open?.bucket]);

    return (
        <Dialog open={Boolean(open)} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[92dvh] max-w-2xl flex-col gap-0 p-0">
                <DialogHeader className="shrink-0 space-y-1 border-b px-6 py-4 text-left">
                    <DialogTitle className="text-base">{open?.row.question}</DialogTitle>
                    <DialogDescription>
                        {open ? `${QUESTION_DROPOFF_BUCKET_LABEL[open.bucket]}. ${QUESTION_DROPOFF_BUCKET_HINT[open.bucket]}` : ""}
                    </DialogDescription>
                </DialogHeader>
                <div className="min-h-0 flex-1 overflow-y-auto">
                    {detail.loading ? (
                        <p className="flex items-center gap-2 px-6 py-6 text-sm text-muted-foreground">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Cargando...
                        </p>
                    ) : detail.error ? (
                        <p className="px-6 py-6 text-sm text-rose-600">{detail.error}</p>
                    ) : detail.leads.length === 0 ? (
                        <p className="px-6 py-6 text-sm text-muted-foreground">Ningún lead en esta lista.</p>
                    ) : (
                        <ul className="divide-y px-6">
                            {windowed.visibleItems.map((lead) => (
                                <li key={lead.conversationId} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="min-w-0 space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="font-medium">{lead.leadName || `Conversación ${lead.conversationId}`}</span>
                                            <span className="text-[10px] text-muted-foreground">ID {lead.conversationId}</span>
                                            <Badge variant="outline">{qualificationStatusLabel(lead.status)}</Badge>
                                        </div>
                                        <p className="break-words text-xs text-muted-foreground">
                                            {[lead.contact, `Última señal ${formatWaitingTime(lead.lastActivityAt).toLowerCase()}`]
                                                .filter(Boolean)
                                                .join(" · ")}
                                        </p>
                                    </div>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="shrink-0 gap-2"
                                        onClick={() => {
                                            onOpenChange(false);
                                            onOpenLead(lead.conversationId, lead.leadName);
                                        }}
                                    >
                                        <Eye className="h-4 w-4" />
                                        Ver ficha
                                    </Button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
                {detail.leads.length > 0 && (
                    <div className="shrink-0">
                        <TablePaginationControls pageState={windowed} onPageChange={setPage} />
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
};

/** Dónde se quedan los leads en las preguntas filtro, para saber cuál conviene cambiar. */
export const QuestionDropoffCard = ({ rows, onOpenLead }: QuestionDropoffCardProps) => {
    const [page, setPage] = useState(1);
    const [open, setOpen] = useState<OpenBucket | null>(null);

    if (!rows.length) return null;

    const widest = Math.max(...rows.map((row) => row.reached), 1);
    const windowed = buildWindowedListState(rows, page);

    return (
        <Card className="border-border bg-card">
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                    <Filter className="h-5 w-5 text-primary" />
                    Dónde se quedan los leads
                </CardTitle>
                <CardDescription>
                    Últimos 30 días, por pregunta. Si en una se quedan muchos, quizá conviene cambiarla en Asistente de
                    Ventas. Toca cualquier número para ver quiénes son.
                </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
                <ul className="space-y-4 px-6 pb-4">
                    {windowed.visibleItems.map((row) => (
                        <li key={row.nodeKey} className="space-y-1.5">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <span className="text-sm font-medium">{row.question}</span>
                                {isSignificantDropoff(row) && (
                                    <Badge variant="outline" className="border-amber-300 text-amber-700">
                                        {Math.round(dropoffShare(row) * 100)}% no siguió
                                    </Badge>
                                )}
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                                <div className="h-full rounded-full bg-primary/70" style={{ width: `${(row.reached / widest) * 100}%` }} />
                            </div>
                            <div className="flex flex-wrap gap-2 pt-0.5">
                                {(["reached", "stuck", "handed_off"] as QuestionDropoffBucket[]).map((bucket) => (
                                    <DropoffCount
                                        key={bucket}
                                        row={row}
                                        bucket={bucket}
                                        onOpen={() => setOpen({ row, bucket })}
                                    />
                                ))}
                            </div>
                        </li>
                    ))}
                </ul>
                <TablePaginationControls pageState={windowed} onPageChange={setPage} />
            </CardContent>
            <DropoffLeadsDialog
                open={open}
                onOpenChange={(next) => { if (!next) setOpen(null); }}
                onOpenLead={onOpenLead}
            />
        </Card>
    );
};
