import { useEffect, useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CalendarClock, CheckCircle2, CreditCard, FileText, Loader2, Mail } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
    paymentsOnboardingClient,
    type MyBillingOverview,
    type MyBillingPeriod,
    type MyOneTimeCharge,
} from '@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient';
import type { MonthlyPaymentPolicy } from '@/domain/billing/monthlyPaymentSchedule';
import { billingNoticeTimeline, periodDeadline, type BillingNoticeTone, type DeadlineMessage } from '../model/monthlyPaymentNotices';
import { fmtDate, fmtDateTime, money } from './billingFormat';
import { BankTransferDetails } from './BankTransferDetails';
import { MemberPaymentBlock } from './MemberPaymentBlock';
import { ALREADY_PAID_CARD_MESSAGE, blocksNewCardPayment } from '../model/memberPaymentNotice';

const STATUS_LABELS: Record<string, string> = { pending: 'Pendiente', paid: 'Pagado', waived: 'Sin costo' };
const STATUS_VARIANTS: Record<string, 'default' | 'secondary' | 'outline'> = { pending: 'default', paid: 'secondary', waived: 'outline' };
const NOTICE_TONE_CLASSES: Record<BillingNoticeTone, string> = {
    sent: 'text-emerald-700',
    scheduled: 'text-muted-foreground',
    failed: 'text-destructive',
    skipped: 'text-muted-foreground',
};
const DEADLINE_CLASSES: Record<DeadlineMessage['tone'], string> = {
    info: 'border-[#DFDDED] bg-[#F5F5F8] text-[#071D4F]',
    warning: 'border-amber-200 bg-amber-50 text-amber-900',
    danger: 'border-red-200 bg-red-50 text-red-900',
};

const nextActionLabel = (period: MyBillingPeriod) => {
    if (period.payment_status !== 'pending') return 'Sin acciones pendientes.';
    // El plazo de cada pausa lo dice el recuadro de `periodDeadline`, con fecha y hora exactas (nunca un plazo relativo).
    if (period.activeHold?.hold_type === 'proof_pending') return 'Próxima acción: Simplia revisará tu pago.';
    // Se responde cargando un comprobante aquí, nunca contestando el correo: nadie lee esa casilla.
    if (period.activeHold?.hold_type === 'requires_information') return 'Próxima acción: carga un nuevo comprobante con lo que te pedimos por correo.';
    if (period.activeHold?.hold_type === 'rejected_correction') {
        return period.activeHold?.cardPayment
            ? 'Próxima acción: vuelve a pagar, con tarjeta o por transferencia.'
            : 'Próxima acción: carga el comprobante corregido.';
    }
    // Si pagarla reactiva el servicio (o qué más falta pagar) lo dice el recuadro de `periodDeadline`.
    return 'Próxima acción: paga con tarjeta, o transfiere y adjunta el comprobante.';
};

