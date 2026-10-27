// Cálculos financieros puros para /admin → Finanzas → Métricas. Reciben
// filas ya obtenidas por organization-integrations-api (ningún acceso a red
// aquí) y devuelven las estructuras que el frontend pinta tal cual — el
// frontend NUNCA recalcula, así que esto no necesita mirror en src/domain/
// (a diferencia de channel-catalog.ts/tax-id.ts/invoice-model.ts, que sí lo
// tienen porque ambos runtimes necesitan calcular lo mismo de forma
// independiente). Ver docs/admin/METRICAS_FINANCIERAS_SIMPLIALEADS.md.

export type BillingCycle = "monthly" | "annual";
export type SubscriptionStatus = "active" | "past_due" | "suspended" | "canceled";
export type BillingPeriodPaymentStatus = "pending" | "paid" | "waived";
export type TrialStatus =
    | "onboarding"
    | "activation_pending"
    | "trial_active"
    | "payment_due"
    | "payment_review"
    | "converted"
    | "expired"
    | "cleanup_pending";
export type TaxDocumentStatus = "pending_issue" | "issued" | "sent" | "failed" | "voided";

function roundTo(value: number, decimals: number): number {
    const factor = 10 ** decimals;
    return Math.round(value * factor) / factor;
}

const round2 = (value: number): number => roundTo(value, 2);

/** Convierte a número finito y no negativo — protege sumas financieras contra NaN/Infinity/negativos que no deberían ocurrir pero llegan de una fuente externa (fila de Postgres). */
function safeNumber(value: unknown): number {
    const num = typeof value === "number" ? value : Number(value);
    return Number.isFinite(num) ? Math.max(0, num) : 0;
}

/** Lunes (UTC, ISO 8601) de la semana que contiene dateIso. null si la fecha es inválida. */
function isoWeekStartUtc(dateIso: string): string | null {
    const date = new Date(dateIso);
    if (Number.isNaN(date.getTime())) return null;
    const utcDate = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    const day = utcDate.getUTCDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    utcDate.setUTCDate(utcDate.getUTCDate() + diffToMonday);
    return utcDate.toISOString().slice(0, 10);
}

// ------------------------------------------------------------------
// 0. Precio recurrente normalizado a mensual — MISMA fórmula de fallback
//    anual que close_due_billing_periods() (20260710120000_payments_onboarding_gate.sql):
//    coalesce(annual_price_usd, monthly*12*(1-discount/100)). Esa fórmula
//    vive dentro de un cuerpo plpgsql, no en un módulo importable, así que
//    no hay paridad automática entre ambas — si cambia allá, actualizar
//    aquí a mano.
// ------------------------------------------------------------------
export interface SubscriptionPricingInput {
    billingCycle: BillingCycle;
    monthlyPriceUsd: number;
    annualPriceUsd: number | null;
    annualDiscountPercent: number;
}

/** Nunca incluye extras de uso (leads/WhatsApp) — es el piso recurrente garantizado. */
export function monthlyEquivalentUsd(input: SubscriptionPricingInput): number {
    const monthly = safeNumber(input.monthlyPriceUsd);
    if (input.billingCycle !== "annual") {
        return monthly;
    }
    if (input.annualPriceUsd !== null && Number.isFinite(input.annualPriceUsd) && input.annualPriceUsd >= 0) {
        return round2(input.annualPriceUsd / 12);
    }
    const discountPercent = Math.min(100, Math.max(0, safeNumber(input.annualDiscountPercent)));
    const annualFallback = monthly * 12 * (1 - discountPercent / 100);
    return round2(annualFallback / 12);
}

