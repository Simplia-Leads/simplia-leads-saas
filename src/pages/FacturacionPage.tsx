import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CalendarClock, ShieldAlert } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/useAuth';
import { BillingProfileForm } from '@/features/billing/ui/BillingProfileForm';
import { PlanUsageSection } from '@/features/billing/ui/PlanUsageSection';
import { QualifiedLeadsEvidenceSection } from '@/features/billing/ui/QualifiedLeadsEvidenceSection';
import { BillingPeriodsSection } from '@/features/billing/ui/BillingPeriodsSection';
import { MonthlyPaymentGuide } from '@/features/billing/ui/MonthlyPaymentGuide';
import { periodDeadline } from '@/features/billing/model/monthlyPaymentNotices';
import { DEFAULT_MONTHLY_PAYMENT_POLICY } from '@/domain/billing/monthlyPaymentSchedule';
import { PendingChargesSection } from '@/features/billing/ui/PendingChargesSection';
import { memberCardReturnMessage } from '@/features/billing/model/memberPaymentNotice';
import { keepsCardReturnForRetry } from '@/features/payments-onboarding/model/payphoneCajitaStorage';
import { InvoicesSection } from '@/features/billing/ui/InvoicesSection';
import { PageHeader } from '@/shared/ui/brand';
import { SectionModuleContent, SectionModules } from '@/shared/ui/navigation/SectionModules';
import { useModuleParam } from '@/shared/navigation/useModuleParam';
import {
    BILLING_MODULES,
    billingPreferredModule,
    isPaymentReturnSearch,
    moduleIds,
    openChargesCount,
    payableItemsCount,
} from '@/features/settings/model/settingsModules';
import { money, fmtDate } from '@/features/billing/ui/billingFormat';
import {
    paymentsOnboardingClient,
    type MyBillingPeriod,
    type MyOneTimeCharge,
} from '@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient';
import {
    isStoredMemberCajita,
    pendingMemberCajitaReports,
    runMemberCajitaConfirm,
} from '@/features/payments-onboarding/infrastructure/payphoneCajitaReturn';

const EMPTY_BILLING_PERIODS: MyBillingPeriod[] = [];
const EMPTY_CHARGES: MyOneTimeCharge[] = [];

/**
 * Composition root for /ajustes/facturacion. Split 2026-08-06 (was a single
 * 434-line file) into PlanUsageSection ("Tu plan y consumo"),
 * BillingPeriodsSection ("Pagos e historial") and the new InvoicesSection
 * (WS3 — comprobantes de cobro / facturas) — see
 * docs/billing/FACTURACION_AL_CLIENTE.md. All three read from the same
 * ['my-billing-periods'] query; only the invoice list has its own query key.
 *
 * Módulos (2026-12-28): «Plan y consumo», «Pagos», «Facturas» y «Datos de facturación», uno a la vez (`?modulo=`).
 * Lo que confirma un pago con tarjeta y el resumen de lo pendiente quedan arriba de los módulos, a la vista siempre;
 * los módulos están siempre montados (`SectionModuleContent`), así que el regreso de PayPhone se confirma aunque se
 * esté mirando otro. Abre en «Pagos» si hay algo que pagar o se vuelve de pagar.
 */
