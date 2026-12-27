import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCw, Search, UsersRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { buildWindowedListState, WINDOWED_TABLE_MAX_HEIGHT_PX } from "@/lib/windowedList";
import { TablePaginationControls } from "@/shared/ui/dashboard/TablePaginationControls";
import {
    LeadChannelCell,
    LeadHistoryCell,
    LeadNameCell,
    LeadUrlCell,
    type LeadRowDetails,
} from "@/shared/ui/lead-table/LeadTableCells";
import { TONE_BADGE_CLASS, historyOutcomeTone } from "@/shared/ui/lead-outcome/outcomeStyles";
import { describeLeadChannel } from "@/domain/channels/leadChannel";
import { isLeadInAdvisorScope } from "@/domain/followup/advisorScope";
import {
    LEAD_HISTORY_OUTCOME_LABEL,
    type LeadHistoryEntry,
} from "@/domain/lead/leadCard";
import {
    LEAD_HISTORY_EXIT_FILTERS,
    matchesHistoryExitFilter,
    type LeadHistoryExitFilter,
} from "@/domain/lead/leadHistoryFilters";
import { formatBusinessLabel } from "@/lib/displayCopy";
import { memberNameAt } from "@/domain/team/memberIdentity";
import { useOrganizationMembers } from "@/hooks/useOrganizationMembers";
import { useMemberIdentityHistory } from "@/hooks/useMemberIdentityHistory";
import { OtherAdvisorAppointmentsPanel } from "@/features/conversations/components/OtherAdvisorAppointmentsPanel";

const formatOutcomeDate = (value: string): string => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "-" : date.toLocaleString("es", { dateStyle: "medium", timeStyle: "short" });
};

