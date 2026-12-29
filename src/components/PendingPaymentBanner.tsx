import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CalendarClock } from 'lucide-react';
import { useAuth } from '@/context/useAuth';
import { canManageOrganization } from '@/domain/auth/permissions';
import { paymentsOnboardingClient } from '@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient';
import { pendingPaymentBanner } from '@/features/billing/model/monthlyPaymentNotices';

const TONE_CLASSES = {
    info: 'border-[#DFDDED] bg-[#F5F5F8] text-[#071D4F]',
    warning: 'border-amber-200 bg-amber-50 text-amber-900',
    danger: 'border-red-200 bg-red-50 text-red-900',
} as const;

/**
 * Aviso arriba de toda la app cuando hay una mensualidad por pagar: hasta cuándo y con qué. Solo lo ven quienes pagan
 * (propietario y administrador del negocio, `canManageOrganization`); el resto del equipo nunca ve un botón de pago
 * (CLAUDE.md, «Quien no paga… nunca ve un botón de pago»). Comparte la consulta con Facturación.
 * Vive en `components/` porque compone dos módulos (el texto de `billing` y el cliente de `payments-onboarding`), y un
 * módulo de `features/` no importa otro.
 */
export const PendingPaymentBanner = () => {
    const { role } = useAuth();
    const canManage = canManageOrganization(role);
    const query = useQuery({
        queryKey: ['my-billing-periods'],
        queryFn: () => paymentsOnboardingClient.listMyBillingPeriods(),
        enabled: canManage,
        staleTime: 60_000,
    });

    if (!canManage || !query.data) return null;
    // El estado real de la suscripción viene con los períodos (también al entrar como administrador, donde el de
    // AuthContext es el del administrador): con él, el aviso nunca promete que el servicio «sigue activo» si ya se suspendió.
    // Los cobros únicos (la segunda cuota del onboarding) también impiden reactivar: el aviso los nombra.
    const banner = pendingPaymentBanner(query.data.periods, query.data.paymentPolicy, new Date(), query.data.subscription?.status, {
        charges: query.data.oneTimeCharges,
    });
    if (!banner) return null;

    return (
        <div className={`flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2 text-sm sm:px-6 ${TONE_CLASSES[banner.tone]}`} role={banner.tone === 'danger' ? 'alert' : 'status'}>
            <span className="flex items-center gap-2 font-medium">
                <CalendarClock className="h-4 w-4 shrink-0" />
                {banner.text}
            </span>
            <Link to="/ajustes/facturacion?modulo=pagos" className="whitespace-nowrap text-sm font-semibold underline underline-offset-2">
                {banner.action}
            </Link>
        </div>
    );
};

export default PendingPaymentBanner;
