import { Fragment, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, ChevronUp, ListChecks, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useQualifiedLeadsEvidence } from '@/features/billing/hooks/useQualifiedLeadsEvidence';
import {
    SQL_DEFINITION_TEXT,
    describeLabelSet,
    sqlEvidenceDecisionLabel,
    sqlEvidenceExplanation,
    summarizeSqlEvidence,
    type SqlEvidenceRow,
} from '@/domain/billing/sqlEvidence';
import { buildWindowedListState } from '@/lib/windowedList';
import { TablePaginationControls } from '@/shared/ui/dashboard/TablePaginationControls';
import { fmtDateTime } from './billingFormat';

const rowKey = (row: SqlEvidenceRow) => `${row.decision}:${row.appointmentId ?? row.conversationId}:${row.qualifiedAt}`;

const appointmentSummary = (row: SqlEvidenceRow): string => {
    if (!row.appointmentDate) return '—';
    const when = [row.appointmentDate, row.appointmentTime].filter(Boolean).join(' ');
    return [when, row.product, row.agency].filter(Boolean).join(' · ');
};

const EvidenceDetail = ({ row }: { row: SqlEvidenceRow }) => (
    <div className="space-y-3 rounded-md bg-muted/40 p-3 text-xs">
        <p className="text-foreground">{sqlEvidenceExplanation(row)}</p>
        <div>
            <p className="font-medium text-foreground">Mensaje del asistente</p>
            {row.messageContent ? (
                <blockquote className="mt-1 whitespace-pre-wrap border-l-2 border-[#8F64F4] pl-2 text-muted-foreground">
                    {row.messageContent}
                    {row.messageAt && <span className="mt-1 block text-[11px]">{fmtDateTime(row.messageAt)}</span>}
                </blockquote>
            ) : (
                <p className="mt-1 italic text-muted-foreground">No hay un mensaje guardado cerca de ese momento.</p>
            )}
        </div>
        <div>
            <p className="font-medium text-foreground">Historial de etiquetas</p>
            {row.labelTimeline.length > 0 ? (
                <ol className="mt-1 space-y-1">
                    {row.labelTimeline.map((event) => (
                        <li key={`${event.at}:${event.after.join(',')}`} className="text-muted-foreground">
                            <span className="text-foreground">{fmtDateTime(event.at)}</span>
                            {' · '}{describeLabelSet(event.before)} → <span className="text-foreground">{describeLabelSet(event.after)}</span>
                        </li>
                    ))}
                </ol>
            ) : (
                <p className="mt-1 italic text-muted-foreground">Sin cambios de etiqueta registrados.</p>
            )}
        </div>
    </div>
);

/**
 * «Detalle de SQLs calificados» (SQL v2, 2026-12-08): cuáles leads componen el número de la tarjeta y por qué cada uno
 * cuenta, con el mensaje del asistente y la línea de tiempo de etiquetas. Las citas que no cobraron se listan con su
 * motivo. Colapsado por defecto: es evidencia de auditoría, no algo que un negocio necesite ver todos los días.
 */
export const QualifiedLeadsEvidenceSection = ({ organizationId, periodStart, periodEnd }: {
    organizationId: string | null;
    periodStart: string | null;
    periodEnd: string | null;
}) => {
    const [open, setOpen] = useState(false);
    const [page, setPage] = useState(1);
    const [expanded, setExpanded] = useState<string | null>(null);
    const { rows, loading } = useQualifiedLeadsEvidence(organizationId, open ? periodStart : null, open ? periodEnd : null);
    // Un plan Scale son 450 SQLs al mes: se pagina como el resto de la app en vez de pintarlos todos.
    const windowed = buildWindowedListState(rows, page);
    const summary = summarizeSqlEvidence(rows);

    useEffect(() => { setPage(1); setExpanded(null); }, [periodStart, periodEnd]);

    if (!periodStart || !periodEnd) return null;

    return (
        <Card>
            <CardHeader className="pb-3">
                <CardTitle className="flex items-center justify-between gap-2 text-base">
                    <span className="flex items-center gap-2"><ListChecks className="h-4 w-4 text-[#071D4F]" />Detalle de SQLs calificados</span>
                    <Button variant="ghost" size="sm" className="gap-1 text-xs" onClick={() => setOpen((value) => !value)}>
                        {open ? 'Ocultar detalle' : 'Ver detalle'}
                        {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    </Button>
                </CardTitle>
                <p className="text-xs text-muted-foreground">{SQL_DEFINITION_TEXT}</p>
            </CardHeader>
            {open && (
                <CardContent>
                    {loading && (
                        <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Cargando detalle...
                        </div>
                    )}
                    {!loading && rows.length === 0 && (
                        <p className="py-4 text-sm text-muted-foreground">Todavía no tienes SQLs calificados en este período.</p>
                    )}
                    {!loading && rows.length > 0 && (
                        <div className="-mx-6 -mb-6">
                            <p className="px-6 pb-2 text-xs text-muted-foreground">
                                {summary.counted} cuentan como SQL ({summary.bookings} citas del asistente
                                {summary.legacy > 0 ? `, ${summary.legacy} con la regla anterior` : ''})
                                {summary.notCounted > 0 ? ` · ${summary.notCounted} citas no cuentan` : ''}.
                                Abre una fila para ver el mensaje y el historial de etiquetas.
                            </p>
                            <div className="overflow-x-auto px-6">
                                <table className="w-full text-left text-sm">
                                    <thead className="text-xs uppercase tracking-wide text-muted-foreground">
                                        <tr>
                                            <th className="w-6 py-2" aria-label="Abrir" />
                                            <th className="py-2 pr-4">Fecha</th>
                                            <th className="py-2 pr-4">Lead</th>
                                            <th className="py-2 pr-4">Cita o reunión</th>
                                            <th className="py-2">Cuenta</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y">
                                        {windowed.visibleItems.map((row) => {
                                            const key = rowKey(row);
                                            const isOpen = expanded === key;
                                            return (
                                                <Fragment key={key}>
                                                    <tr
                                                        className="cursor-pointer hover:bg-muted/30"
                                                        onClick={() => setExpanded(isOpen ? null : key)}
                                                    >
                                                        <td className="py-2 text-muted-foreground">
                                                            {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                                                        </td>
                                                        <td className="py-2 pr-4 text-muted-foreground">{fmtDateTime(row.qualifiedAt)}</td>
                                                        <td className="py-2 pr-4">
                                                            <span className="block">{row.leadName ?? 'Sin nombre'}</span>
                                                            <span className="text-xs text-muted-foreground">ID {row.conversationId}</span>
                                                        </td>
                                                        <td className="py-2 pr-4 text-xs">{appointmentSummary(row)}</td>
                                                        <td className="py-2">
                                                            <Badge variant={row.billed ? 'default' : 'outline'} className="whitespace-nowrap">
                                                                {sqlEvidenceDecisionLabel(row.decision)}
                                                            </Badge>
                                                        </td>
                                                    </tr>
                                                    {isOpen && (
                                                        <tr>
                                                            <td />
                                                            <td colSpan={4} className="pb-3 pr-4">
                                                                <EvidenceDetail row={row} />
                                                            </td>
                                                        </tr>
                                                    )}
                                                </Fragment>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            <TablePaginationControls pageState={windowed} onPageChange={setPage} />
                        </div>
                    )}
                </CardContent>
            )}
        </Card>
    );
};
