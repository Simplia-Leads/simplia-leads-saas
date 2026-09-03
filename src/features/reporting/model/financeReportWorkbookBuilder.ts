import * as xlsx from "xlsx";
import { appendAoaSheet, appendJsonSheet } from "./reportWorkbookBuilders";
import type {
    MrrArrSnapshot,
    ReceivablesAgingResult,
    RevenueTrendPoint,
    SubscriptionDistributionResult,
    TaxDocumentStatusResult,
    TrialFunnelResult,
    UsageAndDiscountResult,
} from "@/features/admin/model/types";

export interface FinanceReportInput {
    mrrSnapshot: MrrArrSnapshot;
    revenueTrend: RevenueTrendPoint[];
    receivablesAging: ReceivablesAgingResult;
    subscriptionDistribution: SubscriptionDistributionResult;
    trialFunnel: TrialFunnelResult;
    usageAndDiscounts: UsageAndDiscountResult;
    taxDocumentsStatus: TaxDocumentStatusResult;
}

/** Un workbook de 6 hojas, mismo orden que las sub-pestañas de Métricas — snapshot completo, sin filtro de fecha (el botón vive fuera de cualquier sub-tab). */
export function buildFinanceReportWorkbook(input: FinanceReportInput): xlsx.WorkBook {
    const workbook = xlsx.utils.book_new();

    appendAoaSheet(workbook, [
        ["Métrica", "Valor"],
        ["MRR (USD)", input.mrrSnapshot.mrrUsd],
        ["ARR (USD)", input.mrrSnapshot.arrUsd],
        ["Organizaciones activas", input.mrrSnapshot.activeOrganizationsCount],
        ["Ingreso promedio por cuenta (USD)", input.mrrSnapshot.averageRevenuePerAccountUsd],
        ["Total en mora (USD)", input.receivablesAging.totalOutstandingUsd],
        ["Períodos pendientes", input.receivablesAging.totalOutstandingCount],
        ["Tasa de conversión de prueba gratuita", input.trialFunnel.conversionRate ?? "Sin datos"],
        ["Documentos fiscales pendientes de emitir", input.taxDocumentsStatus.totalPendingIssueCount],
    ], "Resumen");

    appendJsonSheet(
        workbook,
        input.revenueTrend.length > 0
            ? input.revenueTrend.map((point) => ({
                "Semana (inicio)": point.weekStart,
                "Base (USD)": point.baseAmountUsd,
                "Extras leads (USD)": point.extraLeadsAmountUsd,
                "Extras WhatsApp (USD)": point.extraWhatsappAmountUsd,
                "Total facturado (USD)": point.totalBilledUsd,
                "Total cobrado (USD)": point.totalCollectedUsd,
                "Períodos cerrados": point.periodsClosedCount,
            }))
            : [{ "Sin datos": "No hay períodos de facturación cerrados todavía" }],
        "Ingresos",
    );

    appendJsonSheet(
        workbook,
        input.receivablesAging.byOrganization.length > 0
            ? input.receivablesAging.byOrganization.map((row) => ({
                "Negocio": row.organizationName,
                "Monto pendiente (USD)": row.totalOutstandingUsd,
                "Períodos": row.periodsCount,
                "Días de mora máximos": row.maxDaysPastDue,
                "Período más antiguo": row.oldestPeriodEnd,
            }))
            : [{ "Sin datos": "No hay cartera vencida" }],
        "Cobranza",
    );

    appendJsonSheet(
        workbook,
        input.subscriptionDistribution.topByMrr.length > 0
            ? input.subscriptionDistribution.topByMrr.map((row) => ({
                "Negocio": row.organizationName,
                "Plan": row.planCode,
                "Ciclo": row.billingCycle === "annual" ? "Anual" : "Mensual",
                "MRR (USD)": row.mrrUsd,
            }))
            : [{ "Sin datos": "No hay organizaciones activas" }],
        "Suscripciones",
    );

    appendAoaSheet(workbook, [
        ["Uso", "Incluido", "Usado", "Extra", "Ingreso por extras (USD)", "% utilización"],
        [
            "Leads calificados",
            input.usageAndDiscounts.leads.totalIncluded,
            input.usageAndDiscounts.leads.totalUsed,
            input.usageAndDiscounts.leads.totalExtra,
            input.usageAndDiscounts.leads.totalExtraRevenueUsd,
            input.usageAndDiscounts.leads.utilizationPercent,
        ],
        [
            "Mensajes WhatsApp",
            input.usageAndDiscounts.whatsapp.totalIncluded,
            input.usageAndDiscounts.whatsapp.totalUsed,
            input.usageAndDiscounts.whatsapp.totalExtra,
            input.usageAndDiscounts.whatsapp.totalExtraRevenueUsd,
            input.usageAndDiscounts.whatsapp.utilizationPercent,
        ],
    ], "Uso y descuentos");

    appendAoaSheet(workbook, [
        ["Estado", "Cantidad"],
        ...Object.entries(input.taxDocumentsStatus.counts),
        ["Total pendiente de emitir (USD)", input.taxDocumentsStatus.totalPendingIssueUsd],
    ], "Documentos fiscales");

    return workbook;
}
