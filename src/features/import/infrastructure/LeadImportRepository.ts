import { leadWorkflowClient } from "@/infrastructure/supabase/LeadWorkflowClient";
import type { BulkSubmitResult } from "@/application/lead-workflow/ports";
import type { ImportLeadRowInput } from "@/domain/lead/leadBulkRules";

/**
 * Importa leads por `lead-workflow-api` (acción `import_leads`): un administrador los importa al momento y un asesor
 * manda una solicitud de aprobación. El navegador ya no escribe leads: el servidor valida otra vez cada fila, cruza
 * con los leads que ya existen (primero por teléfono, luego por correo) y deja cada lead en «Leads por atender» del
 * asesor elegido, con la etiqueta `gestion_humana`.
 */
export const leadImportRepository = {
    submit(rows: ImportLeadRowInput[], options: { defaultCallingCode?: string } = {}): Promise<BulkSubmitResult> {
        return leadWorkflowClient.submitLeadImport(rows, options);
    },
};
