import React from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Search, Target } from "lucide-react";
import { describeLeadChannel } from "@/domain/channels/leadChannel";
import { formatDateTime, getLeadExternalUrl, getLeadName, getLeadNameHint, getLeadPhone, getMessagePreview, getMessageTimestamp } from "@/lib/leadDisplay";
import { formatBusinessLabel } from "@/lib/displayCopy";
import { formatScoreValue, SCORE_BUCKET_COPY } from "@/lib/leadScoreClassification";
import { WINDOWED_TABLE_MAX_HEIGHT_PX } from "@/lib/windowedList";
import { TablePaginationControls } from "@/shared/ui/dashboard/TablePaginationControls";
import { labelBadgeClass } from "@/shared/ui/lead-outcome/outcomeStyles";
import { LeadChannelCell, LeadHistoryCell, LeadNameCell, LeadUrlCell } from "@/shared/ui/lead-table/LeadTableCells";
import { extractLeadLabels } from "../model/leadScoringModel";

interface ScoringLeadsTableProps {
    scoreFieldLabel: string;
    activeFilterSummary: string;
    windowedDetailRows: any;
    detailShowingLabel: string;
    detailSearch: string;
    setDetailSearch: (value: string) => void;
    setDetailPage: (page: number) => void;
    openHistory: (lead: any) => void;
}

const BUCKET_COPY = SCORE_BUCKET_COPY;

/**
 * Las columnas de Calidad, en el orden que pidió el dueño (2026-12-29): las del Listado de conversaciones, con las
 * mismas celdas, más Nivel y Puntaje después del estado. Solo para ver: la tabla no cambia nada y la ventana del
 * historial tampoco deja escribir (ScoringHistoryDialog).
 */
const SCORING_TABLE_COLUMNS = [
    "Nombre del lead",
    "Canal",
    "Campaña",
    "Producto",
    "Estado",
    "Nivel",
    "Puntaje",
    "Historial de mensajes",
    "URL",
    "Fecha de ingreso",
    "Última interacción",
] as const;

export const ScoringLeadsTable: React.FC<ScoringLeadsTableProps> = ({
    scoreFieldLabel, activeFilterSummary, windowedDetailRows,
    detailShowingLabel, detailSearch, setDetailSearch, setDetailPage, openHistory
}) => {
    return (
        <Card>
            <CardHeader className="border-b pb-4">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="space-y-2">
                        <CardTitle className="flex items-center gap-2 text-base">
                            <Target className="h-5 w-5 text-primary" />
                            Leads evaluados
                        </CardTitle>
                        <CardDescription className="space-y-1">
                            <span className="block">
                                El puntaje sale de <span className="font-semibold text-foreground">{scoreFieldLabel}</span>. {activeFilterSummary}
                            </span>
                            <span className="block">
                                Total encontrados: <span className="font-semibold text-foreground">{windowedDetailRows.total}</span> · {detailShowingLabel}
                            </span>
                        </CardDescription>
                    </div>
                    <div className="relative min-w-[260px]">
                        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                        <Input
                            value={detailSearch}
                            onChange={(event) => {
                                setDetailPage(1);
                                setDetailSearch(event.target.value);
                            }}
                            placeholder="Buscar lead, canal, campaña, producto, estado o nivel..."
                            className="h-9 pl-9 text-sm"
                        />
                    </div>
                </div>
            </CardHeader>
            <CardContent className="pt-6">
                <div className="rounded-xl border bg-background shadow-sm">
                    <div
                        className={windowedDetailRows.hasVerticalScroll ? "overflow-auto overscroll-contain" : "overflow-x-auto"}
                        style={windowedDetailRows.hasVerticalScroll ? { maxHeight: `${WINDOWED_TABLE_MAX_HEIGHT_PX}px` } : undefined}
                    >
                        <table className="w-full min-w-[1560px] text-left text-sm">
                            <thead className="sticky top-0 z-10 border-b bg-muted/95 text-[10px] uppercase tracking-wider text-muted-foreground backdrop-blur">
                                <tr>
                                    {SCORING_TABLE_COLUMNS.map((column) => (
                                        <th key={column} className="px-4 py-3">{column}</th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {windowedDetailRows.visibleItems.length === 0 ? (
                                    <tr>
                                        <td className="px-4 py-12 text-center text-muted-foreground" colSpan={SCORING_TABLE_COLUMNS.length}>
                                            No hay leads para mostrar con estos filtros.
                                        </td>
                                    </tr>
                                ) : (
                                    windowedDetailRows.visibleItems.map(item => {
                                        const labels = extractLeadLabels(item.lead);
                                        const name = getLeadName(item.lead);

                                        return (
                                            <tr key={item.lead.id} className="hover:bg-muted/20">
                                                <td className="px-4 py-3">
                                                    <LeadNameCell
                                                        name={name}
                                                        conversationId={item.lead.id}
                                                        contact={getLeadPhone(item.lead, item.channel)}
                                                        hint={getLeadNameHint(item.lead)}
                                                    />
                                                </td>
                                                <td className="px-4 py-3">
                                                    <LeadChannelCell channel={describeLeadChannel(item.channel)} />
                                                </td>
                                                <td className="px-4 py-3 text-xs font-medium text-foreground">{item.campaign}</td>
                                                <td className="px-4 py-3 text-xs font-medium text-foreground">{item.product || "-"}</td>
                                                <td className="px-4 py-3">
                                                    <div className="flex max-w-[260px] flex-wrap gap-1">
                                                        {labels.length > 0 ? (
                                                            labels.map((label) => (
                                                                <Badge key={`${item.lead.id}-${label}`} variant="outline" className={`whitespace-nowrap px-2 py-0.5 text-[10px] font-bold ${labelBadgeClass(label)}`}>
                                                                    {formatBusinessLabel(label)}
                                                                </Badge>
                                                            ))
                                                        ) : (
                                                            <span className="text-xs text-muted-foreground">Sin estado</span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <Badge variant="outline" className={BUCKET_COPY[item.bucket].bg}>{item.bucketLabel}</Badge>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <div className="font-bold">{formatScoreValue(item.score)}</div>
                                                    <div className="text-[10px] text-muted-foreground">{BUCKET_COPY[item.bucket].description}</div>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <LeadHistoryCell
                                                        onOpen={() => openHistory(item.lead)}
                                                        preview={getMessagePreview(item.lead)}
                                                        previewAt={formatDateTime(getMessageTimestamp(item.lead))}
                                                    />
                                                </td>
                                                <td className="px-4 py-3">
                                                    <LeadUrlCell url={getLeadExternalUrl(item.lead, item.channel)} />
                                                </td>
                                                <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">{formatDateTime(item.lead.created_at || item.lead.timestamp)}</td>
                                                <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">{formatDateTime(item.lead.timestamp || item.lead.created_at)}</td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                    <TablePaginationControls pageState={windowedDetailRows} onPageChange={setDetailPage} />
                </div>
            </CardContent>
        </Card>
    );
};
