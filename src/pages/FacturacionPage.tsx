import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
    CalendarClock,
    CheckCircle2,
    CreditCard,
    FileText,
    Loader2,
    Mail,
    MessageSquare,
    ShieldAlert,
    Target,
    Upload,
} from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { BillingProfileForm } from '@/features/billing/ui/BillingProfileForm';
import { resourceUsageStatus, USAGE_ALERT_LABELS, type UsageAlertLevel } from '@/domain/billing/usageAlerts';
import {
    paymentsOnboardingClient,
    fileToBase64,
    type MyBillingPeriod,
} from '@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient';

const money = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });
const PROGRESS_TONE: Record<UsageAlertLevel, string> = {
    ok: '[&>div]:bg-emerald-500',
    warning: '[&>div]:bg-amber-500',
    critical: '[&>div]:bg-amber-600',
    over: '[&>div]:bg-red-600',
};
const ALERT_BADGE_VARIANT: Record<UsageAlertLevel, 'secondary' | 'default' | 'destructive'> = {
    ok: 'secondary',
    warning: 'default',
    critical: 'default',
    over: 'destructive',
};

const ResourceUsageCard = ({ icon, title, rateLabel, used, included, rateUsd }: {
    icon: ReactNode;
    title: string;
    rateLabel: string;
    used: number;
    included: number;
    rateUsd: number;
}) => {
    const status = resourceUsageStatus(used, included);
    return (
        <Card>
            <CardHeader className="pb-3">
                <CardTitle className="flex items-center justify-between gap-2 text-base">
                    <span className="flex items-center gap-2">{icon}{title}</span>
                    {status.level !== 'ok' && <Badge variant={ALERT_BADGE_VARIANT[status.level]}>{USAGE_ALERT_LABELS[status.level]}</Badge>}
                </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
                <Progress value={Math.min(100, status.percentage)} className={PROGRESS_TONE[status.level]} />
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
                    <span><strong className="text-lg text-[#152252]">{status.used}</strong> <span className="text-slate-500">de {status.included} incluidos</span></span>
                    <span className="text-slate-500">{status.percentage}%</span>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span>Disponibles: <strong className="text-slate-700">{status.available}</strong></span>
                    {status.extra > 0 && <span>Adicionales: <strong className="text-slate-700">{status.extra}</strong></span>}
                    <span>{rateLabel}: {rateUsd > 0 ? money.format(rateUsd) : '—'}</span>
                </div>
            </CardContent>
        </Card>
    );
};
const fmtDate = (value: string) => new Date(value).toLocaleDateString('es-EC', {
    dateStyle: 'medium',
    timeZone: 'America/Guayaquil',
});
const fmtDateTime = (value: string) => new Date(value).toLocaleString('es-EC', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Guayaquil',
});
const STATUS_LABELS: Record<string, string> = { pending: 'Pendiente', paid: 'Pagado', waived: 'Condonado' };
const STATUS_VARIANTS: Record<string, 'default' | 'secondary' | 'outline'> = { pending: 'default', paid: 'secondary', waived: 'outline' };
const NOTIFICATION_LABELS: Record<string, string> = {
    COB01: 'Aviso D-7',
    COB02: 'Aviso D-3',
    COB03: 'Aviso D-1',
    COB04: 'Vencimiento',
    COB05: 'Recordatorio D+1',
    COB06: 'Recordatorio D+3',
    COB07: 'Aviso final D+5',
    COB08: 'Suspensión D+8',
    COB09: 'Comprobante recibido',
    COB10: 'Información requerida',
    COB11: 'Comprobante rechazado',
    COB12: 'Pago confirmado',
    COB13: 'Pago y reactivación',
};
const EMPTY_BILLING_PERIODS: MyBillingPeriod[] = [];
const nextActionLabel = (period: MyBillingPeriod, subscriptionStatus?: string) => {
    if (period.payment_status !== 'pending') return 'Sin acciones pendientes.';
    if (period.activeHold?.hold_type === 'proof_pending') return 'Próxima acción: Simplia revisará tu comprobante.';
    if (period.activeHold?.hold_type === 'requires_information') return 'Próxima acción: responde la información solicitada dentro de 48 horas.';
    if (period.activeHold?.hold_type === 'rejected_correction') return 'Próxima acción: corrige el comprobante dentro de 24 horas.';
    if (subscriptionStatus === 'suspended') return 'Próxima acción: envía el pago; reactivaremos al confirmarlo.';
    return 'Próxima acción: realiza la transferencia y adjunta el comprobante.';
};

