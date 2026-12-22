import { Fragment, useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, ChevronUp, ListChecks, Loader2, MessageSquareText } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useQualifiedLeadsEvidence } from '@/features/billing/hooks/useQualifiedLeadsEvidence';
import {
    SQL_DEFINITION_TEXT,
    describeLabelSet,
    sqlEvidenceDecisionLabel,
    sqlEvidenceExplanation,
    sqlEvidenceSequenceLabel,
    sqlObjectionState,
    summarizeSqlEvidence,
    type SqlEvidenceRow,
} from '@/domain/billing/sqlEvidence';
import { buildWindowedListState } from '@/lib/windowedList';
import { TablePaginationControls } from '@/shared/ui/dashboard/TablePaginationControls';
import { SqlEvidenceConversationDialog } from './SqlEvidenceConversationDialog';
import { SqlObjectionDialog } from './SqlObjectionDialog';
import { paymentsOnboardingClient } from '@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient';
import { useToast } from '@/hooks/use-toast';
import { fmtDateTime } from './billingFormat';

const rowKey = (row: SqlEvidenceRow) =>
    `${row.decision}:${row.sqlEventId ?? row.appointmentId ?? row.conversationId}:${row.qualifiedAt}`;

/** Qué se contó: la respuesta que eligió el lead (regla v3) o la cita que se agendó (reglas anteriores). */
const rowSummary = (row: SqlEvidenceRow): string => {
    if (row.answerText) return [row.answerText, row.product, row.agency].filter(Boolean).join(' · ');
    if (!row.appointmentDate) return '—';
    const when = [row.appointmentDate, row.appointmentTime].filter(Boolean).join(' ');
    return [when, row.product, row.agency].filter(Boolean).join(' · ');
};

/**
 * Lo que el negocio ve de su objeción, según en qué punto esté de la ida y vuelta (SL-LEGAL-002 §9). Respondida, se
 * lee aquí el porqué y la conversación se cierra: no hay dónde volver a escribir, a propósito.
 */
const ObjectionBlock = ({ row, onObject }: { row: SqlEvidenceRow; onObject: () => void }) => {
    const state = sqlObjectionState(row);
    if (state === 'no_aplica') return null;
    if (state === 'objetable') {
        return (
            <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={onObject}>
                <AlertTriangle className="h-3.5 w-3.5" />
                Objetar este SQL
            </Button>
        );
    }
    return (
        <div className="rounded-md border border-[#DFDDED] bg-white p-3">
            <p className="font-medium text-foreground">
                {state === 'pendiente'
                    ? 'Objeción enviada: la estamos revisando'
                    : row.objectionStatus === 'accepted'
                        ? 'Objeción aceptada: este SQL ya no se te cobra'
                        : 'Objeción revisada: este SQL sí cuenta'}
            </p>
            {row.objectionReason && (
                <p className="mt-1 text-muted-foreground">Lo que nos dijiste: «{row.objectionReason}»</p>
            )}
            {row.objectionNote && (
                <p className="mt-1 text-muted-foreground">
                    Nuestra respuesta{row.objectionAt ? ` (${fmtDateTime(row.objectionAt)})` : ''}: {row.objectionNote}
                </p>
            )}
            {state === 'pendiente' && (
                <p className="mt-1 text-muted-foreground">Te respondemos aquí mismo, una sola vez.</p>
            )}
        </div>
    );
};

const EvidenceDetail = ({ row, onOpenConversation, onObject }: {
    row: SqlEvidenceRow;
    onOpenConversation: () => void;
    onObject: () => void;
}) => (
    <div className="space-y-3 rounded-md bg-muted/40 p-3 text-xs">
        <div>
            <p className="font-medium text-foreground">Qué regla cumplió</p>
            <p className="mt-1 text-muted-foreground">{sqlEvidenceExplanation(row)}</p>
        </div>
        {row.questionText && (
            <div>
                <p className="font-medium text-foreground">Tu pregunta y su respuesta</p>
                <p className="mt-1 text-muted-foreground">
                    «{row.questionText}» → <span className="text-foreground">{row.answerText ?? 'respondió con sus palabras'}</span>
                </p>
            </div>
        )}
        <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={onOpenConversation}>
            <MessageSquareText className="h-3.5 w-3.5" />
            Ver conversación
        </Button>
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
        <ObjectionBlock row={row} onObject={onObject} />
    </div>
);

/**
 * «SQLs calificados» (SQL v3, SL-LEGAL-002): **una fila por SQL**, de modo que las filas suman exactamente lo que se
 * cobra. Cada una trae el lead, el día y la hora, qué regla del documento cumplió, la marca «2.º SQL de este lead»
 * cuando corresponde y «Ver conversación» con los mensajes que lo calificaron resaltados. Lo que no cobró se lista con
 * su motivo. Colapsado por defecto: es evidencia de auditoría, no algo que un negocio necesite ver todos los días.
 */
