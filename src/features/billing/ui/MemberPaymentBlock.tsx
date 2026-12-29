import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CreditCard, Loader2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    fileToBase64,
    paymentsOnboardingClient,
    type MemberPaymentTarget,
    type MyBillingOverview,
} from '@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient';
import { rememberMemberCajita } from '@/features/payments-onboarding/infrastructure/payphoneCajitaReturn';
import { PayphoneCajitaBox } from '@/shared/ui/payments/PayphoneCajitaBox';
import { blocksNewCardPayment, memberPaymentNotice, type MemberPaymentState } from '../model/memberPaymentNotice';

const MAX_FILES = 5;

/**
 * Cómo paga el negocio una mensualidad o la segunda cuota del onboarding: transferencia con comprobantes o
 * tarjeta (Cajita de PayPhone). Es el mismo bloque para los dos; el servidor decide siempre el monto.
 */
export const MemberPaymentBlock = ({ target, targetKey, payment, paymentMethods, onChanged }: {
    target: MemberPaymentTarget;
    /** Identificador estable del cobro; da un id único al contenedor de la Cajita. */
    targetKey: string;
    payment: MemberPaymentState | null;
    paymentMethods: MyBillingOverview['paymentMethods'];
    onChanged?: () => void;
}) => {
    const queryClient = useQueryClient();
    const [mode, setMode] = useState<'idle' | 'transfer' | 'card'>('idle');
    const [files, setFiles] = useState<File[]>([]);
    const [cajitaConfig, setCajitaConfig] = useState<Record<string, unknown> | null>(null);

    const refresh = () => {
        void queryClient.invalidateQueries({ queryKey: ['my-billing-periods'] });
        void queryClient.invalidateQueries({ queryKey: ['my-invoices'] });
        onChanged?.();
    };

    const transferMutation = useMutation({
        mutationFn: async () => {
            if (!files.length) throw new Error('Selecciona al menos un comprobante.');
            if (files.length > MAX_FILES) throw new Error('Puedes enviar máximo 5 archivos.');
            if (files.some((file) => file.size > 10 * 1024 * 1024)) throw new Error('Cada archivo debe pesar máximo 10 MB.');
            if (files.reduce((sum, file) => sum + file.size, 0) > 20 * 1024 * 1024) throw new Error('Los archivos no pueden superar 20 MB en total.');

            const { paymentIntentId } = await paymentsOnboardingClient.startRecurringPayment(target);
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
            toast.success('Comprobante recibido. Simplia lo revisará y te avisará por correo.');
            setMode('idle');
            setFiles([]);
            refresh();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : 'No se pudo enviar el pago.'),
    });

    const cardMutation = useMutation({
        mutationFn: () => paymentsOnboardingClient.prepareMemberPayphoneCajita(target),
        onSuccess: ({ cajita }) => {
            rememberMemberCajita(cajita);
            setCajitaConfig(cajita);
            setMode('card');
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : 'No se pudo iniciar el pago con tarjeta.'),
    });

    const notice = memberPaymentNotice(payment);
    // Con un pago ya en revisión no se ofrece pagar otra vez: el servidor lo rechazaría igual.
    if (notice && payment?.status === 'pending_review') {
        return <p className="text-sm text-amber-700">{notice}</p>;
    }

    // Con un comprobante subido sin enviar, el servidor rechazaría la tarjeta: se termina por transferencia.
    const cardAvailable = paymentMethods.payphoneBox && !blocksNewCardPayment(payment);

    return (
        <div className="space-y-3">
            {notice && <p className="text-sm text-amber-700">{notice}</p>}

            {mode === 'transfer' && (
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
                        <Button size="sm" disabled={!files.length || transferMutation.isPending} onClick={() => transferMutation.mutate()}>
                            {transferMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                            Enviar comprobante
                        </Button>
                        <Button size="sm" variant="outline" disabled={transferMutation.isPending} onClick={() => { setMode('idle'); setFiles([]); }}>
                            Cancelar
                        </Button>
                    </div>
                </div>
            )}

            {mode === 'card' && cajitaConfig && (
                <div className="space-y-3">
                    <PayphoneCajitaBox config={cajitaConfig} containerId={`pp-button-${targetKey}`} />
                    <Button size="sm" variant="outline" onClick={() => { setMode('idle'); setCajitaConfig(null); }}>
                        Cancelar pago con tarjeta
                    </Button>
                </div>
            )}

            {mode === 'idle' && (
                <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => { setMode('transfer'); setFiles([]); }}>
                        <Upload className="mr-2 h-4 w-4" /> Pagar por transferencia
                    </Button>
                    {cardAvailable && (
                        <Button size="sm" variant="outline" disabled={cardMutation.isPending} onClick={() => cardMutation.mutate()}>
                            {cardMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CreditCard className="mr-2 h-4 w-4" />}
                            Pagar con tarjeta
                        </Button>
                    )}
                </div>
            )}
        </div>
    );
};
