import { useEffect, useState } from "react";
import { Eye, Filter, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { buildWindowedListState } from "@/lib/windowedList";
import { TablePaginationControls } from "@/shared/ui/dashboard/TablePaginationControls";
import { useQuestionDropoffLeads } from "@/features/followup/hooks/useQuestionDropoffLeads";
import {
    QUESTION_DROPOFF_BUCKET_HINT,
    QUESTION_DROPOFF_BUCKET_LABEL,
    dropoffShare,
    formatWaitingTime,
    isSignificantDropoff,
    qualificationStatusLabel,
    questionDropoffCount,
    type QuestionDropoff,
    type QuestionDropoffBucket,
} from "@/domain/lead/leadCard";

/*
 * «Dónde se quedan los leads». Oculta desde el 2026-12-01 por decisión del dueño: Seguimiento quedó solo con el
 * trabajo de todo el equipo. Se conserva entera (tarjeta, detalle por número y RPC
 * `qualification_question_dropoff[_leads]`) para volver a mostrarla donde se decida, sin rehacerla.
 */

type QuestionDropoffCardProps = {
    rows: QuestionDropoff[];
    /** Abre la ficha del lead. */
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
