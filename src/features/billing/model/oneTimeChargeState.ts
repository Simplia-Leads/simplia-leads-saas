import type { OneTimeChargeDisplayState } from '@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient';

const LABELS: Record<OneTimeChargeDisplayState, string> = {
    pending: 'Pendiente',
    in_review: 'En revisión',
    paid: 'Pagada',
    overdue: 'Vencida',
    void: 'Anulada',
};

export const chargeStateLabel = (state: OneTimeChargeDisplayState | string): string =>
    LABELS[state as OneTimeChargeDisplayState] ?? String(state);

export const chargeStateTone = (state: OneTimeChargeDisplayState | string): 'default' | 'secondary' | 'outline' | 'destructive' => {
    if (state === 'paid') return 'secondary';
    if (state === 'overdue') return 'destructive';
    if (state === 'void') return 'outline';
    return 'default';
};

/** Un cobro se puede pagar mientras no esté pagado ni anulado (en revisión también: el bloque explica la espera). */
export const isChargePayable = (charge: { status: string }): boolean => charge.status === 'pending' || charge.status === 'in_review';
