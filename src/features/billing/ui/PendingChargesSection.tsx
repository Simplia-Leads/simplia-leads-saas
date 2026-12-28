import { CheckCircle2, ReceiptText } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { MyBillingOverview, MyOneTimeCharge } from '@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient';
import { chargeStateLabel, chargeStateTone, isChargePayable } from '../model/oneTimeChargeState';
import { fmtDate, money } from './billingFormat';
import { BankTransferDetails } from './BankTransferDetails';
import { MemberPaymentBlock } from './MemberPaymentBlock';

/**
 * «Cobros por pagar»: cobros únicos que Simplia le envió al negocio (hoy, la segunda cuota del onboarding).
 * Se ve arriba de la página porque, mientras estén pendientes, son lo primero que el negocio tiene que resolver.
 */
export const PendingChargesSection = ({ charges, bank, paymentMethods }: {
    charges: MyOneTimeCharge[];
    bank: Record<string, unknown> | null;
    paymentMethods: MyBillingOverview['paymentMethods'];
}) => {
    const visible = charges.filter((charge) => charge.status !== 'void');
    const open = visible.filter((charge) => charge.status !== 'paid');
    if (!open.length) return null;

    return (
        <section className="space-y-4" aria-label="Cobros por pagar">
            <div>
                <h2 className="font-display text-xl font-bold text-[#071D4F]">Cobros por pagar</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                    Paga con tarjeta o por transferencia. Te confirmamos por correo apenas lo verifiquemos.
                </p>
            </div>
            {open.some((charge) => isChargePayable(charge)) && bank && <BankTransferDetails bank={bank} />}
            {visible.map((charge) => (
                <Card key={charge.id} className={charge.displayState === 'overdue' ? 'border-destructive/40' : undefined}>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="flex items-center gap-2 text-base">
                            <ReceiptText className="h-4 w-4" /> {charge.concept}
                        </CardTitle>
                        <Badge variant={chargeStateTone(charge.displayState)}>{chargeStateLabel(charge.displayState)}</Badge>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        <div>
                            <p className="text-lg font-semibold text-[#071D4F]">{money.format(Number(charge.total_usd))}</p>
                            <p className="text-xs text-muted-foreground">
                                Subtotal {money.format(Number(charge.subtotal_usd))}
                                {Number(charge.tax_usd) > 0 ? ` + IVA ${money.format(Number(charge.tax_usd))}` : ''}
                                {' · '}Vence el {fmtDate(charge.due_at)}
                            </p>
                        </div>
                        {charge.status === 'paid' ? (
                            <p className="flex items-center gap-2 text-sm text-emerald-700">
                                <CheckCircle2 className="h-4 w-4" /> Pago confirmado{charge.paid_at ? ` el ${fmtDate(charge.paid_at)}` : ''}.
                            </p>
                        ) : (
                            <MemberPaymentBlock
                                target={{ chargeId: charge.id }}
                                targetKey={charge.id}
                                payment={charge.payment}
                                paymentMethods={paymentMethods}
                            />
                        )}
                    </CardContent>
                </Card>
            ))}
        </section>
    );
};
