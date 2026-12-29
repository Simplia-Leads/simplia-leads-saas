/**
 * Qué acciones de `onboarding-bre-api` quedan en Actividad (`organization_action_log`, 2026-12-27).
 *
 * Antes la configuración inicial y Asistente de Ventas no dejaban nada ahí: un cambio de preguntas, de catálogo o del
 * prompt no tenía a nadie al lado. Ahora cada acción que escribe y que pide una persona deja una fila: quién la hizo
 * y, si fue Simplia, a nombre de qué administrador (`x-acting-for-user`; Actividad dice «Simplia, en nombre de X»).
 * Sin datos crudos: solo la acción y el proyecto.
 *
 * Toda acción de la función está en una de las dos listas, con su motivo si no se audita: una acción nueva sin
 * clasificar hace fallar `tests/features/onboardingAudit.test.mjs`.
 */

/** Escriben algo y las pide una persona (dueño, administrador o Simplia). */
export const ONBOARDING_AUDITED_ACTIONS = new Set([
    "create_project",
    "save_coordination_request",
    "save_sources",
    "start_scrape",
    "retry_source",
    "save_context_answer",
    "save_context_field",
    "save_internal_data",
    "finalize_base_context",
    "save_operational_objective",
    "save_locations",
    "save_agenda_config",
    "save_catalog_items",
    "create_catalog_upload",
    "register_catalog_document",
    "delete_catalog_document",
    "reindex_catalog",
    "save_qualifying_tree",
    "save_qualifying_flow",
    "save_lead_capture_fields",
    "save_conversation_options",
    "save_style_preference",
    "generate_bot_version",
    "save_prompt_candidate",
    "save_matcher_candidate",
    "regenerate_bot_settings",
    "update_bot_settings_module",
    "publish_prompt_version",
    "rollback_prompt_version",
    "toggle_bot_enabled",
    "update_response_wait",
    "update_service_hours",
]);

/** Las que no se auditan aquí, y por qué. */
export const ONBOARDING_UNAUDITED_ACTIONS: Record<string, string> = {
    claim_catalog_job: "La llama el worker del catálogo, no una persona.",
    submit_catalog_chunks: "La llama el worker del catálogo, no una persona.",
    fail_catalog_document: "La llama el worker del catálogo, no una persona.",
    complete_catalog_job: "La llama el worker del catálogo, no una persona.",
    claim_worker_job: "La llama el worker del rastreo, no una persona.",
    get_worker_normalization_documents: "La llama el worker del rastreo, no una persona.",
    register_discovered_sources: "La llama el worker del rastreo, no una persona.",
    update_worker_progress: "La llama el worker del rastreo, no una persona.",
    complete_worker_job: "La llama el worker del rastreo, no una persona.",
    fail_worker_job: "La llama el worker del rastreo, no una persona.",
    record_appointment_status_event: "Es una acción sobre un lead: ya deja su propia fila (mark_appointment_*).",
    list_projects: "Solo lectura.",
    list_company_admins: "Solo lectura.",
    get_project: "Solo lectura.",
    estimate_bot_cost: "Solo lectura.",
    get_dynamic_questions: "Solo lectura.",
    get_sql_terms: "Solo lectura.",
    get_bot_settings: "Solo lectura.",
    compare_prompt_versions: "Solo lectura.",
};

/** El resultado de Actividad según la respuesta, igual que `auditedAction()`. */
export const onboardingAuditResult = (status: number): "success" | "failure" | "denied" =>
    status === 401 || status === 403 ? "denied" : status >= 200 && status < 300 ? "success" : "failure";