export const BillingPeriodsSection = ({ periods, charges, bank, subscriptionStatus, paymentMethods, paymentPolicy, isLoading, error }: {
    periods: MyBillingPeriod[];
    /** Los cobros únicos del negocio: una cuota vencida también impide reactivar al pagar una mensualidad. */
    charges: MyOneTimeCharge[];
    bank: Record<string, unknown> | null;
    subscriptionStatus?: string;
    paymentMethods: MyBillingOverview['paymentMethods'];
    paymentPolicy: MonthlyPaymentPolicy;
    isLoading: boolean;
    error: Error | null;
}) => {
    const queryClient = useQueryClient();

    const payphoneMutation = useMutation({
        mutationFn: (period: MyBillingPeriod) => paymentsOnboardingClient.prepareRecurringPayphonePayment(period.id),
        onSuccess: ({ redirectUrl }) => {
            window.location.assign(redirectUrl);
        },
        onError: (mutationError) => toast.error(mutationError instanceof Error ? mutationError.message : 'No se pudo iniciar PayPhone.'),
    });

    const confirmPayphoneMutation = useMutation({
        mutationFn: (input: { id: string; clientTransactionId: string }) =>
            paymentsOnboardingClient.confirmRecurringPayphonePayment(input),
        onSuccess: ({ paymentStatus }) => {
            if (paymentStatus === 'approved') toast.success('Pago PayPhone confirmado y conciliado.');
            // Otro pago saldó la mensualidad antes: nunca invitar a pagar de nuevo.
            else if (paymentStatus === 'already_paid') toast.info(ALREADY_PAID_CARD_MESSAGE);
            else toast.error('PayPhone no confirmó el pago. Puedes intentar de nuevo o pagar por transferencia.');
            window.history.replaceState({}, '', '/ajustes/facturacion');
            queryClient.invalidateQueries({ queryKey: ['my-billing-periods'] });
        },
        onError: (mutationError) => {
            toast.error(mutationError instanceof Error ? mutationError.message : 'No se pudo confirmar PayPhone.');
            window.history.replaceState({}, '', '/ajustes/facturacion');
        },
    });

    // El botón de redirección de PayPhone queda solo donde la Cajita con sesión no está encendida.
    const redirectCardEnabled = paymentMethods.payphoneSingle && !paymentMethods.payphoneBox;

    // Su retorno, en cambio, se confirma siempre: un pago iniciado antes de encender la Cajita vuelve con
    // `payphone_return=1` y no tiene otro camino (Codex, PR #167). La Cajita de miembros vuelve sin ese parámetro y la
    // confirma FacturacionPage. Una sola vez por carga, aunque el efecto corra dos veces.
    const redirectReturnHandled = useRef(false);
    useEffect(() => {
        if (redirectReturnHandled.current) return;
        const params = new URLSearchParams(window.location.search);
        if (params.get('payphone_return') !== '1') return;
        const id = params.get('id') ?? params.get('transactionId') ?? '';
        const clientTransactionId = params.get('clientTransactionId') ?? params.get('clientTxId') ?? '';
        if (!id || !clientTransactionId) return;
        redirectReturnHandled.current = true;
        confirmPayphoneMutation.mutate({ id, clientTransactionId });
        // La mutación solo debe dispararse una vez con los parámetros de retorno.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <section id="pagos" className="scroll-mt-20 space-y-4">
            <div>
                <h2 className="font-display text-xl font-bold text-[#071D4F]">Pagos e historial</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                    {paymentMethods.payphoneBox
                        ? 'Paga cada mensualidad con tarjeta, o por transferencia subiendo el comprobante aquí (hasta cinco archivos PNG, JPG o PDF).'
                        : 'Paga cada mensualidad por transferencia y sube el comprobante aquí (hasta cinco archivos PNG, JPG o PDF).'}
                </p>
            </div>

            {bank && <BankTransferDetails bank={bank} />}

            <div className="space-y-3">
                {isLoading && <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Cargando períodos...</div>}
                {error && <p className="text-sm text-destructive">{error.message}</p>}
                {confirmPayphoneMutation.isPending && <div className="flex items-center gap-2 rounded-lg border p-4 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Confirmando el pago directamente con PayPhone…</div>}
                {!isLoading && periods.length === 0 && (
                    <div className="flex items-center gap-3 rounded-lg border border-dashed bg-background p-6 text-sm text-muted-foreground">
                        <FileText className="h-5 w-5" /> Aún no tienes períodos de facturación cerrados.
                    </div>
                )}
                {periods.map((period) => {
                    const deadline = periodDeadline(period, paymentPolicy, new Date(), subscriptionStatus, { periods, charges });
                    const timeline = billingNoticeTimeline(period.notifications);
                    return (
                    <Card key={period.id}>
                        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                            <CardTitle className="text-base">{fmtDate(period.period_start)} – {fmtDate(period.period_end)}</CardTitle>
                            <Badge variant={STATUS_VARIANTS[period.payment_status] ?? 'default'}>{STATUS_LABELS[period.payment_status] ?? period.payment_status}</Badge>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            <div>
                                {Number(period.discount_amount_usd) > 0 && period.discount_code ? (
                                    // Descuento (2026-10-26): el precio real tachado, el código y lo que se paga.
                                    <p className="flex flex-wrap items-baseline gap-2">
                                        <span className="text-sm text-muted-foreground line-through">{money.format(Number(period.list_total_usd) || Number(period.total_amount_usd) + Number(period.discount_amount_usd))}</span>
                                        <span className="text-lg font-semibold text-[#071D4F]">{money.format(Number(period.total_amount_usd))}</span>
                                        <Badge variant="outline" className="border-emerald-300 text-emerald-700">Descuento {period.discount_code}</Badge>
                                    </p>
                                ) : (
                                    <p className="text-lg font-semibold text-[#071D4F]">{money.format(Number(period.total_amount_usd))}</p>
                                )}
                                <p className="text-xs text-muted-foreground">Plan {period.plan_code} · política de cobranza v{period.dunning_policy_version}</p>
                                <div className="mt-2 grid gap-x-6 gap-y-0.5 text-xs text-muted-foreground sm:grid-cols-2">
                                    <span>Base: {money.format(Number(period.base_price_usd))}</span>
                                    <span>SQLs: {period.qualified_leads_count}/{period.included_qualified_leads} ({period.extra_leads} adicionales, {money.format(Number(period.extras_amount_usd))})</span>
                                    {period.qualificationRuleBreakdown && <span>Regla anterior («interesado»): {period.qualificationRuleBreakdown.legacy} · Citas del asistente: {period.qualificationRuleBreakdown.bookings}</span>}
                                    <span>WhatsApp: {period.whatsapp_messages_count}/{period.included_whatsapp_messages} ({period.extra_whatsapp_messages} adicionales, {money.format(Number(period.whatsapp_extras_amount_usd))})</span>
                                    {period.paid_at && <span>Pagado el {fmtDate(period.paid_at)}</span>}
                                </div>
                                <p className="mt-1 text-xs font-medium text-foreground">{nextActionLabel(period)}</p>
                            </div>

                            {deadline && (
                                <div className={`flex gap-2 rounded-md border px-3 py-2 text-sm ${DEADLINE_CLASSES[deadline.tone]}`} role={deadline.tone === 'danger' ? 'alert' : undefined}>
                                    <CalendarClock className="mt-0.5 h-4 w-4 shrink-0" />
                                    <div>
                                        <p className="font-semibold">{deadline.title}</p>
                                        {deadline.detail && <p className="mt-0.5 text-xs">{deadline.detail}</p>}
                                    </div>
                                </div>
                            )}

                            {timeline.length > 0 && (
                                <div className="space-y-1">
                                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Avisos de cobro que te enviamos</p>
                                    {timeline.map((item) => (
                                        <div key={item.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 rounded bg-muted/40 px-3 py-2 text-xs">
                                            <span className="flex items-center gap-2">
                                                <Mail className="h-3.5 w-3.5 shrink-0" />
                                                {item.label}
                                            </span>
                                            <span><span className={`font-medium ${NOTICE_TONE_CLASSES[item.tone]}`}>{item.statusText}</span><span className="text-muted-foreground"> · {fmtDateTime(item.at)}</span></span>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {period.payment_status === 'paid' && (
                                <p className="flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 className="h-4 w-4" />Pago confirmado.</p>
                            )}

                            {period.payment_status === 'pending' && (
                                <div className="space-y-2">
                                    <MemberPaymentBlock
                                        target={{ billingPeriodId: period.id }}
                                        targetKey={period.id}
                                        payment={period.payment}
                                        paymentMethods={paymentMethods}
                                    />
                                    {/* Solo un pago en revisión lo esconde: un intento sin terminar se reemplaza (Codex, PR #167). */}
                                    {redirectCardEnabled && !blocksNewCardPayment(period.payment) && (
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            disabled={payphoneMutation.isPending}
                                            onClick={() => payphoneMutation.mutate(period)}
                                        >
                                            {payphoneMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CreditCard className="mr-2 h-4 w-4" />}
                                            Pagar con tarjeta
                                        </Button>
                                    )}
                                </div>
                            )}
                        </CardContent>
                    </Card>
                    );
                })}
            </div>
        </section>
    );
};
