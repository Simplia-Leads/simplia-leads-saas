import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, ExternalLink, Loader2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { describeMetaSaleOutcome } from '@/domain/lead/metaSaleNotice';
import { describeLeadNoticeOutcome } from '@/domain/lead/leadAssignmentNotice';
import { showToastNotice } from '@/shared/ui/toastNotice';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TablePaginationControls } from '@/shared/ui/dashboard/TablePaginationControls';
import { useApprovalList, useDecideApproval } from '@/hooks/useApprovals';
import type { ApprovalDecision, ApprovalItem } from '@/application/lead-workflow/ports';
import { approvalCategoryLabel, type ApprovalCategory } from '@/domain/lead/leadWorkflowRules';
import {
    approvalConversationHref,
    approvalLeadTitle,
    approvalStatusLabel,
    buildApprovalsPageState,
    describeApprovalRequest,
    describeBulkProblems,
    describeBulkResult,
    describeBulkRow,
    type ApprovalStatusFilter,
} from '../model/approvalsModel';
import { DecideApprovalDialog } from './DecideApprovalDialog';

const dateFormat = new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeStyle: 'short' });
const formatDate = (iso: string | null) => {
    const date = iso ? new Date(iso) : null;
    return date && !Number.isNaN(date.getTime()) ? dateFormat.format(date) : '';
};

const STATUS_CLASS: Record<ApprovalItem['status'], string> = {
    pending: 'border-amber-300 bg-amber-50 text-amber-900',
    approved: 'border-emerald-300 bg-emerald-50 text-emerald-900',
    rejected: 'border-border bg-muted text-muted-foreground',
    obsolete: 'border-border bg-muted text-foreground',
};

interface PendingDecision {
    item: ApprovalItem;
    decision: ApprovalDecision;
}