// ------------------------------------------------------------------
// 1. MRR / ARR (Resumen + cabecera de Ingresos)
// ------------------------------------------------------------------
export interface SubscriptionForMrr {
    organizationId: string;
    status: SubscriptionStatus;
    billingCycle: BillingCycle;
    monthlyPriceUsd: number;
    annualPriceUsd: number | null;
    annualDiscountPercent: number;
    /**
     * Descuento recurrente vigente HOY sobre el plan (0–100, 2026-10-26):
     * SIMPLIA100/PRODESEG4 = 100, FUNDADOR15 = 15. El MRR es neto (lo que se
     * cobra); el de lista y los descuentos se reportan aparte para que cuadre.
     */
    recurringDiscountPercent?: number;
}

/** Mensualidad equivalente ya descontada: la que de verdad se cobra. */
export function netMonthlyUsd(sub: SubscriptionForMrr): number {
    const percent = Math.min(100, Math.max(0, safeNumber(sub.recurringDiscountPercent ?? 0)));
    return round2(monthlyEquivalentUsd(sub) * (1 - percent / 100));
}

export interface MrrArrSnapshot {
    mrrUsd: number;
    /** MRR a precio de lista, sin descuentos recurrentes. */
    listMrrUsd: number;
    /** Lo que se deja de cobrar cada mes por códigos de descuento (lista − neto). */
    recurringDiscountsUsd: number;
    arrUsd: number;
    activeOrganizationsCount: number;
    monthlyCycleCount: number;
    annualCycleCount: number;
    averageRevenuePerAccountUsd: number;
}

export function computeMrrArrSnapshot(subscriptions: SubscriptionForMrr[]): MrrArrSnapshot {
    const active = subscriptions.filter((sub) => sub.status === "active");
    let mrrUsd = 0;
    let listMrrUsd = 0;
    let monthlyCycleCount = 0;
    let annualCycleCount = 0;
    for (const sub of active) {
        mrrUsd += netMonthlyUsd(sub);
        listMrrUsd += monthlyEquivalentUsd(sub);
        if (sub.billingCycle === "annual") annualCycleCount += 1;
        else monthlyCycleCount += 1;
    }
    mrrUsd = round2(mrrUsd);
    listMrrUsd = round2(listMrrUsd);
    const recurringDiscountsUsd = round2(listMrrUsd - mrrUsd);
    const arrUsd = round2(mrrUsd * 12);
    const activeOrganizationsCount = active.length;
    const averageRevenuePerAccountUsd = activeOrganizationsCount > 0 ? round2(mrrUsd / activeOrganizationsCount) : 0;
    return { mrrUsd, listMrrUsd, recurringDiscountsUsd, arrUsd, activeOrganizationsCount, monthlyCycleCount, annualCycleCount, averageRevenuePerAccountUsd };
}

// ------------------------------------------------------------------
// 2. Tendencia de ingresos (Ingresos) — bucketing semanal ISO sobre la
//    fecha REAL de cierre (period_end), no mes calendario: cada negocio
//    cierra en su propio aniversario, forzar "enero/febrero" mezclaría
//    cierres de días arbitrarios bajo una etiqueta que no representa
//    ningún evento real de facturación.
// ------------------------------------------------------------------
export interface BillingPeriodForTrend {
    periodEnd: string;
    basePriceUsd: number;
    extrasAmountUsd: number;
    whatsappExtrasAmountUsd: number;
    totalAmountUsd: number;
    paymentStatus: BillingPeriodPaymentStatus;
}

export interface RevenueTrendPoint {
    weekStart: string;
    baseAmountUsd: number;
    extraLeadsAmountUsd: number;
    extraWhatsappAmountUsd: number;
    totalBilledUsd: number;
    totalCollectedUsd: number;
    periodsClosedCount: number;
}

