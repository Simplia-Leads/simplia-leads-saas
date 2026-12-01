import { UserMinus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { RedistributeLeadsDialog } from '@/shared/ui/lead-redistribution/RedistributeLeadsDialog';
import { useLeadRedistribution, usePendingAvailabilityRequests } from '@/hooks/useLeadAvailabilityRequests';

/**
 * Solicitudes de asesores que quieren dejar de recibir leads (decisión del dueño, 2026-12-01). Solo para quien
 * administra el negocio. «Revisar» abre el reparto de sus «Leads por atender»; al aprobar, el asesor queda Ausente.
 */
export const AvailabilityRequestsBanner = ({ enabled, onChanged }: { enabled: boolean; onChanged: () => void }) => {
    const { requests } = usePendingAvailabilityRequests(enabled);
    const redistribution = useLeadRedistribution(({ moved, approved }) => {
        toast.success(approved
            ? moved > 0 ? `Solicitud aprobada: ${moved} ${moved === 1 ? 'lead pasó' : 'leads pasaron'} a otros asesores.` : 'Solicitud aprobada.'
            : 'Solicitud no aprobada: el asesor sigue disponible.');
        onChanged();
    });
    if (!enabled || requests.length === 0) return null;

    return (
        <>
            <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                <p className="flex items-center gap-2 font-semibold">
                    <UserMinus className="h-4 w-4" />
                    {requests.length === 1 ? '1 asesor pidió dejar de recibir leads' : `${requests.length} asesores pidieron dejar de recibir leads`}
                </p>
                <ul className="space-y-1">
                    {requests.map((request) => (
                        <li key={request.id} className="flex flex-wrap items-center justify-between gap-2">
                            <span>
                                <span className="font-medium">{request.name}</span>
                                {' · '}
                                {request.pendingLeads} {request.pendingLeads === 1 ? 'lead por atender' : 'leads por atender'}
                                {request.note ? <span className="text-amber-800"> · «{request.note}»</span> : null}
                            </span>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 bg-background"
                                onClick={() => void redistribution.openFor({ requestId: request.id, note: request.note })}
                            >
                                Revisar
                            </Button>
                        </li>
                    ))}
                </ul>
            </div>
            <RedistributeLeadsDialog {...redistribution.dialogProps} />
        </>
    );
};
