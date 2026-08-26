import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, ShieldAlert } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { useAuth } from '@/context/useAuth';
import { BillingProfileForm } from '@/features/billing/ui/BillingProfileForm';
import { PlanUsageSection } from '@/features/billing/ui/PlanUsageSection';
import { QualifiedLeadsEvidenceSection } from '@/features/billing/ui/QualifiedLeadsEvidenceSection';
import { BillingPeriodsSection } from '@/features/billing/ui/BillingPeriodsSection';
import { InvoicesSection } from '@/features/billing/ui/InvoicesSection';
import { PageHeader } from '@/shared/ui/brand';
import { money, fmtDate } from '@/features/billing/ui/billingFormat';
import {
    paymentsOnboardingClient,
    type MyBillingPeriod,
} from '@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient';

const EMPTY_BILLING_PERIODS: MyBillingPeriod[] = [];

/**
 * Composition root for /ajustes/facturacion. Split 2026-08-06 (was a single
 * 434-line file) into PlanUsageSection ("Tu plan y consumo"),
 * BillingPeriodsSection ("Pagos e historial") and the new InvoicesSection
 * (WS3 — comprobantes de cobro / facturas) — see
 * docs/billing/FACTURACION_AL_CLIENTE.md. All three read from the same
 * ['my-billing-periods'] query; only the invoice list has its own query key.
 */
const FacturacionPage = () => {
    const { organizationId } = useAuth();
    const periodsQuery = useQuery({
        queryKey: ['my-billing-periods'],
        queryFn: () => paymentsOnboardingClient.listMyBillingPeriods(),
    });
    const bank = (periodsQuery.data?.bankAccount ?? null) as Record<string, unknown> | null;
    const periods = periodsQuery.data?.periods ?? EMPTY_BILLING_PERIODS;
    const subscription = periodsQuery.data?.subscription ?? null;
    const estimate = periodsQuery.data?.currentEstimate ?? null;
    const paymentMethods = periodsQuery.data?.paymentMethods ?? {
        manualBank: true,
        payphoneSingle: false,
        payphoneTokenized: false,
    };

    const outstandingTotal = useMemo(
        () => periods.filter((period) => period.payment_status === 'pending').reduce((sum, period) => sum + Number(period.total_amount_usd), 0),
        [periods],
    );

    const subscriptionTone = subscription?.status === 'suspended'
        ? 'destructive'
        : subscription?.status === 'past_due'
            ? 'default'
            : null;

    return (
        <div className="mx-auto max-w-5xl space-y-8">
            <PageHeader
                eyebrow="Suscripción"
                title="Facturación"
                description="Consulta tu plan, consumo, documentos y pagos; actualiza los datos que aparecerán en futuras facturas."
            />
            {(subscriptionTone || estimate) && (
                <Alert variant={subscriptionTone === 'destructive' ? 'destructive' : 'default'} className="border-amber-200 bg-amber-50/70 text-foreground">
                    {subscription?.status === 'suspended'
                        ? <ShieldAlert className="h-4 w-4" />
                        : <CalendarClock className="h-4 w-4" />}
                    <AlertTitle>
                        {subscription?.status === 'suspended'
                            ? 'Servicio suspendido por pago pendiente'
                            : subscription?.status === 'past_due'
                                ? 'Tu cuenta tiene un pago pendiente'
                                : 'Próxima facturación'}
                    </AlertTitle>
                    <AlertDescription>
                        {outstandingTotal > 0
                            ? `Saldo pendiente: ${money.format(outstandingTotal)}. Facturación y Ayuda permanecen disponibles para regularizarlo.`
                            : estimate
                                ? `Próxima renovación: ${fmtDate(estimate.next_renewal_at)}. Revisa el desglose completo más abajo.`
                                : 'Tu suscripción está al día.'}
                    </AlertDescription>
                </Alert>
            )}

            <PlanUsageSection subscription={subscription} estimate={estimate} />

            <QualifiedLeadsEvidenceSection
                organizationId={organizationId}
                periodStart={subscription?.current_period_start ?? null}
                periodEnd={estimate?.next_renewal_at ?? null}
            />

            <section className="space-y-4">
                <div>
                    <h2 className="font-display text-2xl font-bold text-[#071D4F]">Datos de facturación</h2>
                    <p className="mt-1 text-sm text-muted-foreground">Mantén actualizada la información que Simplia utilizará en tus próximos documentos.</p>
                </div>
                <div className="brand-surface p-5 sm:p-6">
                    <BillingProfileForm />
                </div>
            </section>

            <InvoicesSection />

            <BillingPeriodsSection
                periods={periods}
                bank={bank}
                subscriptionStatus={subscription?.status}
                paymentMethods={paymentMethods}
                isLoading={periodsQuery.isLoading}
                error={periodsQuery.isError ? (periodsQuery.error as Error) : null}
            />
        </div>
    );
};

export default FacturacionPage;
