import { Loader2, UserMinus } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { RedistributeLeadsDialog } from '@/shared/ui/lead-redistribution/RedistributeLeadsDialog';
import { useLeadRedistribution, usePendingAvailabilityRequests } from '@/hooks/useLeadAvailabilityRequests';
import { APPROVALS_QUERY_KEY } from '@/hooks/useApprovals';
import type { ApprovalStatusFilter } from '../model/approvalsModel';

const dateFormat = new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeStyle: 'short' });

/**
 * Pestaña «Disponibilidad»: los asesores que piden dejar de recibir leads. **No pasa por `decide_approval`**: aprobar
 * exige repartir sus «Leads por atender», así que se usa el mismo reparto de siempre (`RedistributeLeadsDialog` y
 * `lead-availability-api`). Desde el 2026-12-15 el aviso vive aquí y en el contador de la barra lateral; ya no hay correo.
 * Es una lista corta por naturaleza (una solicitud abierta por asesor), por eso no se pagina.
 */
export const AvailabilityApprovalsPanel = ({ status }: { status: ApprovalStatusFilter }) => {
    const queryClient = useQueryClient();
    const { requests, loading } = usePendingAvailabilityRequests(true);
    const redistribution = useLeadRedistribution(({ moved, approved }) => {
        toast.success(approved
            ? moved > 0 ? `Solicitud aprobada: ${moved} ${moved === 1 ? 'lead pasó' : 'leads pasaron'} a otros asesores.` : 'Solicitud aprobada.'
            : 'Solicitud no aprobada: el asesor sigue disponible.');
        void queryClient.invalidateQueries({ queryKey: [APPROVALS_QUERY_KEY] });
    });

    if (loading) {
        return (
            <div className="flex items-center justify-center gap-2 rounded-xl border bg-card py-12 text-sm text-muted-foreground" role="status">
                <Loader2 className="h-4 w-4 animate-spin" /> Cargando solicitudes…
            </div>
        );
    }
    if (requests.length === 0) {
        return (
            <div className="space-y-2 rounded-xl border border-dashed bg-card px-6 py-12 text-center text-sm text-muted-foreground">
                <p>No hay solicitudes pendientes en Disponibilidad.</p>
                {status === 'all' ? (
                    <p className="text-xs">Las ya resueltas quedan en Ajustes → Actividad, con quién las decidió.</p>
                ) : null}
            </div>
        );
    }

    return (
        <>
            <div className="overflow-hidden rounded-xl border bg-card">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Asesor</TableHead>
                            <TableHead>Qué pide</TableHead>
                            <TableHead>Leads por atender</TableHead>
                            <TableHead>Fecha</TableHead>
                            <TableHead className="text-right">Decisión</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {requests.map((request) => (
                            <TableRow key={request.id}>
                                <TableCell className="align-top font-medium">{request.name}</TableCell>
                                <TableCell className="max-w-sm align-top">
                                    <p className="flex items-center gap-1"><UserMinus className="h-4 w-4 shrink-0 text-amber-700" /> Quiere dejar de recibir leads.</p>
                                    {request.note ? <p className="mt-1 text-xs text-muted-foreground">Motivo: «{request.note}»</p> : null}
                                </TableCell>
                                <TableCell className="align-top">{request.pendingLeads}</TableCell>
                                <TableCell className="whitespace-nowrap align-top text-xs text-muted-foreground">
                                    {dateFormat.format(new Date(request.requestedAt))}
                                </TableCell>
                                <TableCell className="align-top text-right">
                                    <Button
                                        type="button"
                                        size="sm"
                                        onClick={() => void redistribution.openFor({ requestId: request.id, note: request.note })}
                                    >
                                        Revisar y repartir
                                    </Button>
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </div>
            <RedistributeLeadsDialog {...redistribution.dialogProps} />
        </>
    );
};