export function computeRevenueTrend(
    periods: BillingPeriodForTrend[],
    range?: { fromIso?: string; toIso?: string },
): RevenueTrendPoint[] {
    const fromTime = range?.fromIso ? new Date(range.fromIso).getTime() : null;
    const toTime = range?.toIso ? new Date(range.toIso).getTime() : null;
    const buckets = new Map<string, RevenueTrendPoint>();

    for (const period of periods) {
        const time = new Date(period.periodEnd).getTime();
        if (!Number.isFinite(time)) continue;
        if (fromTime !== null && time < fromTime) continue;
        if (toTime !== null && time > toTime) continue;
        const weekStart = isoWeekStartUtc(period.periodEnd);
        if (!weekStart) continue;

        const existing = buckets.get(weekStart) ?? {
            weekStart,
            baseAmountUsd: 0,
            extraLeadsAmountUsd: 0,
            extraWhatsappAmountUsd: 0,
            totalBilledUsd: 0,
            totalCollectedUsd: 0,
            periodsClosedCount: 0,
        };
        existing.baseAmountUsd = round2(existing.baseAmountUsd + safeNumber(period.basePriceUsd));
        existing.extraLeadsAmountUsd = round2(existing.extraLeadsAmountUsd + safeNumber(period.extrasAmountUsd));
        existing.extraWhatsappAmountUsd = round2(existing.extraWhatsappAmountUsd + safeNumber(period.whatsappExtrasAmountUsd));
        existing.totalBilledUsd = round2(existing.totalBilledUsd + safeNumber(period.totalAmountUsd));
        if (period.paymentStatus === "paid") {
            existing.totalCollectedUsd = round2(existing.totalCollectedUsd + safeNumber(period.totalAmountUsd));
        }
        existing.periodsClosedCount += 1;
        buckets.set(weekStart, existing);
    }

    return Array.from(buckets.values()).sort((a, b) => (a.weekStart < b.weekStart ? -1 : a.weekStart > b.weekStart ? 1 : 0));
}

// ------------------------------------------------------------------
// 3. Aging de cartera / mora (Cobranza)
// ------------------------------------------------------------------
export interface BillingPeriodForAging {
    id: string;
    organizationId: string;
    organizationName: string;
    periodEnd: string;
    totalAmountUsd: number;
    paymentStatus: BillingPeriodPaymentStatus;
}

export interface AgingBucket {
    label: string;
    minDays: number;
    maxDays: number | null;
    totalUsd: number;
    count: number;
}

export interface AgingByOrganization {
    organizationId: string;
    organizationName: string;
    totalOutstandingUsd: number;
    periodsCount: number;
    oldestPeriodEnd: string;
    maxDaysPastDue: number;
}

export interface ReceivablesAgingResult {
    totalOutstandingUsd: number;
    totalOutstandingCount: number;
    buckets: AgingBucket[];
    byOrganization: AgingByOrganization[];
}

const AGING_BUCKET_DEFINITIONS: ReadonlyArray<{ label: string; minDays: number; maxDays: number | null }> = [
    { label: "0-7 días", minDays: 0, maxDays: 7 },
    { label: "8-15 días", minDays: 8, maxDays: 15 },
    { label: "16-30 días", minDays: 16, maxDays: 30 },
    { label: "31-60 días", minDays: 31, maxDays: 60 },
    { label: "61+ días", minDays: 61, maxDays: null },
];

