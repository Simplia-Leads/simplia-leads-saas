import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, ListChecks, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useQualifiedLeadsEvidence } from '@/features/billing/hooks/useQualifiedLeadsEvidence';
import { buildWindowedListState } from '@/lib/windowedList';
import { TablePaginationControls } from '@/shared/ui/dashboard/TablePaginationControls';
import { fmtDateTime } from './billingFormat';

/**
 * Desglose de "SQLs calificados": el número agregado ya se muestra en
 * PlanUsageSection, pero hasta hoy no había forma de ver CUÁLES leads lo
 * componen ni POR QUÉ cada uno calificó — solo lead por lead en Calidad, o
 * por consulta SQL directa (ver docs/operacion/EVIDENCIA_QA_REPARTO_PRODUCTO_TEST3_2026-08-25.md
 * §7). Colapsado por defecto: es evidencia de auditoría, no algo que un
 * negocio necesite ver todos los días.
 */
export const QualifiedLeadsEvidenceSection = ({ organizationId, periodStart, periodEnd }: {
    organizationId: string | null;
    periodStart: string | null;
    periodEnd: string | null;
}) => {
    const [open, setOpen] = useState(false);
    const [page, setPage] = useState(1);
    const { rows, loading } = useQualifiedLeadsEvidence(organizationId, open ? periodStart : null, open ? periodEnd : null);
    // Un plan Scale son 450 SQLs al mes: se pagina como el resto de la app en vez de pintarlos todos.
    const windowed = buildWindowedListState(rows, page);

    useEffect(() => { setPage(1); }, [periodStart, periodEnd]);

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
                            <div className="overflow-x-auto px-6">
                            <table className="w-full text-left text-sm">
                                <thead className="text-xs uppercase tracking-wide text-muted-foreground">
                                    <tr>
                                        <th className="py-2 pr-4">Fecha</th>
                                        <th className="py-2 pr-4">Conversación</th>
                                        <th className="py-2">Por qué se contó</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    {windowed.visibleItems.map((row) => (
                                        <tr key={row.conversationId}>
                                            <td className="py-2 pr-4 text-muted-foreground">{fmtDateTime(row.qualifiedAt)}</td>
                                            <td className="py-2 pr-4">#{row.conversationId}</td>
                                            <td className="py-2">
                                                {row.reason ?? <span className="text-muted-foreground italic">Sin registro de auditoría para esta fecha</span>}
                                            </td>
                                        </tr>
                                    ))}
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
