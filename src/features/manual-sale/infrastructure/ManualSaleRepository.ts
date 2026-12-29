import { leadWorkflowClient } from "@/infrastructure/supabase/LeadWorkflowClient";
import type { BulkSubmitResult } from "@/application/lead-workflow/ports";
import type { ManualSaleRowInput } from "@/domain/lead/leadBulkRules";

/**
 * Guarda ventas manuales por `lead-workflow-api` (acción `manual_sale`): un administrador las guarda al momento y
 * un asesor las manda a aprobación. Ya no se llama a la RPC de venta manual desde el navegador: el servidor
 * valida otra vez cada fila, escribe la venta, la manda al Historial del responsable y deja el registro de Actividad.
 */
export const manualSaleRepository = {
    submit(rows: ManualSaleRowInput[]): Promise<BulkSubmitResult> {
        return leadWorkflowClient.submitManualSales(rows);
    },
};
