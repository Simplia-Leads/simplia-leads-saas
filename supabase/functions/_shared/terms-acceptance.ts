// Gemelo en Deno de src/domain/billing/termsAcceptance.ts (las Edge Functions no
// pueden importar desde src/). La sección 49 de SL-LEGAL-001 v1.0 exige conservar
// el texto exacto de la casilla dentro del registro de aceptación; este es el que
// se guarda en terms_acceptances.metadata y legal_acceptances.metadata.
//
// La paridad entre ambos archivos la verifica tests/features/termsDocumentParity.test.mjs.

export const TERMS_ACCEPTANCE_CHECKBOX_TEXT =
    "Confirmo que he leído y acepto los Términos y Condiciones de SimpliaLeads. Declaro que tengo autorización suficiente para aceptar estos documentos en nombre de la empresa registrada, y entiendo que la activación del servicio puede depender de la validación de pago, entrega de información, configuración técnica y aprobación interna de Simplia.";

/** `code` de SL-LEGAL-002 en `public.terms_documents`. Espejo en `src/domain/billing/termsAcceptance.ts`. */
export const SQL_TERMS_DOCUMENT_CODE = "simplialeads-sql-calificado";