/** La lista de una pestaña: 20 filas por página pedidas al servidor (`list_approvals` con `limit`/`offset`). */
export const ApprovalsList = ({ category, status }: { category: ApprovalCategory; status: ApprovalStatusFilter }) => {
    const [page, setPage] = useState(1);
    const query = useApprovalList({ category, status, page });
    const decide = useDecideApproval();
    const [selected, setSelected] = useState<PendingDecision | null>(null);
    const [decisionError, setDecisionError] = useState<string | null>(null);

    const items = query.data?.items ?? [];
    const total = query.data?.total ?? 0;
    const pageState = buildApprovalsPageState(total, page, items.length);

    // Si se decidió la última fila de una página que ya no existe, volvemos a la última que sí.
    useEffect(() => {
        if (!query.isFetching && items.length === 0 && total > 0 && page > pageState.pageCount) setPage(pageState.pageCount);
    }, [query.isFetching, items.length, total, page, pageState.pageCount]);

    const confirm = (reason: string) => {
        if (!selected) return;
        setDecisionError(null);
        decide.mutate(
            { requestId: selected.item.id, decision: selected.decision, reason: reason || undefined },
            {
                onSuccess: (result) => {
                    if (result.status === 'obsolete') toast.warning(`Ya no aplica: ${result.reason}`);
                    else if (result.status === 'approved') {
                        toast.success('Solicitud aprobada.');
                        // The server sends an approved sale to Meta when it is approved; here we only report what happened.
                        showToastNotice(describeMetaSaleOutcome(result.metaSale));
                        showToastNotice(describeLeadNoticeOutcome(result.emailNotice));
                    }
                    else toast.success('Solicitud rechazada.');
                    setSelected(null);
                },
                onError: (error) => setDecisionError(error instanceof Error ? error.message : 'No se pudo decidir la solicitud.'),
            },
        );
    };

    if (query.isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 rounded-xl border bg-card py-12 text-sm text-muted-foreground" role="status">
                <Loader2 className="h-4 w-4 animate-spin" /> Cargando solicitudes…
            </div>
        );
    }
    if (query.isError) {
        return (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 py-10 text-center text-sm" role="alert">
                <AlertCircle className="h-5 w-5 text-destructive" />
                <p>{query.error instanceof Error ? query.error.message : 'No se pudieron leer las solicitudes.'}</p>
                <Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>Reintentar</Button>
            </div>
        );
    }
    if (total === 0) {
        return (
            <div className="rounded-xl border border-dashed bg-card px-6 py-12 text-center text-sm text-muted-foreground">
                {status === 'all'
                    ? 'Todavía no hay solicitudes de este tipo.'
                    : `No hay solicitudes pendientes en ${approvalCategoryLabel(category)}.`}
            </div>
        );
    }

    return (
        <>
            <div className="overflow-hidden rounded-xl border bg-card">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Lead</TableHead>
                            <TableHead>Quién pide</TableHead>
                            <TableHead>Qué pide</TableHead>
                            <TableHead>Fecha</TableHead>
                            <TableHead className="text-right">Decisión</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {items.map((item) => {
                            const href = approvalConversationHref(item.category, item.conversationId);
                            return (
                                <TableRow key={item.id}>
                                    <TableCell className="align-top">
                                        <p className="font-medium">{approvalLeadTitle(item)}</p>
                                        {item.leadName && item.leadContact ? (
                                            <p className="text-xs text-muted-foreground">{item.leadContact}</p>
                                        ) : null}
                                        {href ? (
                                            <Link to={href} className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                                                <ExternalLink className="h-3 w-3" /> Ver conversación
                                            </Link>
                                        ) : null}
                                    </TableCell>
                                    <TableCell className="align-top">{item.requesterName ?? 'Un asesor'}</TableCell>
                                    <TableCell className="max-w-sm align-top">
                                        <p>{describeApprovalRequest(item)}</p>
                                        {item.bulk && item.bulk.rows.length > 0 ? (
                                            <details className="mt-1 text-xs text-muted-foreground">
                                                <summary className="cursor-pointer font-medium text-foreground">Ver las filas</summary>
                                                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                                                    {item.bulk.rows.map((row, index) => <li key={index}>{describeBulkRow(row)}</li>)}
                                                </ul>
                                                {item.bulk.rowCount > item.bulk.rows.length ? (
                                                    <p className="mt-1">… y {item.bulk.rowCount - item.bulk.rows.length} más.</p>
                                                ) : null}
                                            </details>
                                        ) : null}
                                        {describeBulkResult(item) ? (
                                            <div className="mt-1 text-xs text-muted-foreground">
                                                <p className="font-medium text-foreground">Resultado: {describeBulkResult(item)}</p>
                                                {describeBulkProblems(item).lines.length ? (
                                                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                                                        {describeBulkProblems(item).lines.map((line) => <li key={line}>{line}</li>)}
                                                        {describeBulkProblems(item).hidden > 0 ? <li>… y {describeBulkProblems(item).hidden} más.</li> : null}
                                                    </ul>
                                                ) : null}
                                            </div>
                                        ) : null}
                                        {item.detail.note ? (
                                            <p className="mt-1 text-xs text-muted-foreground">Nota: «{item.detail.note}»</p>
                                        ) : null}
                                    </TableCell>
                                    <TableCell className="whitespace-nowrap align-top text-xs text-muted-foreground">
                                        {formatDate(item.createdAt)}
                                    </TableCell>
                                    <TableCell className="align-top text-right">
                                        {item.status === 'pending' ? (
                                            <div className="flex justify-end gap-2">
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    onClick={() => { setDecisionError(null); setSelected({ item, decision: 'approve' }); }}
                                                >
                                                    <CheckCircle2 className="mr-1 h-4 w-4" /> Aprobar
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => { setDecisionError(null); setSelected({ item, decision: 'reject' }); }}
                                                >
                                                    <XCircle className="mr-1 h-4 w-4" /> Rechazar
                                                </Button>
                                            </div>
                                        ) : (
                                            <div className="space-y-1 text-right text-xs">
                                                <Badge variant="outline" className={STATUS_CLASS[item.status]}>{approvalStatusLabel(item.status)}</Badge>
                                                {item.decidedByName ? <p className="text-muted-foreground">{item.decidedByName} · {formatDate(item.decidedAt)}</p> : null}
                                                {item.decisionReason ? (
                                                    <p className="text-muted-foreground">
                                                        {item.status === 'obsolete' ? 'Motivo: ' : 'Nota: '}{item.decisionReason}
                                                    </p>
                                                ) : null}
                                            </div>
                                        )}
                                    </TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
                <TablePaginationControls pageState={pageState} onPageChange={setPage} />
            </div>
            {selected ? (
                <DecideApprovalDialog
                    key={`${selected.item.id}:${selected.decision}`}
                    open
                    decision={selected.decision}
                    summary={describeApprovalRequest(selected.item)}
                    leadTitle={approvalLeadTitle(selected.item)}
                    busy={decide.isPending}
                    error={decisionError}
                    onConfirm={confirm}
                    onOpenChange={(open) => { if (!open) setSelected(null); }}
                />
            ) : null}
        </>
    );
};
