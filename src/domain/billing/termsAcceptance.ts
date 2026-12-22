// Texto exacto de la casilla de aceptación de los Términos y Condiciones.
//
// La sección 48 de SL-LEGAL-001 v1.0 fija el texto de la casilla, y la sección 49
// exige conservar ese mismo texto dentro del registro de aceptación. Por eso no es
// una cadena suelta dentro del JSX: la pinta el checkout y la guarda el backend en
// terms_acceptances.metadata / legal_acceptances.metadata, y si las dos copias se
// separan el registro deja de probar lo que el cliente realmente leyó.
//
// Su gemelo de Deno es supabase/functions/_shared/terms-acceptance.ts (las Edge
// Functions no pueden importar desde src/). tests/features/termsDocumentParity.test.mjs
// compara ambos archivos.

export const TERMS_ACCEPTANCE_CHECKBOX_TEXT =
    "Confirmo que he leído y acepto los Términos y Condiciones de SimpliaLeads. Declaro que tengo autorización suficiente para aceptar estos documentos en nombre de la empresa registrada, y entiendo que la activación del servicio puede depender de la validación de pago, entrega de información, configuración técnica y aprobación interna de Simplia.";

/**
 * Casilla de SL-LEGAL-002 («Términos y Condiciones de SQL calificado», §11), que el negocio marca una sola vez al
 * guardar sus preguntas y datos. Es la frontera de cobro: desde esa aceptación sus SQLs se cuentan con la regla v3
 * (`public.qualified_sql_terms_accepted_at`), y antes con la v2. Mismo trato que la casilla del checkout: la pinta la
 * app, la guarda `onboarding-bre-api` en `legal_acceptances.metadata.acceptance_text` y el documento la contiene
 * literalmente, para que el registro pruebe lo que el negocio leyó.
 */
export const SQL_TERMS_ACCEPTANCE_CHECKBOX_TEXT =
    "Confirmo que he leído y acepto los Términos y Condiciones de SQL calificado de SimpliaLeads, y entiendo que desde ahora mis SQLs se cuentan y se cobran conforme a este documento. Declaro que tengo autorización suficiente para aceptarlo en nombre de la empresa registrada.";

/** `code` de SL-LEGAL-002 en `public.terms_documents`. Espejo en `_shared/terms-acceptance.ts`. */
export const SQL_TERMS_DOCUMENT_CODE = "simplialeads-sql-calificado";
