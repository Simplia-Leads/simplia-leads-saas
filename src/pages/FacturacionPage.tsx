import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FileText, Loader2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { BillingProfileForm } from '@/features/billing/ui/BillingProfileForm';
import { paymentsOnboardingClient, fileToBase64, type MyBillingPeriod } from '@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient';

const money = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });
const fmtDate = (value: string) => new Date(value).toLocaleDateString('es-EC', { dateStyle: 'medium' });
const STATUS_LABELS: Record<string, string> = { pending: 'Pendiente', paid: 'Pagado', waived: 'Condonado' };
const STATUS_VARIANTS: Record<string, 'default' | 'secondary' | 'outline'> = { pending: 'default', paid: 'secondary', waived: 'outline' };

const FacturacionPage = () => {
    const queryClient = useQueryClient();
    const [activePeriodId, setActivePeriodId] = useState<string | null>(null);
    const [file, setFile] = useState<File | null>(null);
    const periodsQuery = useQuery({
        queryKey: ['my-billing-periods'],
        queryFn: () => paymentsOnboardingClient.listMyBillingPeriods(),
    });
    const bank = (periodsQuery.data?.bankAccount ?? null) as Record<string, unknown> | null;
    const periods = periodsQuery.data?.periods ?? [];

    const payMutation = useMutation({
        mutationFn: async (period: MyBillingPeriod) => {
            if (!file) throw new Error('Selecciona el comprobante primero.');
            const { paymentIntentId } = await paymentsOnboardingClient.startRecurringPayment(period.id);
            const dataUrl = await fileToBase64(file);
            await paymentsOnboardingClient.uploadRecurringProof({
                paymentIntentId,
                fileName: file.name,
                contentType: file.type,
                fileBase64: dataUrl.split(',').pop() ?? '',
            });
            await paymentsOnboardingClient.submitRecurringForReview(paymentIntentId);
        },
        onSuccess: () => {
            toast.success('Comprobante enviado a revisión. Te avisaremos al aprobarlo.');
            setActivePeriodId(null);
            setFile(null);
            queryClient.invalidateQueries({ queryKey: ['my-billing-periods'] });
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : 'No se pudo enviar el pago.'),
    });

    return (
        <div className="mx-auto max-w-5xl space-y-10">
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
                    <p className="mt-1 text-sm text-slate-600">Revisa periodos cerrados y envía comprobantes de transferencia pendientes.</p>
                </div>

                {bank && (
                    <div className="rounded-lg border bg-slate-50 p-4 text-sm">
                        <p className="font-semibold text-slate-700">Datos para transferencia</p>
                        <div className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
                            {[
                                ["Banco", bank.bank],
                                ["Tipo", bank.account_type],
                                ["Cuenta", bank.account_number],
                                ["Titular", bank.account_holder ?? bank.holder],
                                ["RUC / ID", bank.tax_id ?? bank.holder_id ?? bank.document_id],
                                ["Correo", bank.email],
                                ["Celular", bank.phone],
                            ]
                                .filter(([, value]) => value)
                                .map(([key, value]) => <div key={String(key)}><span className="text-slate-500">{String(key)}: </span><span className="font-medium">{String(value)}</span></div>)}
                        </div>
                    </div>
                )}

                <div className="space-y-3">
                    {periodsQuery.isLoading && <div className="flex items-center gap-2 py-8 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Cargando periodos...</div>}
                    {periodsQuery.isError && <p className="text-sm text-destructive">{periodsQuery.error.message}</p>}
                    {!periodsQuery.isLoading && periods.length === 0 && (
                        <div className="flex items-center gap-3 rounded-lg border border-dashed bg-background p-6 text-sm text-slate-500">
                            <FileText className="h-5 w-5" /> Aún no tienes periodos de facturación cerrados.
                        </div>
                    )}
                    {periods.map((period) => (
                        <Card key={period.id}>
                            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                                <CardTitle className="text-base">{fmtDate(period.period_start)} - {fmtDate(period.period_end)}</CardTitle>
                                <Badge variant={STATUS_VARIANTS[period.payment_status] ?? 'default'}>{STATUS_LABELS[period.payment_status] ?? period.payment_status}</Badge>
                            </CardHeader>
                            <CardContent>
                                <p className="text-lg font-semibold text-[#152252]">{money.format(Number(period.total_amount_usd))}</p>
                                <p className="text-xs text-slate-500">Plan {period.plan_code}</p>
                                {period.payment_status === 'pending' && (
                                    <div className="mt-3">
                                        {period.payment?.status === 'pending_review' ? (
                                            <p className="text-sm text-amber-600">Comprobante en revisión por Simplia.</p>
                                        ) : activePeriodId === period.id ? (
                                            <div className="space-y-3">
                                                <input type="file" accept="image/png,image/jpeg,application/pdf" onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="block w-full text-sm" />
                                                <div className="flex flex-wrap gap-2">
                                                    <Button size="sm" disabled={!file || payMutation.isPending} onClick={() => payMutation.mutate(period)}>
                                                        {payMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                                                        Enviar comprobante
                                                    </Button>
                                                    <Button size="sm" variant="outline" disabled={payMutation.isPending} onClick={() => { setActivePeriodId(null); setFile(null); }}>Cancelar</Button>
                                                </div>
                                            </div>
                                        ) : (
                                            <Button size="sm" onClick={() => { setActivePeriodId(period.id); setFile(null); }}>Pagar por transferencia</Button>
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