const FacturacionPage = () => {
    const queryClient = useQueryClient();
    const [activePeriodId, setActivePeriodId] = useState<string | null>(null);
    const [files, setFiles] = useState<File[]>([]);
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

    const pendingPeriods = useMemo(
        () => periods.filter((period) => period.payment_status === 'pending'),
        [periods],
    );
    const outstandingTotal = pendingPeriods.reduce((sum, period) => sum + Number(period.total_amount_usd), 0);

    const payMutation = useMutation({
        mutationFn: async (period: MyBillingPeriod) => {
            if (!files.length) throw new Error('Selecciona al menos un comprobante.');
            if (files.length > 5) throw new Error('Puedes enviar máximo 5 archivos.');
            const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
            if (files.some((file) => file.size > 10 * 1024 * 1024)) throw new Error('Cada archivo debe pesar máximo 10 MB.');
            if (totalBytes > 20 * 1024 * 1024) throw new Error('Los archivos no pueden superar 20 MB en total.');

            const { paymentIntentId } = await paymentsOnboardingClient.startRecurringPayment(period.id);
            for (const file of files) {
                const dataUrl = await fileToBase64(file);
                await paymentsOnboardingClient.uploadRecurringProof({
                    paymentIntentId,
                    fileName: file.name,
                    contentType: file.type,
                    fileBase64: dataUrl.split(',').pop() ?? '',
                });
            }
            await paymentsOnboardingClient.submitRecurringForReview(paymentIntentId);
        },
        onSuccess: () => {
            toast.success('Comprobante recibido. La cobranza quedó pausada mientras Simplia lo revisa.');
            setActivePeriodId(null);
            setFiles([]);
            queryClient.invalidateQueries({ queryKey: ['my-billing-periods'] });
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : 'No se pudo enviar el pago.'),
    });

    const payphoneMutation = useMutation({
        mutationFn: (period: MyBillingPeriod) => paymentsOnboardingClient.prepareRecurringPayphonePayment(period.id),
        onSuccess: ({ redirectUrl }) => {
            window.location.assign(redirectUrl);
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : 'No se pudo iniciar PayPhone.'),
    });

    const confirmPayphoneMutation = useMutation({
        mutationFn: (input: { id: string; clientTransactionId: string }) =>
            paymentsOnboardingClient.confirmRecurringPayphonePayment(input),
        onSuccess: ({ paymentStatus }) => {
            if (paymentStatus === 'approved') toast.success('Pago PayPhone confirmado y conciliado.');
            else toast.error('PayPhone no confirmó el pago. Puedes intentar de nuevo o pagar por transferencia.');
            window.history.replaceState({}, '', '/ajustes/facturacion');
            queryClient.invalidateQueries({ queryKey: ['my-billing-periods'] });
        },
        onError: (error) => {
            toast.error(error instanceof Error ? error.message : 'No se pudo confirmar PayPhone.');
            window.history.replaceState({}, '', '/ajustes/facturacion');
        },
    });

    useEffect(() => {
        if (!paymentMethods.payphoneSingle || confirmPayphoneMutation.isPending) return;
        const params = new URLSearchParams(window.location.search);
        if (params.get('payphone_return') !== '1') return;
        const id = params.get('id') ?? params.get('transactionId') ?? '';
        const clientTransactionId = params.get('clientTransactionId') ?? params.get('clientTxId') ?? '';
        if (id && clientTransactionId) {
            confirmPayphoneMutation.mutate({ id, clientTransactionId });
        }
        // La mutación solo debe dispararse una vez con los parámetros de retorno.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [paymentMethods.payphoneSingle]);

    const subscriptionTone = subscription?.status === 'suspended'
        ? 'destructive'
        : subscription?.status === 'past_due'
            ? 'default'
            : null;

    return (
        <div className="mx-auto max-w-5xl space-y-8">
            {(subscriptionTone || estimate) && (
                <Alert variant={subscriptionTone === 'destructive' ? 'destructive' : 'default'} className="border-amber-200 bg-amber-50/70 text-slate-800">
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

            <section className="space-y-4">
                <div>
                    <h2 className="font-display text-2xl font-bold text-[#152252]">Tu plan y consumo</h2>
                    <p className="mt-1 text-sm text-slate-600">Qué incluye tu plan, cuánto has consumido y qué pagarás en tu próxima renovación.</p>
                </div>

                {subscription?.subscription_plans && (
                    <Card>
                        <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-6">
                            <div>
                                <p className="text-xs uppercase tracking-wide text-slate-500">Plan contratado</p>
                                <p className="text-xl font-bold text-[#152252]">{subscription.subscription_plans.name}</p>
                                <p className="text-sm text-slate-600">{money.format(Number(subscription.subscription_plans.monthly_price_usd))} / mes</p>
                            </div>
                            <div className="text-right text-sm text-slate-600">
                                <p>Ciclo actual desde {fmtDate(subscription.current_period_start)}</p>
                                <p>Próxima renovación: <strong className="text-[#152252]">{fmtDate(subscription.next_renewal_at)}</strong></p>
                            </div>
                        </CardContent>
                    </Card>
                )}

                {estimate && (
                    <div className="grid gap-4 sm:grid-cols-2">
                        <ResourceUsageCard
                            icon={<Target className="h-4 w-4 text-[#152252]" />}
                            title="SQLs calificados"
                            rateLabel="Tarifa por SQL adicional"
                            used={estimate.qualified_leads_count}
                            included={estimate.included_qualified_leads}
                            rateUsd={estimate.extra_lead_price_usd}
                        />
                        <ResourceUsageCard
                            icon={<MessageSquare className="h-4 w-4 text-[#152252]" />}
                            title="Mensajes de WhatsApp"
                            rateLabel="Tarifa por mensaje adicional"
                            used={estimate.whatsapp_messages_count}
                            included={estimate.included_whatsapp_messages}
                            rateUsd={estimate.extra_whatsapp_message_price_usd}
                        />
                    </div>
                )}

                {estimate && (
                    <Card>
                        <CardHeader className="pb-3"><CardTitle className="text-base">Próximo pago</CardTitle></CardHeader>
                        <CardContent className="space-y-2">
                            <div className="flex items-center justify-between text-sm"><span className="text-slate-600">Valor base del plan</span><span className="font-medium">{money.format(estimate.base_price_usd)}</span></div>
                            <div className="flex items-center justify-between text-sm"><span className="text-slate-600">SQLs adicionales ({estimate.extra_leads})</span><span className="font-medium">{money.format(estimate.lead_extras_usd)}</span></div>
                            <div className="flex items-center justify-between text-sm"><span className="text-slate-600">WhatsApp adicional ({estimate.extra_whatsapp_messages})</span><span className="font-medium">{money.format(estimate.whatsapp_extras_usd)}</span></div>
                            <div className="flex items-center justify-between border-t pt-2 text-base font-semibold text-[#152252]"><span>Total estimado</span><span>{money.format(estimate.estimated_amount_usd)}</span></div>
                            <p className="pt-1 text-xs text-slate-500">
                                Estimado con corte {fmtDateTime(estimate.cutoff_at)}. El monto definitivo se confirma al cerrar el período el {fmtDate(estimate.next_renewal_at)}.
                            </p>
                        </CardContent>
                    </Card>
                )}
            </section>

            <section className="space-y-4">
                <div>
                    <h2 className="font-display text-2xl font-bold text-[#152252]">Datos de facturación</h2>
                    <p className="mt-1 text-sm text-slate-600">Mantén actualizada la información que Simplia utilizará en tus próximos documentos.</p>
                </div>
                <div className="rounded-lg border bg-card p-5 shadow-sm sm:p-6">
                    <BillingProfileForm />
                </div>
            </section>

            <section className="space-y-4">
                <div>
                    <h2 className="font-display text-xl font-bold text-[#152252]">Pagos e historial</h2>
                    <p className="mt-1 text-sm text-slate-600">
                        Paga por transferencia y carga hasta cinco comprobantes, o responde al correo de Facturación adjuntando PNG, JPG o PDF.
                    </p>
                </div>

                {bank && (
                    <div className="rounded-lg border bg-slate-50 p-4 text-sm">
                        <p className="font-semibold text-slate-700">Datos para transferencia</p>
                        <div className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
                            {[
                                ['Banco', bank.bank],
                                ['Tipo', bank.account_type],
                                ['Cuenta', bank.account_number],
                                ['Titular', bank.account_holder ?? bank.holder],
                                ['RUC / ID', bank.tax_id ?? bank.holder_id ?? bank.document_id],
                                ['Correo', bank.email],
                                ['Celular', bank.phone],
                            ]
                                .filter(([, value]) => value)
                                .map(([key, value]) => <div key={String(key)}><span className="text-slate-500">{String(key)}: </span><span className="font-medium">{String(value)}</span></div>)}
                        </div>
                    </div>
                )}

                <div className="space-y-3">
                    {periodsQuery.isLoading && <div className="flex items-center gap-2 py-8 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Cargando períodos...</div>}
                    {periodsQuery.isError && <p className="text-sm text-destructive">{periodsQuery.error.message}</p>}
                    {confirmPayphoneMutation.isPending && <div className="flex items-center gap-2 rounded-lg border p-4 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Confirmando el pago directamente con PayPhone…</div>}
                    {!periodsQuery.isLoading && periods.length === 0 && (
                        <div className="flex items-center gap-3 rounded-lg border border-dashed bg-background p-6 text-sm text-slate-500">
                            <FileText className="h-5 w-5" /> Aún no tienes períodos de facturación cerrados.
                        </div>
                    )}
                    {periods.map((period) => (
                        <Card key={period.id}>
                            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                                <CardTitle className="text-base">{fmtDate(period.period_start)} – {fmtDate(period.period_end)}</CardTitle>
                                <Badge variant={STATUS_VARIANTS[period.payment_status] ?? 'default'}>{STATUS_LABELS[period.payment_status] ?? period.payment_status}</Badge>
                            </CardHeader>
                            <CardContent className="space-y-3">
                                <div>
                                    <p className="text-lg font-semibold text-[#152252]">{money.format(Number(period.total_amount_usd))}</p>
                                    <p className="text-xs text-slate-500">Plan {period.plan_code} · política de cobranza v{period.dunning_policy_version}</p>
                                    <div className="mt-2 grid gap-x-6 gap-y-0.5 text-xs text-slate-600 sm:grid-cols-2">
                                        <span>Base: {money.format(Number(period.base_price_usd))}</span>
                                        <span>SQLs: {period.qualified_leads_count}/{period.included_qualified_leads} ({period.extra_leads} adicionales, {money.format(Number(period.extras_amount_usd))})</span>
                                        <span>WhatsApp: {period.whatsapp_messages_count}/{period.included_whatsapp_messages} ({period.extra_whatsapp_messages} adicionales, {money.format(Number(period.whatsapp_extras_amount_usd))})</span>
                                        {period.paid_at && <span>Pagado el {fmtDate(period.paid_at)}</span>}
                                    </div>
                                    <p className="mt-1 text-xs font-medium text-slate-700">{nextActionLabel(period, subscription?.status)}</p>
                                </div>

                                {period.activeHold && (
                                    <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                                        Cobranza pausada: {period.activeHold.reason}
                                        {period.activeHold.expires_at ? ` · hasta ${fmtDateTime(period.activeHold.expires_at)}` : ' · mientras revisamos tu comprobante'}
                                    </div>
                                )}

                                {period.notifications.length > 0 && (
                                    <div className="space-y-1">
                                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Línea de tiempo</p>
                                        {period.notifications.slice(0, 4).map((notification) => (
                                            <div key={notification.id} className="flex items-center justify-between rounded bg-slate-50 px-3 py-2 text-xs">
                                                <span className="flex items-center gap-2">
                                                    <Mail className="h-3.5 w-3.5" />
                                                    {NOTIFICATION_LABELS[notification.template_code.replace('-', '')] ?? notification.template_code}
                                                </span>
                                                <span className="text-slate-500">{notification.status} · {fmtDateTime(notification.scheduled_for)}</span>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {period.payment_status === 'paid' && (
                                    <p className="flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 className="h-4 w-4" />Pago confirmado.</p>
                                )}

                                {period.payment_status === 'pending' && (
                                    <div>
                                        {period.payment?.status === 'pending_review' ? (
                                            <p className="text-sm text-amber-700">Comprobante en revisión por Simplia. Los avisos y la suspensión están pausados.</p>
                                        ) : period.payment?.status === 'requires_information' ? (
                                            <p className="text-sm text-amber-700">Simplia solicitó información adicional. Puedes iniciar una nueva carga o responder el correo recibido.</p>
                                        ) : activePeriodId === period.id ? (
                                            <div className="space-y-3 rounded-lg border p-3">
                                                <input
                                                    type="file"
                                                    multiple
                                                    accept="image/png,image/jpeg,application/pdf"
                                                    onChange={(event) => setFiles(Array.from(event.target.files ?? []))}
                                                    className="block w-full text-sm"
                                                />
                                                <p className="text-xs text-slate-500">Máximo 5 archivos, 10 MB por archivo y 20 MB en total.</p>
                                                <div className="flex flex-wrap gap-2">
                                                    <Button size="sm" disabled={!files.length || payMutation.isPending} onClick={() => payMutation.mutate(period)}>
                                                        {payMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                                                        Enviar comprobante
                                                    </Button>
                                                    <Button size="sm" variant="outline" disabled={payMutation.isPending} onClick={() => { setActivePeriodId(null); setFiles([]); }}>Cancelar</Button>
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="flex flex-wrap gap-2">
                                                <Button size="sm" onClick={() => { setActivePeriodId(period.id); setFiles([]); }}>
                                                    <Upload className="mr-2 h-4 w-4" /> Pagar por transferencia
                                                </Button>
                                                {paymentMethods.payphoneSingle && (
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
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    ))}
                </div>
            </section>
        </div>
    );
};

export default FacturacionPage;