export const QualifiedLeadsEvidenceSection = ({ organizationId, periodStart, periodEnd }: {
    organizationId: string | null;
    periodStart: string | null;
    periodEnd: string | null;
}) => {
    const [open, setOpen] = useState(false);
    const [page, setPage] = useState(1);
    const [expanded, setExpanded] = useState<string | null>(null);
    const [conversationRow, setConversationRow] = useState<SqlEvidenceRow | null>(null);
    const [objectionRow, setObjectionRow] = useState<SqlEvidenceRow | null>(null);
    const [sending, setSending] = useState(false);
    const { toast } = useToast();
    const { rows, loading, reload } = useQualifiedLeadsEvidence(organizationId, open ? periodStart : null, open ? periodEnd : null);

    const sendObjection = useCallback(async (reason: string) => {
        const qualifiedLeadId = objectionRow?.qualifiedLeadId;
        if (!qualifiedLeadId) return;
        setSending(true);
        try {
            const { ticketNumber } = await paymentsOnboardingClient.submitSqlObjection(qualifiedLeadId, reason);
            setObjectionRow(null);
            toast({
                title: 'Objeción enviada',
                description: ticketNumber
                    ? `La revisamos y te respondemos aquí mismo. Tu ticket de soporte es ${ticketNumber}.`
                    : 'La revisamos y te respondemos aquí mismo.',
            });
            reload();
        } catch (error) {
            toast({
                title: 'No se pudo enviar la objeción',
                description: error instanceof Error ? error.message : 'Vuelve a intentarlo en un momento.',
                variant: 'destructive',
            });
        } finally {
            setSending(false);
        }
    }, [objectionRow, reload, toast]);
    // Un plan Scale son 450 SQLs al mes: se pagina como el resto de la app en vez de pintarlos todos.
    const windowed = buildWindowedListState(rows, page);
    const summary = summarizeSqlEvidence(rows);

    useEffect(() => { setPage(1); setExpanded(null); }, [periodStart, periodEnd]);

    if (!periodStart || !periodEnd) return null;

    return (
        <Card>
            <CardHeader className="pb-3">
                <CardTitle className="flex items-center justify-between gap-2 text-base">
                    <span className="flex items-center gap-2"><ListChecks className="h-4 w-4 text-[#071D4F]" />SQLs calificados</span>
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
                                {summary.counted} cuentan como SQL
                                {summary.qualified > 0 ? ` (${summary.qualified} por tus preguntas` : ' ('}
                                {summary.bookings > 0 ? `${summary.qualified > 0 ? ', ' : ''}${summary.bookings} citas del asistente` : ''}
                                {summary.legacy > 0 ? `, ${summary.legacy} con la regla anterior` : ''})
                                {summary.notCounted > 0 ? ` · ${summary.notCounted} no cuentan` : ''}.
                                Abre una fila para ver qué regla cumplió y la conversación.
                            </p>
                            <div className="overflow-x-auto px-6">
                                <table className="w-full text-left text-sm">
                                    <thead className="text-xs uppercase tracking-wide text-muted-foreground">
                                        <tr>
                                            <th className="w-6 py-2" aria-label="Abrir" />
                                            <th className="py-2 pr-4">Fecha</th>
                                            <th className="py-2 pr-4">Lead</th>
                                            <th className="py-2 pr-4">Qué contó</th>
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
                                                        <td className="py-2 pr-4 text-xs">{rowSummary(row)}</td>
                                                        <td className="py-2">
                                                            <Badge variant={row.billed ? 'default' : 'outline'} className="whitespace-nowrap">
                                                                {sqlEvidenceDecisionLabel(row.decision)}
                                                            </Badge>
                                                            {sqlEvidenceSequenceLabel(row) && (
                                                                <span className="mt-1 block text-[11px] text-muted-foreground">
                                                                    {sqlEvidenceSequenceLabel(row)}
                                                                </span>
                                                            )}
                                                        </td>
                                                    </tr>
                                                    {isOpen && (
                                                        <tr>
                                                            <td />
                                                            <td colSpan={4} className="pb-3 pr-4">
                                                                <EvidenceDetail
                                                                    row={row}
                                                                    onOpenConversation={() => setConversationRow(row)}
                                                                    onObject={() => setObjectionRow(row)}
                                                                />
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
            <SqlEvidenceConversationDialog
                organizationId={organizationId}
                row={conversationRow}
                onOpenChange={(next) => { if (!next) setConversationRow(null); }}
            />
            <SqlObjectionDialog
                row={objectionRow}
                open={objectionRow !== null}
                submitting={sending}
                onOpenChange={(next) => { if (!next) setObjectionRow(null); }}
                onSubmit={(reason) => { void sendObjection(reason); }}
            />
        </Card>
    );
};
