import type { ReactNode } from 'react';
import { CalendarClock, MessageSquare, Target } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { resourceUsageStatus, USAGE_ALERT_LABELS, type UsageAlertLevel } from '@/domain/billing/usageAlerts';
import type { MonthlyPaymentPolicy } from '@/domain/billing/monthlyPaymentSchedule';
import type { MyBillingOverview } from '@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient';
import { upcomingPaymentNote } from '../model/monthlyPaymentNotices';
import { fmtDate, fmtDateTime, money } from './billingFormat';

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
                    <span><strong className="text-lg text-[#071D4F]">{status.used}</strong> <span className="text-muted-foreground">de {status.included} incluidos</span></span>
                    <span className="text-muted-foreground">{status.percentage}%</span>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span>Disponibles: <strong className="text-foreground">{status.available}</strong></span>
                    {status.extra > 0 && <span>Adicionales: <strong className="text-foreground">{status.extra}</strong></span>}
                    <span>{rateLabel}: {rateUsd > 0 ? money.format(rateUsd) : '—'}</span>
                </div>
            </CardContent>
        </Card>
    );
};

export const PlanUsageSection = ({ subscription, estimate, paymentPolicy }: {
    subscription: MyBillingOverview['subscription'];
    estimate: MyBillingOverview['currentEstimate'];
    paymentPolicy: MonthlyPaymentPolicy;
}) => (
    <section className="space-y-4">
        <div>
            <h2 className="font-display text-2xl font-bold text-[#071D4F]">Tu plan y consumo</h2>
            <p className="mt-1 text-sm text-muted-foreground">Qué incluye tu plan, cuánto has consumido y qué pagarás en tu próxima renovación.</p>
        </div>

        {subscription?.subscription_plans && (
            <Card>
                <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-6">
                    <div>
                        <p className="text-xs uppercase tracking-wide text-muted-foreground">Plan contratado</p>
                        <p className="text-xl font-bold text-[#071D4F]">{subscription.subscription_plans.name}</p>
                        <p className="text-sm text-muted-foreground">{money.format(Number(subscription.subscription_plans.monthly_price_usd))} / mes</p>
                    </div>
                    <div className="text-right text-sm text-muted-foreground">
                        <p>Ciclo actual desde {fmtDate(subscription.current_period_start)}</p>
                        <p>Próxima renovación: <strong className="text-[#071D4F]">{fmtDate(subscription.next_renewal_at)}</strong></p>
                    </div>
                </CardContent>
            </Card>
        )}

        {estimate && (
            <div className="grid gap-4 sm:grid-cols-2">
                <ResourceUsageCard
                    icon={<Target className="h-4 w-4 text-[#071D4F]" />}
                    title="SQLs calificados"
                    rateLabel="Tarifa por SQL adicional"
                    used={estimate.qualified_leads_count}
                    included={estimate.included_qualified_leads}
                    rateUsd={estimate.extra_lead_price_usd}
                />
                <ResourceUsageCard
                    icon={<MessageSquare className="h-4 w-4 text-[#071D4F]" />}
                    title="Mensajes de WhatsApp"
                    rateLabel="Tarifa por mensaje adicional"
                    used={estimate.whatsapp_messages_count}
                    included={estimate.included_whatsapp_messages}
                    rateUsd={estimate.extra_whatsapp_message_price_usd}
                />
            </div>
        )}

        {estimate?.qualificationRuleBreakdown && (
            <p className="text-sm text-muted-foreground">
                SQLs de este período: {estimate.qualificationRuleBreakdown.legacy} con la regla anterior («interesado») y {estimate.qualificationRuleBreakdown.bookings} por citas o reuniones agendadas por el asistente.
            </p>
        )}

        {estimate && (
            <Card>
                <CardHeader className="pb-3"><CardTitle className="text-base">Próximo pago</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                    <div className="flex items-center justify-between text-sm"><span className="text-muted-foreground">Valor base del plan</span><span className="font-medium">{money.format(estimate.base_price_usd)}</span></div>
                    <div className="flex items-center justify-between text-sm"><span className="text-muted-foreground">SQLs adicionales ({estimate.extra_leads})</span><span className="font-medium">{money.format(estimate.lead_extras_usd)}</span></div>
                    <div className="flex items-center justify-between text-sm"><span className="text-muted-foreground">WhatsApp adicional ({estimate.extra_whatsapp_messages})</span><span className="font-medium">{money.format(estimate.whatsapp_extras_usd)}</span></div>
                    {Boolean(estimate.discount_amount_usd) && estimate.discount_code && (
                        <div className="flex items-center justify-between text-sm font-semibold text-emerald-700"><span>Descuento {estimate.discount_code}</span><span>-{money.format(Number(estimate.discount_amount_usd))}</span></div>
                    )}
                    <div className="flex items-center justify-between border-t pt-2 text-base font-semibold text-[#071D4F]">
                        <span>Total estimado</span>
                        <span className="flex items-baseline gap-2">
                            {Boolean(estimate.discount_amount_usd) && estimate.list_amount_usd !== undefined && (
                                <span className="text-sm font-normal text-muted-foreground line-through">{money.format(estimate.list_amount_usd)}</span>
                            )}
                            {money.format(estimate.estimated_amount_usd)}
                        </span>
                    </div>
                    <p className="pt-1 text-xs text-muted-foreground">
                        Estimado con corte {fmtDateTime(estimate.cutoff_at)}. El monto definitivo se confirma al cerrar el período el {fmtDate(estimate.next_renewal_at)}.
                    </p>
                    {(() => {
                        const note = upcomingPaymentNote(estimate.next_renewal_at, paymentPolicy, new Date(), subscription?.status);
                        if (!note) return null;
                        return (
                            <p className={`flex items-start gap-2 rounded-md px-3 py-2 text-xs ${note.soon ? 'border border-[#DFDDED] bg-[#F5F5F8] font-medium text-[#071D4F]' : 'text-muted-foreground'}`}>
                                <CalendarClock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                <span>{note.soon ? 'Se acerca tu cobro. ' : ''}{note.text}</span>
                            </p>
                        );
                    })()}
                </CardContent>
            </Card>
        )}
    </section>
);