/** Lo que dejó el cierre: la etiqueta de un «Resuelto», el monto de una venta y la fecha de la cita o la venta. */
const ExitDetail = ({ entry }: { entry: LeadHistoryEntry }) => {
    const parts: string[] = [];
    if (entry.outcome === "resolved" || entry.outcome === "migration") {
        if (entry.exitLabel) parts.push(formatBusinessLabel(entry.exitLabel));
    }
    if (entry.amount !== null && entry.amount !== undefined) parts.push(`$${entry.amount.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    if (entry.eventDate) parts.push(`${entry.eventDate}${entry.eventTime ? ` ${entry.eventTime}` : ""}`);
    return parts.length ? <p className="mt-1 text-[10px] text-muted-foreground">{parts.join(" · ")}</p> : null;
};

type LeadHistoryTableProps = {
    entries: LeadHistoryEntry[];
    /** La pastilla «Viendo los leads de…» (solo administradores): filtra por quien lo gestionó. */
    advisorFilter: string;
    seesEverything: boolean;
    loading: boolean;
    /** El nombre que ya conoce el dashboard, por si el lead nunca se lo dio al asistente. */
    resolveName: (entry: LeadHistoryEntry) => string;
    /** Canal, campaña y URL que ya conoce el dashboard (la función SQL no los trae). */
    describeRow: (conversationId: string) => LeadRowDetails | null;
    onOpen: (entry: LeadHistoryEntry) => void;
    onRefresh: () => void;
    /** «Pedir este lead» de la consulta de otro asesor (con aprobación). Solo un asesor la tiene. */
    onRequestLead: (conversationId: string) => Promise<boolean>;
    requestBusy: boolean;
    /**
     * Los filtros de la barra común (canal, campaña, producto, etiquetas), ya aplicados antes de llegar aquí. "" = ninguno.
     * Cambiarlos vuelve a la página 1; una recarga de la lista no.
     */
    externalFiltersKey?: string;
};

/**
 * Conversaciones → «Historial de leads» (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5): lo que una persona cerró,
 * con su etiqueta de salida (cita, venta, venta perdida, resuelto, migrado), en el rango de fechas del dashboard. El
 * asesor ve lo que gestionó él; el administrador, lo de todos o lo de un asesor. Si un lead vuelve a necesitar a
 * alguien, reaparece en «Leads por atender» y su historial se conserva.
 *
 * El asesor además puede consultar las citas agendadas de otro asesor y pedirlas (`OtherAdvisorAppointmentsPanel`).
 */
export const LeadHistoryTable = ({
    entries, advisorFilter, seesEverything, loading, resolveName, describeRow, onOpen, onRefresh, onRequestLead, requestBusy,
    externalFiltersKey = "",
}: LeadHistoryTableProps) => {
    const [search, setSearch] = useState("");
    const [exit, setExit] = useState<LeadHistoryExitFilter>("all");
    const [page, setPage] = useState(1);
    const [consultingOthers, setConsultingOthers] = useState(false);
    // Quién cerró el lead, por su grupo («Operador 1», decisión del dueño, 2026-12-23); sin grupo, con el nombre que
    // tenía ese día (2026-12-22).
    const identityHistory = useMemberIdentityHistory();
    const { memberLabel } = useOrganizationMembers();
    const creditedName = useCallback(
        (entry: LeadHistoryEntry) => memberLabel(
            entry.creditedUserId,
            memberNameAt(identityHistory, entry.creditedUserId, entry.outcomeAt, entry.creditedUserName),
        ),
        [identityHistory, memberLabel],
    );

    const filtered = useMemo(() => {
        const needle = search.trim().toLowerCase().replace(/^#/, "");
        return entries.filter((entry) => {
            if (!isLeadInAdvisorScope({ advisorUserId: entry.creditedUserId, productValue: entry.product }, advisorFilter)) return false;
            if (!matchesHistoryExitFilter(entry, exit)) return false;
            if (!needle) return true;
            // «115» y «ID 115» encuentran la conversación 115, igual que en las otras tablas.
            const haystack = [resolveName(entry), entry.contact, entry.product, creditedName(entry), entry.conversationId, `id ${entry.conversationId}`]
                .filter(Boolean).join(" ").toLowerCase();
            return haystack.includes(needle);
        });
    }, [entries, advisorFilter, exit, search, resolveName, creditedName]);
    const windowed = buildWindowedListState(filtered, page);
    const columnCount = seesEverything ? 9 : 8;

    useEffect(() => { setPage(1); }, [search, exit, advisorFilter, externalFiltersKey]);

    return (
        <div className="space-y-4">
            <div className="rounded-xl border border-[#DFDDED] bg-[#F5F5F8] px-4 py-3 text-sm text-[#5F6F8C]">
                <p className="font-semibold text-[#071D4F]">Leads ya gestionados</p>
                <p className="mt-1 text-xs">
                    Aquí quedan los leads que una persona cerró: <span className="font-medium text-[#071D4F]">Resuelto</span> (cita, interesado,
                    solicita información o desinteresado), <span className="font-medium text-[#071D4F]">venta exitosa</span> y{" "}
                    <span className="font-medium text-[#071D4F]">venta perdida</span>. Si el cliente vuelve a necesitar a alguien, aparece otra vez en «Leads por atender».
                    {" "}<span className="font-medium text-[#071D4F]">Cambió de producto</span>: el lead sigue abierto, pero ahora lo atiende el asesor de ese producto.
                </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[220px] flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder="Buscar por nombre, contacto, producto o ID"
                        aria-label="Buscar en el historial de leads"
                        className="h-9 pl-9"
                    />
                </div>
                <Select value={exit} onValueChange={(value) => setExit(value as LeadHistoryExitFilter)}>
                    <SelectTrigger className="h-9 w-60" aria-label="Filtrar por etiqueta de salida">
                        <SelectValue placeholder="Etiqueta de salida" />
                    </SelectTrigger>
                    <SelectContent>
                        {LEAD_HISTORY_EXIT_FILTERS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                {!seesEverything && (
                    <Button
                        type="button"
                        variant={consultingOthers ? "default" : "outline"}
                        size="sm"
                        className="h-9 gap-2"
                        aria-pressed={consultingOthers}
                        onClick={() => setConsultingOthers((open) => !open)}
                    >
                        <UsersRound className="h-4 w-4" />
                        Consultar citas agendadas de otro asesor
                    </Button>
                )}
                <Button type="button" variant="outline" size="icon" className="h-9 w-9" aria-label="Actualizar el historial" onClick={onRefresh} disabled={loading}>
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                </Button>
            </div>

            {!seesEverything && consultingOthers && (
                <OtherAdvisorAppointmentsPanel busy={requestBusy} onRequest={onRequestLead} />
            )}

            <div className="overflow-hidden rounded-xl border border-border bg-background shadow-sm">
                <div
                    className={windowed.hasVerticalScroll ? "overflow-auto overscroll-contain" : "overflow-x-auto"}
                    style={windowed.hasVerticalScroll ? { maxHeight: `${WINDOWED_TABLE_MAX_HEIGHT_PX}px` } : undefined}
                >
                    <table className="w-full min-w-[1280px] border-collapse text-left text-sm">
                        <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur supports-[backdrop-filter]:bg-muted/80">
                            {/* Las mismas columnas de lead que el Listado (dueño, 2026-12-26), más el resultado y quién lo cerró. */}
                            <tr className="border-b text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                                <th className="px-6 py-4">Nombre del lead</th>
                                <th className="px-6 py-4">Canal</th>
                                <th className="px-6 py-4">Campaña</th>
                                <th className="px-6 py-4">Producto</th>
                                <th className="px-6 py-4">Resultado</th>
                                <th className="px-6 py-4">Fecha</th>
                                {seesEverything && <th className="px-6 py-4">Gestionado por</th>}
                                <th className="px-6 py-4">Historial de mensajes</th>
                                <th className="px-6 py-4">URL</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            {windowed.visibleItems.length === 0 ? (
                                <tr>
                                    <td colSpan={columnCount} className="px-6 py-16 text-center text-sm text-muted-foreground">
                                        {loading
                                            ? "Cargando..."
                                            : search.trim() || exit !== "all" || externalFiltersKey !== ""
                                                ? "Ningún lead coincide con estos filtros."
                                                : "Todavía no hay leads gestionados en estas fechas."}
                                    </td>
                                </tr>
                            ) : windowed.visibleItems.map((entry) => {
                                const details = describeRow(entry.conversationId);
                                return (
                                    <tr key={`${entry.conversationId}:${entry.entryId ?? entry.outcomeAt}`} className="transition-colors hover:bg-muted/20">
                                        <td className="px-6 py-4">
                                            <LeadNameCell
                                                name={resolveName(entry)}
                                                conversationId={entry.conversationId}
                                                contact={entry.contact || details?.phone || null}
                                            />
                                        </td>
                                        <td className="px-6 py-4">
                                            {details ? <LeadChannelCell channel={describeLeadChannel(details.channelName)} /> : <span className="text-xs text-muted-foreground">-</span>}
                                        </td>
                                        <td className="px-6 py-4 text-xs font-medium text-foreground">{details?.campaign ?? "-"}</td>
                                        <td className="px-6 py-4 text-xs font-medium text-foreground">{entry.product || "-"}</td>
                                        <td className="px-6 py-4">
                                            <Badge
                                                variant="outline"
                                                className={`whitespace-nowrap text-[10px] font-bold ${TONE_BADGE_CLASS[historyOutcomeTone(entry.outcome, entry.exitLabel)]}`}
                                            >
                                                {LEAD_HISTORY_OUTCOME_LABEL[entry.outcome]}
                                            </Badge>
                                            <ExitDetail entry={entry} />
                                        </td>
                                        <td className="whitespace-nowrap px-6 py-4 text-xs text-muted-foreground">{formatOutcomeDate(entry.outcomeAt)}</td>
                                        {seesEverything && (
                                            <td className="px-6 py-4 text-xs">{creditedName(entry) || <span className="text-muted-foreground">-</span>}</td>
                                        )}
                                        <td className="px-6 py-4">
                                            <LeadHistoryCell onOpen={() => onOpen(entry)} />
                                        </td>
                                        <td className="px-6 py-4">
                                            <LeadUrlCell url={details?.externalUrl} />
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