export function computeReceivablesAging(
    periods: BillingPeriodForAging[],
    asOfIso?: string,
): ReceivablesAgingResult {
    const asOf = asOfIso ? new Date(asOfIso).getTime() : Date.now();
    const pending = periods.filter((period) => (period.paymentStatus ?? "pending") === "pending");
    const buckets: AgingBucket[] = AGING_BUCKET_DEFINITIONS.map((def) => ({ ...def, totalUsd: 0, count: 0 }));
    const byOrgMap = new Map<string, AgingByOrganization>();
    let totalOutstandingUsd = 0;

    for (const period of pending) {
        const periodEndTime = new Date(period.periodEnd).getTime();
        const daysPastDue = Number.isFinite(periodEndTime)
            ? Math.max(0, Math.floor((asOf - periodEndTime) / 86_400_000))
            : 0;
        const amount = safeNumber(period.totalAmountUsd);
        totalOutstandingUsd = round2(totalOutstandingUsd + amount);

        const bucket = buckets.find((candidate) => daysPastDue >= candidate.minDays && (candidate.maxDays === null || daysPastDue <= candidate.maxDays))
            ?? buckets[buckets.length - 1];
        bucket.totalUsd = round2(bucket.totalUsd + amount);
        bucket.count += 1;

        const existing = byOrgMap.get(period.organizationId) ?? {
            organizationId: period.organizationId,
            organizationName: period.organizationName,
            totalOutstandingUsd: 0,
            periodsCount: 0,
            oldestPeriodEnd: period.periodEnd,
            maxDaysPastDue: 0,
        };
        existing.totalOutstandingUsd = round2(existing.totalOutstandingUsd + amount);
        existing.periodsCount += 1;
        existing.maxDaysPastDue = Math.max(existing.maxDaysPastDue, daysPastDue);
        if (new Date(period.periodEnd).getTime() < new Date(existing.oldestPeriodEnd).getTime()) {
            existing.oldestPeriodEnd = period.periodEnd;
        }
        byOrgMap.set(period.organizationId, existing);
    }

    const byOrganization = Array.from(byOrgMap.values()).sort((a, b) => b.totalOutstandingUsd - a.totalOutstandingUsd);

    return { totalOutstandingUsd, totalOutstandingCount: pending.length, buckets, byOrganization };
}

// ------------------------------------------------------------------
// 4. Distribución de suscripciones + Top-N por MRR (Suscripciones)
// ------------------------------------------------------------------
export interface SubscriptionForDistribution extends SubscriptionForMrr {
    organizationName: string;
    planCode: string;
    planName: string;
}

export interface PlanDistributionRow {
    planCode: string;
    planName: string;
    count: number;
    mrrUsd: number;
}

export interface TopMrrOrganization {
    organizationId: string;
    organizationName: string;
    planCode: string;
    billingCycle: BillingCycle;
    mrrUsd: number;
}

export interface SubscriptionDistributionResult {
    byStatus: Record<SubscriptionStatus, number>;
    byPlan: PlanDistributionRow[];
    topByMrr: TopMrrOrganization[];
}

const ALL_SUBSCRIPTION_STATUSES: readonly SubscriptionStatus[] = ["active", "past_due", "suspended", "canceled"];

export function computeSubscriptionDistribution(
    subscriptions: SubscriptionForDistribution[],
    topN = 10,
): SubscriptionDistributionResult {
    const byStatus = ALL_SUBSCRIPTION_STATUSES.reduce((acc, status) => {
        acc[status] = 0;
        return acc;
    }, {} as Record<SubscriptionStatus, number>);
    for (const sub of subscriptions) {
        if (sub.status in byStatus) byStatus[sub.status] += 1;
    }

    const active = subscriptions.filter((sub) => sub.status === "active");
    const byPlanMap = new Map<string, PlanDistributionRow>();
    for (const sub of active) {
        const existing = byPlanMap.get(sub.planCode) ?? { planCode: sub.planCode, planName: sub.planName, count: 0, mrrUsd: 0 };
        existing.count += 1;
        existing.mrrUsd = round2(existing.mrrUsd + netMonthlyUsd(sub));
        byPlanMap.set(sub.planCode, existing);
    }
    const byPlan = Array.from(byPlanMap.values()).sort((a, b) => b.mrrUsd - a.mrrUsd);

    const topByMrr = active
        .map((sub) => ({
            organizationId: sub.organizationId,
            organizationName: sub.organizationName,
            planCode: sub.planCode,
            billingCycle: sub.billingCycle,
            mrrUsd: round2(netMonthlyUsd(sub)),
        }))
        .sort((a, b) => (b.mrrUsd !== a.mrrUsd ? b.mrrUsd - a.mrrUsd : a.organizationName.localeCompare(b.organizationName)))
        .slice(0, Math.max(0, topN));

    return { byStatus, byPlan, topByMrr };
}

