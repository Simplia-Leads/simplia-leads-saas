import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import * as xlsx from "xlsx";
import { format } from "date-fns";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
    getFinanceMrrSnapshot,
    getFinanceReceivablesAging,
    getFinanceRevenueTrend,
    getFinanceSubscriptionDistribution,
    getFinanceTaxDocumentsStatus,
    getFinanceTrialFunnel,
    getFinanceUsageAndDiscounts,
} from "@/infrastructure/supabase/AdminPortalClient";
import { buildFinanceReportWorkbook } from "@/features/reporting/model/financeReportWorkbookBuilder";

/** Snapshot completo (sin filtro de fecha) — vive fuera de las sub-pestañas, así que no depende del rango que alguna de ellas tenga seleccionado. */
export const FinanceReportExportButton = () => {
    const queryClient = useQueryClient();
    const [isExporting, setIsExporting] = useState(false);

    const handleExport = async () => {
        setIsExporting(true);
        try {
            const [mrrSnapshot, revenueTrend, receivables, subscriptionDistribution, trialFunnel, usageAndDiscounts, taxDocumentsStatus] = await Promise.all([
                queryClient.ensureQueryData({ queryKey: ["admin", "finance", "mrr-snapshot"], queryFn: getFinanceMrrSnapshot }),
                queryClient.ensureQueryData({ queryKey: ["admin", "finance", "revenue-trend", null, null], queryFn: () => getFinanceRevenueTrend() }),
                queryClient.ensureQueryData({ queryKey: ["admin", "finance", "receivables-aging"], queryFn: getFinanceReceivablesAging }),
                queryClient.ensureQueryData({ queryKey: ["admin", "finance", "subscription-distribution"], queryFn: () => getFinanceSubscriptionDistribution() }),
                queryClient.ensureQueryData({ queryKey: ["admin", "finance", "trial-funnel"], queryFn: getFinanceTrialFunnel }),
                queryClient.ensureQueryData({ queryKey: ["admin", "finance", "usage-discounts", null, null], queryFn: () => getFinanceUsageAndDiscounts() }),
                queryClient.ensureQueryData({ queryKey: ["admin", "finance", "tax-documents-status"], queryFn: getFinanceTaxDocumentsStatus }),
            ]);

            const workbook = buildFinanceReportWorkbook({
                mrrSnapshot,
                revenueTrend,
                receivablesAging: receivables.aging,
                subscriptionDistribution,
                trialFunnel,
                usageAndDiscounts,
                taxDocumentsStatus,
            });
            xlsx.writeFile(workbook, `Reporte_Financiero_SimpliaLeads_${format(new Date(), "yyyyMMdd_HHmmss")}.xlsx`);
            toast.success("Reporte financiero exportado.");
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "No se pudo exportar el reporte financiero.");
        } finally {
            setIsExporting(false);
        }
    };

    return (
        <Button variant="outline" size="sm" disabled={isExporting} onClick={() => void handleExport()}>
            {isExporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
            Exportar reporte financiero
        </Button>
    );
};

export default FinanceReportExportButton;
