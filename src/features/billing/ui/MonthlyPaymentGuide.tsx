import { ListOrdered } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
    monthlyPaymentSchedule,
    monthlyPaymentSteps,
    type MonthlyPaymentPolicy,
} from '@/domain/billing/monthlyPaymentSchedule';

/**
 * «Cómo funciona tu cobro mensual» (pedido del dueño, 2026-12-28: «que diga el flujo y se entienda»), con las fechas
 * reales: las de la mensualidad pendiente más antigua o, si no hay, las del mes en curso. Los días salen de la
 * política del cobro, nunca de este componente.
 */
export const MonthlyPaymentGuide = ({ policy, pendingPeriodEnd, nextRenewalAt }: {
    policy: MonthlyPaymentPolicy;
    pendingPeriodEnd: string | null;
    nextRenewalAt: string | null;
}) => {
    const anchor = pendingPeriodEnd ?? nextRenewalAt;
    if (!anchor) return null;
    const steps = monthlyPaymentSteps(monthlyPaymentSchedule(anchor, policy), policy);
    return (
        <Card>
            <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base">
                    <ListOrdered className="h-4 w-4 text-[#773AFB]" />
                    Cómo funciona tu cobro mensual
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                    {pendingPeriodEnd ? 'Con las fechas de tu mensualidad pendiente.' : 'Con las fechas de tu mes en curso.'}
                </p>
            </CardHeader>
            <CardContent>
                <ol className="list-decimal space-y-1.5 pl-5 text-sm text-[#5F6F8C] marker:font-semibold marker:text-[#071D4F]">
                    {steps.map((step) => <li key={step}>{step}</li>)}
                </ol>
            </CardContent>
        </Card>
    );
};

export default MonthlyPaymentGuide;