// ------------------------------------------------------------------
// 5. Funnel de trial + conversión (Suscripciones)
// ------------------------------------------------------------------
export interface TrialForFunnel {
    status: TrialStatus;
}

export interface TrialFunnelResult {
    counts: Record<TrialStatus, number>;
    totalTrials: number;
    /** converted / (converted + expired); null si el denominador es 0 — el frontend debe mostrar "Sin datos", nunca 0%. */
    conversionRate: number | null;
}

const ALL_TRIAL_STATUSES: readonly TrialStatus[] = [
    "onboarding",
    "activation_pending",
    "trial_active",
    "payment_due",
    "payment_review",
    "converted",
    "expired",
    "cleanup_pending",
];

export function computeTrialFunnel(trials: TrialForFunnel[]): TrialFunnelResult {
    const counts = ALL_TRIAL_STATUSES.reduce((acc, status) => {
        acc[status] = 0;
        return acc;
    }, {} as Record<TrialStatus, number>);
    for (const trial of trials) {
        if (trial.status in counts) counts[trial.status] += 1;
    }
    const denominator = counts.converted + counts.expired;
    const conversionRate = denominator > 0 ? roundTo(counts.converted / denominator, 4) : null;
    return { counts, totalTrials: trials.length, conversionRate };
}

// ------------------------------------------------------------------
// 6. Uso facturable + impacto de descuentos (Uso y descuentos)
// ------------------------------------------------------------------
export interface BillingPeriodForUsage {
    includedQualifiedLeads: number;
    qualifiedLeadsCount: number;
    extraLeads: number;
    extrasAmountUsd: number;
    includedWhatsappMessages: number;
    whatsappMessagesCount: number;
    extraWhatsappMessages: number;
    whatsappExtrasAmountUsd: number;
}

export interface UsageSummary {
    totalIncluded: number;
    totalUsed: number;
    totalExtra: number;
    totalExtraRevenueUsd: number;
    /** totalUsed / totalIncluded * 100; 0 si totalIncluded es 0 (nunca división por cero). */
    utilizationPercent: number;
}

/** Único lugar con el monto real en USD del descuento aplicado — congelado en organization_subscriptions.discount_snapshot al momento del checkout. Solo cubre el pago inicial, no hay descuento recurrente por período. */
export interface SubscriptionDiscountSnapshot {
    organizationId: string;
    discountCode: string | null;
    discountLabel: string | null;
    amountUsd: number;
}

export interface BillingDiscountCatalogRow {
    id: string;
    code: string | null;
    label: string;
    discountType: string;
    value: number;
    appliesTo: string;
    isActive: boolean;
    redeemedCount: number;
    maxRedemptions: number | null;
}

export interface DiscountCatalogSummary extends BillingDiscountCatalogRow {
    /** redeemedCount / maxRedemptions * 100; null si maxRedemptions es null (sin tope, nunca "0%" ni "Infinity%"). */
    utilizationPercent: number | null;
}

export interface UsageAndDiscountResult {
    leads: UsageSummary;
    whatsapp: UsageSummary;
    totalInitialDiscountUsd: number;
    organizationsWithDiscountCount: number;
    catalog: DiscountCatalogSummary[];
}

function summarizeUsage(totalIncluded: number, totalUsed: number, totalExtra: number, totalExtraRevenueUsd: number): UsageSummary {
    const utilizationPercent = totalIncluded > 0 ? round2((totalUsed / totalIncluded) * 100) : 0;
    return { totalIncluded, totalUsed, totalExtra, totalExtraRevenueUsd: round2(totalExtraRevenueUsd), utilizationPercent };
}

