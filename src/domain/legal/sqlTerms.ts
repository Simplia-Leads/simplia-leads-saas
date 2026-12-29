/**
 * SL-LEGAL-002 («Términos y Condiciones de SQL calificado»), tal como lo entrega la acción `get_sql_terms` de
 * `onboarding-bre-api`.
 *
 * No hay aceptación por negocio (decisión del dueño, 2026-12-22): estar dentro de la app cuenta como haber aceptado los
 * términos, y el documento lo dice en su §11 («al mantener activa tu cuenta aceptas estas reglas»). `effectiveAt` es la
 * frontera de cobro v2 → v3, una sola fecha global (`billing_settings.sql_rule.v3.effective_at`).
 */
export interface SqlTermsDocument {
    code: string;
    version: string;
    title: string;
    contentMd: string;
    effectiveAt: string | null;
}

export interface SqlTerms {
    document: SqlTermsDocument | null;
    effectiveAt: string | null;
}
