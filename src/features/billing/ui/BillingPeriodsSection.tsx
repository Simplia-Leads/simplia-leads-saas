import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, CreditCard, FileText, Loader2, Mail, Upload } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
    paymentsOnboardingClient,
    fileToBase64,
    type MyBillingOverview,
    type MyBillingPeriod,
} from '@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient';
import { fmtDate, fmtDateTime, money } from './billingFormat';

const STATUS_LABELS: Record<string, string> = { pending: 'Pendiente', paid: 'Pagado', waived: 'Sin costo' };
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
    COB14: 'Comprobante de cobro disponible',
};

const nextActionLabel = (period: MyBillingPeriod, subscriptionStatus?: string) => {
    if (period.payment_status !== 'pending') return 'Sin acciones pendientes.';
    if (period.activeHold?.hold_type === 'proof_pending') return 'Próxima acción: Simplia revisará tu comprobante.';
    if (period.activeHold?.hold_type === 'requires_information') return 'Próxima acción: responde la información solicitada dentro de 48 horas.';
    if (period.activeHold?.hold_type === 'rejected_correction') return 'Próxima acción: corrige el comprobante dentro de 24 horas.';
    if (subscriptionStatus === 'suspended') return 'Próxima acción: envía el pago; reactivaremos al confirmarlo.';
    return 'Próxima acción: realiza la transferencia y adjunta el comprobante.';
};

export const BillingPeriodsSection = ({ periods, bank, subscriptionStatus, paymentMethods, isLoading, error }: {
    periods: MyBillingPeriod[];
    bank: Record<string, unknown> | null;
    subscriptionStatus?: string;
    paymentMethods: MyBillingOverview['paymentMethods'];
    isLoading: boolean;
    error: Error | null;
}) => {
    const queryClient = useQueryClient();
    const [activePeriodId, setActivePeriodId] = useState<string | null>(null);
    const [files, setFiles] = useState<File[]>([]);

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
        onError: (mutationError) => toast.error(mutationError instanceof Error ? mutationError.message : 'No se pudo enviar el pago.'),
    });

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
            else toast.error('PayPhone no confirmó el pago. Puedes intentar de nuevo o pagar por transferencia.');
            window.history.replaceState({}, '', '/ajustes/facturacion');
            queryClient.invalidateQueries({ queryKey: ['my-billing-periods'] });
        },
        onError: (mutationError) => {
            toast.error(mutationError instanceof Error ? mutationError.message : 'No se pudo confirmar PayPhone.');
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

    return (
        <section className="space-y-4">
            <div>
                <h2 className="font-display text-xl font-bold text-[#071D4F]">Pagos e historial</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                    Paga por transferencia y carga hasta cinco comprobantes, o responde al correo de Facturación adjuntando PNG, JPG o PDF.
                </p>
            </div>

            {bank && (
                <div className="rounded-lg border bg-muted/40 p-4 text-sm">
                    <p className="font-semibold text-foreground">Datos para transferencia</p>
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
                            .map(([key, value]) => <div key={String(key)}><span className="text-muted-foreground">{String(key)}: </span><span className="font-medium">{String(value)}</span></div>)}
                    </div>
                </div>
            )}

            <div className="space-y-3">
                {isLoading && <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Cargando períodos...</div>}
                {error && <p className="text-sm text-destructive">{error.message}</p>}
                {confirmPayphoneMutation.isPending && <div className="flex items-center gap-2 rounded-lg border p-4 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Confirmando el pago directamente con PayPhone…</div>}
                {!isLoading && periods.length === 0 && (
                    <div className="flex items-center gap-3 rounded-lg border border-dashed bg-background p-6 text-sm text-muted-foreground">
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
                                <p className="mt-1 text-xs font-medium text-foreground">{nextActionLabel(period, subscriptionStatus)}</p>
                            </div>

                            {period.activeHold && (
                                <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                                    Cobranza pausada: {period.activeHold.reason}
                                    {period.activeHold.expires_at ? ` · hasta ${fmtDateTime(period.activeHold.expires_at)}` : ' · mientras revisamos tu comprobante'}
                                </div>
                            )}

                            {period.notifications.length > 0 && (
                                <div className="space-y-1">
                                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Línea de tiempo</p>
                                    {period.notifications.slice(0, 4).map((notification) => (
                                        <div key={notification.id} className="flex items-center justify-between rounded bg-muted/40 px-3 py-2 text-xs">
                                            <span className="flex items-center gap-2">
                                                <Mail className="h-3.5 w-3.5" />
                                                {NOTIFICATION_LABELS[notification.template_code.replace('-', '')] ?? notification.template_code}
                                            </span>
                                            <span className="text-muted-foreground">{notification.status} · {fmtDateTime(notification.scheduled_for)}</span>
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
                                            <p className="text-xs text-muted-foreground">Máximo 5 archivos, 10 MB por archivo y 20 MB en total.</p>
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
    );
};