const FacturacionPage = () => {
    const { organizationId } = useAuth();
    const queryClient = useQueryClient();
    const periodsQuery = useQuery({
        queryKey: ['my-billing-periods'],
        queryFn: () => paymentsOnboardingClient.listMyBillingPeriods(),
    });
    const bank = (periodsQuery.data?.bankAccount ?? null) as Record<string, unknown> | null;
    const periods = periodsQuery.data?.periods ?? EMPTY_BILLING_PERIODS;
    const subscription = periodsQuery.data?.subscription ?? null;
    const estimate = periodsQuery.data?.currentEstimate ?? null;
    const paymentPolicy = periodsQuery.data?.paymentPolicy ?? DEFAULT_MONTHLY_PAYMENT_POLICY;
    const paymentMethods = periodsQuery.data?.paymentMethods ?? {
        manualBank: true,
        payphoneSingle: false,
        payphoneTokenized: false,
        payphoneBox: false,
    };
    const charges = periodsQuery.data?.oneTimeCharges ?? EMPTY_CHARGES;
    // Se lee al abrir, antes de que el retorno de PayPhone limpie la dirección: ese regreso abre en «Pagos».
    const [returningFromPayment] = useState(
        () => isPaymentReturnSearch(window.location.search) || pendingMemberCajitaReports().length > 0,
    );

    // Retorno de la Cajita de PayPhone: PayPhone vuelve aquí con ?id=&clientTransactionId=. Solo se confirma si este
    // navegador preparó ese pago (la entrada guardada), y se limpia la dirección para no repetirlo al recargar. Si el
    // registro falla, la respuesta de PayPhone queda guardada en la pestaña: al volver a Facturación se reintenta sola,
    // y mientras tanto la pantalla ofrece «Reintentar» (el cobro a la tarjeta ya pudo hacerse).
    const returnStartedRef = useRef(false);
    const [cardReportToRetry, setCardReportToRetry] = useState<{
        input: { id: string; clientTransactionId: string };
        reason: 'failed' | 'undetermined';
    } | null>(null);
    const confirmCardMutation = useMutation({
        mutationFn: (input: { id: string; clientTransactionId: string }) => runMemberCajitaConfirm(input),
        onSuccess: ({ paymentStatus }, input) => {
            // «undetermined»: nadie supo si PayPhone cobró; el retorno quedó guardado y se ofrece reintentar.
            setCardReportToRetry(keepsCardReturnForRetry(paymentStatus) ? { input, reason: 'undetermined' } : null);
            const message = memberCardReturnMessage(paymentStatus);
            if (message.kind === 'success') toast.success(message.text);
            else if (message.kind === 'error') toast.error(message.text);
            else toast.info(message.text);
        },
        onError: (error, input) => {
            setCardReportToRetry({ input, reason: 'failed' });
            toast.error(error instanceof Error ? error.message : 'No pudimos registrar tu pago con tarjeta.');
        },
        onSettled: () => {
            void queryClient.invalidateQueries({ queryKey: ['my-billing-periods'] });
            void queryClient.invalidateQueries({ queryKey: ['my-invoices'] });
        },
    });
    useEffect(() => {
        if (returnStartedRef.current) return;
        const params = new URLSearchParams(window.location.search);
        const id = params.get('id') ?? '';
        const clientTransactionId = params.get('clientTransactionId') ?? '';
        if (id && clientTransactionId && isStoredMemberCajita(clientTransactionId)) {
            returnStartedRef.current = true;
            window.history.replaceState({}, '', window.location.pathname);
            confirmCardMutation.mutate({ id, clientTransactionId });
            return;
        }
        // Un pago con tarjeta que volvió de PayPhone y no se pudo registrar antes: la dirección ya no trae sus datos,
        // pero la respuesta quedó guardada en la pestaña.
        const pending = pendingMemberCajitaReports()[0];
        if (pending) {
            returnStartedRef.current = true;
            confirmCardMutation.mutate(pending);
        }
        // Se dispara una sola vez con los parámetros de retorno.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const outstandingTotal = useMemo(
        () => periods.filter((period) => period.payment_status === 'pending').reduce((sum, period) => sum + Number(period.total_amount_usd), 0),
        [periods],
    );
    // La mensualidad pendiente más antigua manda: su plazo es el que suspende el servicio.
    const oldestPending = useMemo(
        () => [...periods]
            .filter((period) => period.payment_status === 'pending')
            .sort((a, b) => new Date(a.period_end).getTime() - new Date(b.period_end).getTime())[0] ?? null,
        [periods],
    );
    const oldestDeadline = oldestPending
        ? periodDeadline(oldestPending, paymentPolicy, new Date(), subscription?.status, { periods, charges })
        : null;

    const [activeModule, setActiveModule] = useModuleParam(
        moduleIds(BILLING_MODULES),
        billingPreferredModule({
            outstandingTotal,
            openCharges: openChargesCount(charges),
            subscriptionStatus: subscription?.status,
            returningFromPayment,
        }),
    );
    const payableCount = payableItemsCount({ periods, charges });
    const modules = BILLING_MODULES.map((module) => (module.id === 'pagos' ? { ...module, badge: payableCount } : module));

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
            {confirmCardMutation.isPending && (
                <Alert className="border-primary/30 bg-primary/5">
                    <AlertTitle>Confirmando tu pago con tarjeta…</AlertTitle>
                    <AlertDescription>No cierres esta ventana. En un momento verás el resultado.</AlertDescription>
                </Alert>
            )}
            {cardReportToRetry && !confirmCardMutation.isPending && (
                <Alert variant="destructive" role="alert">
                    <AlertTitle>
                        {cardReportToRetry.reason === 'undetermined'
                            ? 'Todavía no sabemos si PayPhone cobró tu tarjeta'
                            : 'No pudimos registrar tu pago con tarjeta'}
                    </AlertTitle>
                    <AlertDescription className="space-y-3">
                        <p>
                            {cardReportToRetry.reason === 'undetermined'
                                ? 'No vuelvas a pagar. Reintenta en unos minutos; si te cobraron, Simplia lo verifica con el número de transacción y te avisa por correo.'
                                : 'PayPhone ya respondió, así que no vuelvas a pagar. Reintenta el registro; si sigue fallando, escríbenos desde Ayuda con la hora del pago.'}
                        </p>
                        <Button type="button" size="sm" variant="outline" onClick={() => confirmCardMutation.mutate(cardReportToRetry.input)}>
                            Reintentar el registro del pago
                        </Button>
                    </AlertDescription>
                </Alert>
            )}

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
                            ? <>Saldo pendiente: {money.format(outstandingTotal)}.{oldestDeadline ? ` ${oldestDeadline.title}` : ''} <button type="button" onClick={() => setActiveModule('pagos')} className="font-semibold underline underline-offset-2">Ir a pagar</button></>
                            : estimate
                                ? `Próxima renovación: ${fmtDate(estimate.next_renewal_at)}. El desglose está en «Plan y consumo».`
                                : 'Tu suscripción está al día.'}
                    </AlertDescription>
                </Alert>
            )}

            <SectionModules
                ariaLabel="Facturación"
                modules={modules}
                value={activeModule}
                onValueChange={setActiveModule}
            >
                <SectionModuleContent value="plan" className="space-y-8">
                    <PlanUsageSection subscription={subscription} estimate={estimate} paymentPolicy={paymentPolicy} />

                    <QualifiedLeadsEvidenceSection
                        organizationId={organizationId}
                        periodStart={subscription?.current_period_start ?? null}
                        periodEnd={estimate?.next_renewal_at ?? null}
                    />
                </SectionModuleContent>

                <SectionModuleContent value="pagos" className="space-y-8">
                    <PendingChargesSection charges={charges} bank={bank} paymentMethods={paymentMethods} />

                    <MonthlyPaymentGuide
                        policy={paymentPolicy}
                        pendingPeriodEnd={oldestPending?.period_end ?? null}
                        nextRenewalAt={estimate?.next_renewal_at ?? subscription?.next_renewal_at ?? null}
                    />

                    <BillingPeriodsSection
                        periods={periods}
                        charges={charges}
                        bank={bank}
                        subscriptionStatus={subscription?.status}
                        paymentMethods={paymentMethods}
                        paymentPolicy={paymentPolicy}
                        isLoading={periodsQuery.isLoading}
                        error={periodsQuery.isError ? (periodsQuery.error as Error) : null}
                    />
                </SectionModuleContent>

                <SectionModuleContent value="facturas">
                    <InvoicesSection />
                </SectionModuleContent>

                <SectionModuleContent value="datos">
                    <section className="space-y-4">
                        <div>
                            <h2 className="font-display text-2xl font-bold text-[#071D4F]">Datos de facturación</h2>
                            <p className="mt-1 text-sm text-muted-foreground">Mantén actualizada la información que Simplia utilizará en tus próximos documentos.</p>
                        </div>
                        <div className="brand-surface p-5 sm:p-6">
                            <BillingProfileForm />
                        </div>
                    </section>
                </SectionModuleContent>
            </SectionModules>
        </div>
    );
};

export default FacturacionPage;
