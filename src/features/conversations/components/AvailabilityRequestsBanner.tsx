import { UserMinus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { usePendingAvailabilityRequests } from '@/hooks/useLeadAvailabilityRequests';
import { APPROVALS_PATH } from '@/features/approvals/model/approvalsModel';

/**
 * Aviso de que hay asesores que pidieron dejar de recibir leads. Solo para quien administra el negocio.
 * La solicitud se decide en un solo lugar, Aprobaciones → Disponibilidad (fase 8 de
 * `docs/operacion/BANDEJAS_Y_APROBACIONES.md`): aquí solo se avisa y se lleva a esa pestaña.
 */
export const AvailabilityRequestsBanner = ({ enabled }: { enabled: boolean }) => {
    const { requests } = usePendingAvailabilityRequests(enabled);
    if (!enabled || requests.length === 0) return null;

    return (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <p className="flex items-center gap-2 font-semibold">
                <UserMinus className="h-4 w-4" />
                {requests.length === 1 ? '1 asesor pidió dejar de recibir leads' : `${requests.length} asesores pidieron dejar de recibir leads`}
            </p>
            <Button asChild size="sm" variant="outline" className="h-8 bg-background">
                <Link to={`${APPROVALS_PATH}?tab=disponibilidad`}>Revisar en Aprobaciones</Link>
            </Button>
        </div>
    );
};