export function computeUsageAndDiscountImpact(
    periods: BillingPeriodForUsage[],
    discountSnapshots: SubscriptionDiscountSnapshot[],
    discountCatalog: BillingDiscountCatalogRow[],
): UsageAndDiscountResult {
    let leadsIncluded = 0;
    let leadsUsed = 0;
    let leadsExtra = 0;
    let leadsRevenue = 0;
    let whatsappIncluded = 0;
    let whatsappUsed = 0;
    let whatsappExtra = 0;
    let whatsappRevenue = 0;

    for (const period of periods) {
        leadsIncluded += safeNumber(period.includedQualifiedLeads);
        leadsUsed += safeNumber(period.qualifiedLeadsCount);
        leadsExtra += safeNumber(period.extraLeads);
        leadsRevenue += safeNumber(period.extrasAmountUsd);
        whatsappIncluded += safeNumber(period.includedWhatsappMessages);
        whatsappUsed += safeNumber(period.whatsappMessagesCount);
        whatsappExtra += safeNumber(period.extraWhatsappMessages);
        whatsappRevenue += safeNumber(period.whatsappExtrasAmountUsd);
    }

    let totalInitialDiscountUsd = 0;
    let organizationsWithDiscountCount = 0;
    for (const snapshot of discountSnapshots) {
        const amount = safeNumber(snapshot.amountUsd);
        if (amount > 0) {
            totalInitialDiscountUsd = round2(totalInitialDiscountUsd + amount);
            organizationsWithDiscountCount += 1;
        }
    }

    const catalog: DiscountCatalogSummary[] = discountCatalog.map((row) => {
        const redeemed = safeNumber(row.redeemedCount);
        const max = row.maxRedemptions;
        const utilizationPercent = max === null || max === undefined
            ? null
            : max > 0
                ? Math.min(100, round2((redeemed / max) * 100))
                : 0;
        return { ...row, utilizationPercent };
    });

    return {
        leads: summarizeUsage(leadsIncluded, leadsUsed, leadsExtra, leadsRevenue),
        whatsapp: summarizeUsage(whatsappIncluded, whatsappUsed, whatsappExtra, whatsappRevenue),
        totalInitialDiscountUsd,
        organizationsWithDiscountCount,
        catalog,
    };
}

// ------------------------------------------------------------------
// 7. Estado de documentos fiscales (Documentos fiscales)
// ------------------------------------------------------------------
export interface TaxDocumentForStatus {
    status: TaxDocumentStatus;
    documentType: string;
    totalUsd: number;
    createdAt: string;
}

export interface TaxDocumentStatusResult {
    counts: Record<TaxDocumentStatus, number>;
    totalPendingIssueUsd: number;
    totalPendingIssueCount: number;
    oldestPendingIssueAt: string | null;
    byDocumentType: Record<string, number>;
}

const ALL_TAX_DOCUMENT_STATUSES: readonly TaxDocumentStatus[] = ["pending_issue", "issued", "sent", "failed", "voided"];

export function computeTaxDocumentStatus(documents: TaxDocumentForStatus[]): TaxDocumentStatusResult {
    const counts = ALL_TAX_DOCUMENT_STATUSES.reduce((acc, status) => {
        acc[status] = 0;
        return acc;
    }, {} as Record<TaxDocumentStatus, number>);
    const byDocumentType: Record<string, number> = {};
    let totalPendingIssueUsd = 0;
    let totalPendingIssueCount = 0;
    let oldestPendingIssueAt: string | null = null;

    for (const doc of documents) {
        if (doc.status in counts) counts[doc.status] += 1;
        byDocumentType[doc.documentType] = (byDocumentType[doc.documentType] ?? 0) + 1;
        if (doc.status === "pending_issue") {
            totalPendingIssueUsd = round2(totalPendingIssueUsd + safeNumber(doc.totalUsd));
            totalPendingIssueCount += 1;
            if (!oldestPendingIssueAt || new Date(doc.createdAt).getTime() < new Date(oldestPendingIssueAt).getTime()) {
                oldestPendingIssueAt = doc.createdAt;
            }
        }
    }

    return { counts, totalPendingIssueUsd, totalPendingIssueCount, oldestPendingIssueAt, byDocumentType };
}
