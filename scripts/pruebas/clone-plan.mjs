// Plan de la copia de negocios de producción a pruebas (docs/operacion/ENTORNO_DE_PRUEBAS.md §15).
//
// Puro: sin red ni base de datos. Lo usan scripts/pruebas/clonar-negocios.mjs (la herramienta) y
// tests/features/cloneOrganizationsPlan.test.mjs.
//
// Reglas que este archivo fija:
//   - Solo se copian los 4 negocios que se mudan a pruebas (CLONE_ORGANIZATIONS). Ninguno más.
//   - Toda tabla de un negocio (con organization_id o project_id, o colgada de una tabla que se copia)
//     tiene que estar en TABLE_PLAN, copiada o con el motivo de no copiarla. Una tabla nueva sin decidir
//     detiene la herramienta.
//   - Nunca se copian secretos, colas de envío, audiencias de campañas ni tokens de invitación o checkout.
//   - La escritura en pruebas va con session_replication_role = replica (sin disparadores ni llaves foráneas),
//     así que la integridad la garantiza enforceIntegrity antes de escribir: una referencia opcional a algo
//     que no se copió queda en null y una obligatoria hace que la fila no se copie. Todo queda en el informe.

import { readFileSync } from "node:fs";
import createJiti from "jiti";

// La misma lista de secretos que chatwoot-sync quita al guardar una bandeja (una sola fuente).
const { redactChatwootSecrets } = createJiti(import.meta.url)("../../supabase/functions/_shared/chatwoot-secrets.ts");

export const CLONE_ORGANIZATIONS = Object.freeze({
    "c4db1264-cb2a-4abe-ad25-df2381ba3dd4": "Prodeseg Test",
    "d63c8c91-2886-4cde-bf2e-5ab654491e8e": "Test 100",
    "50721c72-15b7-446d-991c-91b8eba96b64": "Test 4",
    "2a7e8686-fdac-4d1a-80f6-e6793804636c": "testpayhone",
});

export const CATALOG_SCHEMAS = Object.freeze(["public", "cw", "bre"]);
export const AUTH_USERS = "auth.users";
export const TENANT_KEY_COLUMNS = Object.freeze(["organization_id", "project_id"]);

export class ClonePlanError extends Error {
    constructor(message) {
        super(message);
        this.name = "ClonePlanError";
    }
}

// ---------------------------------------------------------------------------------------------------------
// Qué se copia
// ---------------------------------------------------------------------------------------------------------

const byOrganization = { by: "organization", column: "organization_id" };
const byProject = { by: "project", column: "project_id" };
const byParent = (column, parent, parentColumn = "id") => ({ by: "parent", column, parent, parentColumn });
const byUser = (column) => ({ by: "user", column });
/**
 * Por negocio y, además, las filas que apuntan las tablas copiadas de `referencedBy` ([tabla, columna]),
 * aunque no tengan negocio. Caso real (2026-12-12): un checkout hecho antes de crear el negocio tiene
 * organization_id vacío; leído solo por negocio no viajaba, enforceIntegrity dejaba en null el
 * checkout_intent_id de sus pagos y la escritura chocaba con payment_intents_single_origin_check.
 */
const byOrganizationOrReferenced = (referencedBy) => ({
    ...byOrganization,
    referencedBy: Object.freeze(referencedBy.map(([table, column]) => Object.freeze({ table, column }))),
});

const copy = (scope, extra = {}) => Object.freeze({ mode: "copy", scope: Object.freeze(scope), ...extra });
const skip = (reason) => Object.freeze({ mode: "skip", reason });

/**
 * Cambios de una tabla al copiarla: filas que no viajan (`keep` devuelve false), columnas que no viajan
 * (toman su valor por defecto) y valores fijos.
 */
const transform = (why, { keep = () => true, omit = [], set = () => ({}) } = {}) => (
    { transform: Object.freeze({ why, keep, omit, set }) }
);

// n8n es el mismo en los dos entornos (decisión del dueño, 2026-12-10): lo que separa a pruebas son sus
// propias rutas de webhook y sus propios flujos. El mapa ruta de producción → ruta de pruebas es el de
// n8n/environments/pruebas.json, que n8nEnvironmentVariant.test.mjs compara con BOT_WEBHOOK_PATHS.
const STAGING_N8N_MAP = JSON.parse(readFileSync(new URL("../../n8n/environments/pruebas.json", import.meta.url), "utf8"));
export const STAGING_WEBHOOK_PATHS = Object.freeze({ ...STAGING_N8N_MAP.webhookPaths });

/** La fila `n8n` de integration_project_ids, con la ruta de pruebas. Una ruta desconocida detiene la copia. */
export const toStagingN8nMapping = (row, paths = STAGING_WEBHOOK_PATHS) => {
    if (row.integration !== "n8n") return {};
    const stagingPath = paths[row.external_project_id];
    if (!stagingPath) {
        throw new ClonePlanError(
            `integration_project_ids: la ruta de n8n «${row.external_project_id}» no está en n8n/environments/pruebas.json. ` +
            "Copiarla dejaría a pruebas apuntando al flujo de producción.",
        );
    }
    const metadata = row.metadata && typeof row.metadata === "object" ? { ...row.metadata } : {};
    if (typeof metadata.webhookUrl === "string") {
        metadata.webhookUrl = metadata.webhookUrl.replace(`/webhook/${row.external_project_id}`, () => `/webhook/${stagingPath}`);
    }
    return { external_project_id: stagingPath, metadata };
};

const PAUSABLE_CAMPAIGN_STATUSES = new Set(["scheduled", "sending"]);

export const TABLE_PLAN = Object.freeze({
    // --- Identidad del negocio ---------------------------------------------------------------------------
    "public.organizations": copy({ by: "self", column: "id" }),
    "public.organization_members": copy(byOrganization),
    "public.organization_member_groups": copy(byOrganization),
    "public.organization_member_lead_settings": copy(byOrganization),
    "public.organization_member_products": copy(byOrganization),
    "public.organization_invitations": skip("invitaciones con token: una de producción no debe aceptarse en pruebas"),
    "public.organization_member_email_changes": skip("tokens de un solo uso para confirmar un correo nuevo"),
    "public.staging_team_email_recipients": skip("la lee solo la guarda de correo de pruebas: en producción no decide nada"),
    "public.user_profiles": copy(byUser("id")),
    "public.internal_role_assignments": copy(byUser("user_id")),

    // --- Conexiones e integraciones -----------------------------------------------------------------------
    "public.organization_chatwoot_accounts": copy(byOrganization, transform(
        "pruebas genera su propio token de ruta y crea su webhook al conectar (chatwoot-sync)",
        { omit: ["webhook_route_token"], set: () => ({ webhook_routed_at: null }) },
    )),
    "public.organization_integration_secrets": skip("secretos: el dueño los carga en pruebas"),
    "public.organization_integration_providers": copy(byOrganization),
    "public.organization_channels": copy(byOrganization),
    "public.organization_channel_bot_settings": copy(byOrganization),
    "public.channel_off_notices": skip("registro de avisos ya mandados a clientes reales"),
    "public.website_whatsapp_invites": skip("registro de invitaciones a WhatsApp ya mandadas a clientes reales"),
    "public.organization_onboarding_channels": copy(byOrganization),
    "public.organization_whatsapp_cloud_accounts": copy(byOrganization),
    "public.organization_pending_meta_configs": skip("guarda un token de Meta en claro"),
    "public.organization_openai_bot_key_state": skip("estado de la clave de OpenAI de producción; pruebas prueba la suya"),
    "public.organization_notification_settings": copy(byOrganization),
    "public.organization_payment_settings": copy(byOrganization),
    "public.organization_email_sending_state": copy(byOrganization),
    "public.integration_project_ids": copy(byOrganization, transform(
        "n8n es el mismo en los dos entornos: la fila google_calendar_oauth guarda el id de una credencial de producción"
        + " en n8n-padre (guardar Google en pruebas la sobrescribiría), así que no viaja y pruebas crea la suya al reconectar;"
        + " la fila n8n pasa a la ruta de webhook de pruebas",
        { keep: (row) => row.integration !== "google_calendar_oauth", set: (row) => toStagingN8nMapping(row) },
    )),
    "cw.meta_ads_configs": copy(byOrganization, transform(
        "sin token y apagado: Meta se reconecta en pruebas",
        { set: () => ({ access_token: null, enabled: false }) },
    )),
    "cw.meta_capi_configs": copy(byOrganization, transform(
        "sin token y apagado: CAPI en pruebas solo con código de evento de prueba",
        { set: () => ({ access_token: null, enabled: false, sweeper_enabled: false, sweeper_lead_enabled: false }) },
    )),
    "cw.meta_capi_events": skip("cola y registro de envíos a Meta de producción"),

    // --- Facturación ----------------------------------------------------------------------------------------
    "public.organization_subscriptions": copy(byOrganization),
    "public.organization_trials": copy(byOrganization),
    "public.organization_billing_periods": copy(byOrganization),
    "public.organization_billing_profiles": copy(byOrganization),
    "public.organization_billing_profile_audit": copy(byOrganization),
    "public.organization_assigned_discounts": copy(byOrganization),
    "public.checkout_intents": copy(byOrganizationOrReferenced([
        ["public.organization_subscriptions", "source_checkout_intent_id"],
        ["public.payment_intents", "checkout_intent_id"],
        ["public.payment_proofs", "checkout_intent_id"],
        ["public.payment_reviews", "checkout_intent_id"],
        ["public.tax_documents", "checkout_intent_id"],
        ["public.organization_one_time_charges", "source_checkout_intent_id"],
    ])),
    "public.checkout_access_tokens": skip("tokens de acceso al checkout"),
    "public.organization_one_time_charges": copy(byOrganization),
    "public.payment_intents": copy(byOrganization),
    "public.payment_proofs": copy(byOrganization),
    "public.payment_reviews": copy(byParent("payment_intent_id", "public.payment_intents")),
    "public.provider_webhook_events": skip("registro de webhooks de PayPhone de producción"),
    "public.tax_documents": copy(byOrganization),
    "public.billing_qualified_leads": copy(byOrganization),
    "public.billing_appointment_decisions": copy(byOrganization),
    "public.qualification_sql_events": copy(byOrganization),
    "public.billing_sql_decisions": copy(byOrganization),
    "public.qualified_sql_objections": copy(byOrganization),
    "public.qualification_billing_events": copy(byOrganization),
    "public.billing_charge_attempts": skip("cobranza: en pruebas corre en ensayo y empieza de cero"),
    "public.billing_collection_cases": skip("cobranza: en pruebas corre en ensayo y empieza de cero"),
    "public.billing_dunning_holds": skip("cobranza: en pruebas corre en ensayo y empieza de cero"),
    "public.billing_inbound_messages": skip("cobranza: en pruebas corre en ensayo y empieza de cero"),
    "public.billing_notification_deliveries": skip("cola de avisos de cobro"),
    "public.partner_referrals": skip("Partners está apagado en pruebas"),

    // --- Prueba gratuita y textos legales: evidencia de producción --------------------------------------
    "public.trial_identity_registry": skip("memoria antiabuso de producción"),
    "public.trial_lifecycle_events": skip("registro de producción"),
    "public.trial_cleanup_events": skip("registro de producción"),
    "public.trial_registration_requests": skip("solicitudes de registro de producción"),
    "public.legal_acceptances": skip("evidencia legal de producción"),
    "public.terms_acceptances": skip("evidencia legal de producción"),
    "public.audit_events": skip("auditoría del equipo de Simplia en producción"),
    "public.customer_service_notice_targets": skip("avisos de servicio de producción"),
    "public.mkt_contacts": skip("marketing interno de Simplia"),

    // --- Onboarding y asistente (bre) ---------------------------------------------------------------------
    "bre.projects": copy(byOrganization),
    "bre.project_members": copy(byProject),
    "bre.agenda_configs": copy(byProject),
    "bre.ai_runs": copy(byProject),
    "bre.audit_logs": copy(byProject),
    "bre.catalog_ingestion_runs": copy(byProject),
    "bre.catalog_documents": copy(byProject),
    "bre.catalog_items": copy(byProject),
    "bre.catalog_chunks": copy(byProject),
    "bre.context_fields": copy(byProject),
    "bre.field_evidence": copy(byParent("context_field_id", "bre.context_fields")),
    "bre.filter_rules": copy(byProject),
    "bre.lead_capture_fields": copy(byProject),
    "bre.locations": copy(byProject),
    "bre.lopdp_config": copy(byProject),
    "bre.matcher_versions": copy(byProject),
    "bre.onboarding_coordination_requests": copy(byOrganization),
    "bre.operational_objectives": copy(byProject),
    "bre.prompt_versions": copy(byProject),
    "bre.prompt_blocks": copy(byProject),
    "bre.qualifying_config": copy(byProject),
    "bre.qualifying_questions": copy(byProject),
    "bre.qualifying_options": copy(byProject),
    "bre.scrape_runs": copy(byProject),
    "bre.sources": copy(byProject),
    "bre.scrape_source_runs": copy(byParent("run_id", "bre.scrape_runs")),
    "bre.source_documents": copy(byProject),
    "bre.section_answers": copy(byProject),
    "bre.service_hours": copy(byProject),
    "bre.style_preferences": copy(byProject),
    "bre.technical_review_queue": copy(byProject),
    "bre.template_overrides": copy(byProject),
    "bre.validation_runs": copy(byProject),

    // --- Conversaciones (cw) ------------------------------------------------------------------------------
    "cw.inboxes_v2": copy(byOrganization, transform(
        "sin los secretos que Chatwoot da a un administrador (token de WhatsApp Cloud, hmac_token, secret):"
        + " producción los guardó en raw_payload hasta la migración 20261211140000",
        { set: (row) => ({ raw_payload: redactChatwootSecrets(row.raw_payload) }) },
    )),
    "cw.teams_v2": copy(byOrganization),
    "cw.label_catalog_v2": copy(byOrganization),
    "cw.attribute_definitions_v2": copy(byOrganization),
    "cw.dashboard_tag_settings": copy(byOrganization),
    "cw.contacts_current_v2": copy(byOrganization),
    "cw.contact_inboxes_v2": copy(byOrganization),
    "cw.conversations_current_v2": copy(byOrganization),
    "cw.messages_v2": copy(byOrganization),
    "cw.conversation_label_events_v2": copy(byOrganization),
    "cw.conversation_attribute_history_v2": copy(byOrganization),
    "cw.reporting_events_v2": copy(byOrganization),
    "cw.conversation_source_tombstones": copy(byOrganization),
    "cw.contact_purge_tombstones": copy(byOrganization),
    // La migración 20260504190000 solo concedió estas dos a authenticated: service_role (la llave con que
    // se lee producción) recibe 403. Tienen 0 filas en producción (2026-12-11) y son el registro de una
    // importación de Excel ya hecha, no datos que pruebas necesite.
    "cw.import_batches": skip("registro de importaciones de Excel: service_role no puede leerlo en producción y tiene 0 filas"),
    "cw.import_batch_errors": skip("errores de esas importaciones: misma razón que cw.import_batches"),
    "cw.qa_conversation_fixtures": copy(byOrganization),
    "cw.automated_reports": copy(byOrganization, transform(
        "los reportes programados quedan apagados en pruebas",
        { set: () => ({ is_active: false }) },
    )),
    "cw.automated_report_runs": copy(byOrganization),
    "cw.n8n_chat_histories": copy(byOrganization),
    "cw.n8n_followups_sent": copy(byOrganization),
    "cw.scheduled_appointments": copy(byOrganization),
    "cw.n8n_error_logs": skip("registro de errores; las filas viejas pueden guardar credenciales"),
    "cw.raw_ingest_v2": skip("registro crudo de webhooks de producción"),
    "cw.sync_runs_v2": skip("registro de sincronizaciones de producción"),
    "cw.sync_cursor_v2": skip("pruebas hace su propio barrido completo"),
    "cw.conversation_inventory_state": skip("lo reconstruye el primer barrido de pruebas"),
    "cw.archive_runs": skip("registro del archivado de producción"),
    "cw.archive_watermarks": skip("lo reconstruye el archivado de pruebas"),

    // --- Asistente, calificación y leads ------------------------------------------------------------------
    "public.n8n_chat_histories": copy(byOrganization),
    "public.n8n_followups_sent": copy(byOrganization),
    "public.n8n_error_logs": skip("registro de errores; las filas viejas pueden guardar credenciales"),
    "public.bot_event_deliveries": skip("cola de entregas al asistente: en pruebas se reenviarían y llamarían al modelo"),
    "public.scheduled_appointments": copy(byOrganization),
    "public.assistant_incidents": copy(byOrganization),
    "public.qualification_requests": copy(byOrganization),
    "public.qualification_turns": copy(byParent("request_id", "public.qualification_requests")),
    "public.qualification_field_turns": copy(byParent("request_id", "public.qualification_requests")),
    "public.qualification_handoff_offers": copy(byOrganization),
    "public.qualification_handoff_notifications": skip("cola de correos de derivación"),
    "public.qualification_runtime_alerts": copy(byOrganization),
    "public.qualification_runtime_rollouts": copy(byOrganization),
    "public.lead_request_values": copy(byParent("request_id", "public.qualification_requests")),
    "public.lead_request_files": copy(byParent("request_id", "public.qualification_requests")),
    "public.lead_qualifying_answers": copy(byOrganization),
    "public.lead_sql_classifications": copy(byOrganization),
    "public.lead_appointment_status_events": copy(byOrganization),
    "public.lead_assignments": copy(byOrganization),
    "public.lead_attend_outcomes": copy(byOrganization),
    "public.lead_availability_requests": copy(byOrganization),
    "public.lead_human_replies": copy(byOrganization),
    "public.lead_ad_attributions": copy(byOrganization),
    "public.lead_team_notices": skip("cola de avisos al equipo"),
    "public.lead_history_entries": skip("registro de gestión de clientes reales: el Historial de cada asesor"),
    "public.lead_approval_requests": skip("registro de gestión de clientes reales: solicitudes y decisiones"),
    "public.followup_enrollments": skip("registro de gestión de clientes reales: inscripciones al seguimiento automático"),
    "public.lead_attend_reminders": skip("registro de correos de recordatorio ya enviados a asesores"),
    "public.lead_attend_reminder_checks": skip("agenda de revisiones del recordatorio: el barrido la rehace sola"),
    "public.lead_inbox_reads": skip("marcas de leído de cada persona: en pruebas nacen al abrir cada lead"),
    "public.lead_payment_intents": copy(byOrganization),
    "public.lead_payment_events": copy(byOrganization),
    "public.lead_payment_proofs": copy(byOrganization),
    "public.lead_payment_webhook_events": copy(byOrganization),
    "public.lead_sales_documents": copy(byOrganization),
    "public.n8n_lead_payments_sent": copy(byParent("lead_payment_intent_id", "public.lead_payment_intents")),

    // --- Campañas ---------------------------------------------------------------------------------------------
    "public.organization_campaign_settings": copy(byOrganization, transform(
        "el seguimiento automático queda apagado en pruebas",
        { set: () => ({ enabled: false, enabled_at: null }) },
    )),
    "public.campaigns": copy(byOrganization, transform(
        "las campañas en curso o programadas quedan en pausa",
        {
            set: (row, now) => (PAUSABLE_CAMPAIGN_STATUSES.has(row.status) ? { status: "paused", paused_at: now } : {}),
        },
    )),
    "public.campaign_recipients": skip("audiencia: pueden ser personas reales"),
    "public.campaign_imports": skip("audiencia importada: pueden ser personas reales"),
    "public.campaign_email_test_sends": skip("registro de envíos de prueba de producción"),
    "public.campaign_suppressions": copy(byOrganization),
    "public.campaign_email_assets": copy(byOrganization),
    "public.email_templates": copy(byOrganization),
    "public.whatsapp_templates": copy(byOrganization),

    // --- Soporte, ayuda y actividad -------------------------------------------------------------------------
    "public.support_channels": copy(byOrganization),
    "public.support_tickets": copy(byOrganization),
    "public.support_ticket_updates": copy(byParent("ticket_id", "public.support_tickets")),
    "public.support_ticket_attachments": copy(byParent("ticket_id", "public.support_tickets")),
    "public.help_center_events": copy(byOrganization),
    "public.organization_action_log": copy(byOrganization),
});

/**
 * Tablas globales cuyo id se genera al aplicar la migración (distinto en cada entorno): una referencia a
 * ellas se traduce por su llave natural. Las demás tablas globales que se referencian (roles internos,
 * países) tienen llave natural como primaria y basta comprobar que existan en pruebas.
 */
export const GLOBAL_REMAPS = Object.freeze({
    "public.subscription_plans": Object.freeze(["code"]),
    "public.billing_discounts": Object.freeze(["code"]),
});

/** Columnas de las tablas copiadas que apuntan a un archivo de Storage, y su bucket. */
export const STORAGE_REFS = Object.freeze([
    { table: "bre.source_documents", bucket: "bre-raw", path: "storage_path" },
    { table: "bre.catalog_documents", bucketColumn: "storage_bucket", bucket: "bre-catalog", path: "storage_path" },
    { table: "public.campaign_email_assets", bucket: "campaign-email-assets", path: "storage_path" },
    { table: "public.lead_payment_proofs", bucketColumn: "storage_bucket", bucket: "lead-payment-proofs", path: "storage_path" },
    { table: "public.lead_request_files", bucket: "lead-request-private", path: "storage_path" },
    { table: "public.lead_sales_documents", bucket: "lead-sales-documents", path: "pdf_storage_path" },
    { table: "public.payment_proofs", bucketColumn: "storage_bucket", bucket: "payment-proofs", path: "storage_path" },
    { table: "public.support_ticket_attachments", bucket: "support-attachments", path: "storage_path" },
    { table: "public.tax_documents", bucket: "tax-documents", path: "pdf_storage_path" },
    { table: "public.tax_documents", bucket: "tax-documents", path: "xml_storage_path" },
].map(Object.freeze));

// ---------------------------------------------------------------------------------------------------------
// Guardas
// ---------------------------------------------------------------------------------------------------------

/** El destino nunca es producción. */
export const assertStagingDestination = (environment) => {
    if (!environment || environment.isProduction || environment.name !== "pruebas") {
        throw new ClonePlanError("La copia de negocios solo escribe en pruebas (--env=pruebas).");
    }
};

/** Los negocios pedidos, que tienen que ser de los 4 que se mudan. Sin lista: los 4. */
export const resolveCloneTargets = (requested) => {
    const allowed = Object.keys(CLONE_ORGANIZATIONS);
    const ids = requested?.length ? [...new Set(requested.map((id) => String(id).trim().toLowerCase()))] : allowed;
    const outside = ids.filter((id) => !allowed.includes(id));
    if (outside.length) {
        throw new ClonePlanError(
            `Solo se copian ${Object.values(CLONE_ORGANIZATIONS).join(", ")}. No están en la lista: ${outside.join(", ")}.`,
        );
    }
    return ids;
};

// ---------------------------------------------------------------------------------------------------------
// Catálogo: qué tablas hay que decidir
// ---------------------------------------------------------------------------------------------------------

const unique = (values) => [...new Set(values)];

/** Firma de cada tabla: llaves de inquilino que tiene y tablas de las que cuelga. */
export const signaturesFromCatalog = (catalog) => catalog.map((entry) => ({
    table: entry.table,
    keys: entry.columns.map((column) => column.name).filter((name) => TENANT_KEY_COLUMNS.includes(name)).sort(),
    parents: unique(entry.foreignKeys.map((fk) => fk.parent).filter((parent) => parent !== entry.table)).sort(),
}));

/** `tabla|llave,llave|padre,padre` (el formato de la foto del catálogo de producción de las pruebas). */
export const parseSignatureLine = (line) => {
    const [table, keys = "", parents = ""] = line.split("|");
    const list = (value) => value.split(",").map((item) => item.trim()).filter(Boolean);
    return { table: table.trim(), keys: list(keys), parents: list(parents) };
};

/**
 * Tablas de un negocio que el plan no decide: tienen organization_id o project_id, o cuelgan de una tabla
 * que se copia. Lo que cuelga solo de tablas que no se copian no necesita decisión.
 */
export const unclassifiedTables = (signatures, plan = TABLE_PLAN) => {
    const copied = new Set(Object.keys(plan).filter((table) => plan[table].mode === "copy"));
    return signatures
        .filter((signature) => !plan[signature.table])
        .filter((signature) => signature.keys.length > 0 || signature.parents.some((parent) => copied.has(parent)))
        .map((signature) => signature.table)
        .sort();
};

/** Problemas del plan frente al catálogo de pruebas. Vacío = se puede copiar. */
export const planProblems = (catalog, plan = TABLE_PLAN) => {
    const byTable = new Map(catalog.map((entry) => [entry.table, entry]));
    const problems = [];
    for (const table of unclassifiedTables(signaturesFromCatalog(catalog), plan)) {
        problems.push(`${table}: tabla de un negocio que el plan no decide (scripts/pruebas/clone-plan.mjs).`);
    }
    for (const [table, entry] of Object.entries(plan)) {
        if (entry.mode !== "copy") continue;
        const tableCatalog = byTable.get(table);
        if (!tableCatalog) {
            problems.push(`${table}: el plan la copia y pruebas no la tiene (¿faltan migraciones en pruebas?).`);
            continue;
        }
        const columns = new Set(tableCatalog.columns.map((column) => column.name));
        if (!columns.has(entry.scope.column)) {
            problems.push(`${table}: el plan filtra por ${entry.scope.column}, que la tabla no tiene.`);
        }
        if (entry.transform) {
            const touched = [...entry.transform.omit, ...Object.keys(entry.transform.set({}, "1970-01-01T00:00:00Z"))];
            for (const column of touched) {
                if (!columns.has(column)) {
                    problems.push(`${table}: la transformación habla de ${column}, que pruebas no tiene. Revisa el plan.`);
                }
            }
        }
        for (const column of tableCatalog.columns) {
            if (!/storage_path$/.test(column.name)) continue;
            if (!STORAGE_REFS.some((ref) => ref.table === table && ref.path === column.name)) {
                problems.push(`${table}.${column.name}: apunta a Storage y no está en STORAGE_REFS.`);
            }
        }
    }
    return problems;
};

/**
 * Orden de lectura: cada tabla después de la que filtra (proyectos, padre). Las de usuario van al final,
 * porque la lista de usuarios sale de todo lo demás.
 */
export const readOrder = (plan = TABLE_PLAN) => {
    const copied = Object.keys(plan).filter((table) => plan[table].mode === "copy").sort();
    const dependencies = (table) => {
        const { scope } = plan[table];
        const found = (scope.referencedBy ?? []).map((ref) => ref.table);
        if (scope.by === "project") found.push("bre.projects");
        if (scope.by === "parent") found.push(scope.parent);
        return found;
    };
    const ordered = [];
    const placed = new Set();
    const visit = (table, trail = []) => {
        if (placed.has(table)) return;
        if (trail.includes(table)) throw new ClonePlanError(`Ciclo en el plan: ${[...trail, table].join(" → ")}.`);
        for (const dep of dependencies(table)) {
            if (plan[dep]?.mode !== "copy") throw new ClonePlanError(`${table} se filtra por ${dep}, que no se copia.`);
            visit(dep, [...trail, table]);
        }
        placed.add(table);
        ordered.push(table);
    };
    const userScoped = copied.filter((table) => plan[table].scope.by === "user");
    for (const table of copied.filter((table) => plan[table].scope.by !== "user")) visit(table);
    return [...ordered, ...userScoped];
};

// ---------------------------------------------------------------------------------------------------------
// Filas
// ---------------------------------------------------------------------------------------------------------

/**
 * Ids que una tabla con `referencedBy` debe leer además de las filas de su negocio: los que apuntan las tablas
 * ya leídas y que todavía no están en `alreadyRead`. Ordenados y sin repetir.
 */
export const referencedIds = (scope, rowsByTable, alreadyRead = []) => {
    const have = new Set(alreadyRead.map((row) => String(row.id)));
    const ids = new Set();
    for (const { table, column } of scope.referencedBy ?? []) {
        for (const row of rowsByTable.get(table) ?? []) {
            const value = row[column];
            if (value === null || value === undefined || value === "") continue;
            if (!have.has(String(value))) ids.add(String(value));
        }
    }
    return [...ids].sort();
};

/** Aplica la transformación del plan. Devuelve filas nuevas; nunca muta las leídas. */
export const applyTransform = (table, rows, now, plan = TABLE_PLAN) => {
    const spec = plan[table]?.transform;
    if (!spec) return rows;
    return rows.filter((row) => spec.keep(row)).map((row) => {
        const next = { ...row, ...spec.set(row, now) };
        for (const column of spec.omit) delete next[column];
        return next;
    });
};

/** Llave comparable de valores de PostgREST (números) y de node-postgres (bigint como texto). */
export const integrityKey = (values) => JSON.stringify(values.map((value) => String(value)));
const isMissing = (value) => value === null || value === undefined;

/** Usuarios que tienen que existir en pruebas: miembros, Simplia, y quien una columna obligatoria nombre. */
export const requiredUsers = ({ rowsByTable, catalogByTable, baseUserIds }) => {
    const users = new Set([...baseUserIds].map(String));
    const extra = new Map();
    for (const [table, rows] of rowsByTable) {
        const tableCatalog = catalogByTable.get(table);
        if (!tableCatalog) continue;
        const notNull = new Set(tableCatalog.columns.filter((column) => column.notNull).map((column) => column.name));
        for (const fk of tableCatalog.foreignKeys) {
            if (fk.parent !== AUTH_USERS || fk.columns.length !== 1 || !notNull.has(fk.columns[0])) continue;
            const column = fk.columns[0];
            for (const row of rows) {
                const value = row[column];
                if (isMissing(value) || users.has(String(value))) continue;
                users.add(String(value));
                extra.set(String(value), `${table}.${column}`);
            }
        }
    }
    return { userIds: [...users].sort(), extra };
};

/**
 * Traduce las referencias a tablas globales con id propio de cada entorno (GLOBAL_REMAPS).
 * `productionGlobals`/`stagingGlobals`: Map tabla → filas con `id` y la llave natural.
 * Lo que no existe en pruebas conserva el id de producción, que no existe allá, y enforceIntegrity lo resuelve.
 */
export const remapGlobalReferences = ({ rowsByTable, catalogByTable, productionGlobals, stagingGlobals }) => {
    const report = [];
    for (const [table, rows] of rowsByTable) {
        const tableCatalog = catalogByTable.get(table);
        if (!tableCatalog) continue;
        for (const fk of tableCatalog.foreignKeys) {
            const natural = GLOBAL_REMAPS[fk.parent];
            if (!natural || fk.columns.length !== 1 || fk.parentColumns.join() !== "id") continue;
            const productionKeyById = new Map(
                (productionGlobals.get(fk.parent) ?? [])
                    .map((row) => [String(row.id), integrityKey(natural.map((column) => row[column]))]),
            );
            const stagingIdByKey = new Map(
                (stagingGlobals.get(fk.parent) ?? [])
                    .map((row) => [integrityKey(natural.map((column) => row[column])), row.id]),
            );
            const column = fk.columns[0];
            let remapped = 0;
            let missing = 0;
            for (const row of rows) {
                if (isMissing(row[column])) continue;
                const stagingId = stagingIdByKey.get(productionKeyById.get(String(row[column])));
                if (stagingId === undefined) {
                    missing += 1;
                } else {
                    row[column] = stagingId;
                    remapped += 1;
                }
            }
            if (remapped || missing) report.push({ table, column, parent: fk.parent, remapped, missing });
        }
    }
    return report;
};

/**
 * Sin llaves foráneas en la escritura, nada puede quedar colgando. Para cada llave foránea de cada tabla
 * copiada: si el padre no llega a pruebas, las columnas que aceptan null quedan en null y, si ninguna lo
 * acepta, la fila no se copia. Repite hasta que nada cambie (quitar una fila puede dejar colgando a otra).
 *
 * `outsideKeys(parent, parentColumns)` → Set de llaves (integrityKey) que ya existen en pruebas para tablas
 * que no se copian (globales u omitidas). `userIds`: los usuarios que existirán.
 */
export const enforceIntegrity = ({ rowsByTable, catalogByTable, outsideKeys, userIds }) => {
    const users = new Set([...userIds].map(String));
    const totals = new Map();
    const note = (table, fk, field) => {
        const id = `${table}|${fk.columns.join("+")}→${fk.parent}`;
        const entry = totals.get(id) ?? { table, columns: fk.columns, parent: fk.parent, nulled: 0, dropped: 0 };
        entry[field] += 1;
        totals.set(id, entry);
    };
    const parentKeys = (parent, parentColumns) => {
        if (rowsByTable.has(parent)) {
            return new Set(rowsByTable.get(parent).map((row) => integrityKey(parentColumns.map((column) => row[column]))));
        }
        return outsideKeys(parent, parentColumns);
    };
    let changed = true;
    while (changed) {
        changed = false;
        for (const [table, rows] of rowsByTable) {
            const tableCatalog = catalogByTable.get(table);
            if (!tableCatalog) continue;
            const notNull = new Set(tableCatalog.columns.filter((column) => column.notNull).map((column) => column.name));
            const checks = tableCatalog.foreignKeys.map((fk) => ({
                fk,
                keys: fk.parent === AUTH_USERS ? null : parentKeys(fk.parent, fk.parentColumns),
                nullable: fk.columns.filter((column) => !notNull.has(column)),
            }));
            const kept = [];
            for (const row of rows) {
                let drop = false;
                for (const { fk, keys, nullable } of checks) {
                    const values = fk.columns.map((column) => row[column]);
                    if (values.some(isMissing)) continue;
                    const present = keys ? keys.has(integrityKey(values)) : users.has(String(values[0]));
                    if (present) continue;
                    changed = true;
                    if (nullable.length) {
                        for (const column of nullable) row[column] = null;
                        note(table, fk, "nulled");
                    } else {
                        note(table, fk, "dropped");
                        drop = true;
                        break;
                    }
                }
                if (!drop) kept.push(row);
            }
            rowsByTable.set(table, kept);
        }
    }
    return [...totals.values()];
};

/** Columnas de las filas leídas que pruebas no tiene: deriva de esquema, la copia no sigue. */
export const unknownColumns = (rows, tableCatalog) => {
    const known = new Set(tableCatalog.columns.map((column) => column.name));
    return unique(rows.flatMap((row) => Object.keys(row))).filter((column) => !known.has(column)).sort();
};

// ---------------------------------------------------------------------------------------------------------
// SQL
// ---------------------------------------------------------------------------------------------------------

export const quoteIdent = (name) => `"${String(name).replaceAll('"', '""')}"`;
export const qualifiedName = (table) => table.split(".").map(quoteIdent).join(".");

/** Columnas a insertar: las de pruebas que las filas traen, sin las generadas. */
export const insertColumns = (rows, tableCatalog) => {
    const present = new Set(rows.flatMap((row) => Object.keys(row)));
    return tableCatalog.columns.filter((column) => !column.generated && present.has(column.name)).map((column) => column.name);
};

/**
 * INSERT de un lote: las filas viajan como un solo jsonb ($1) y jsonb_populate_recordset las convierte a
 * los tipos de la tabla (vectores, arreglos, enums). Una identidad «always» exige `overriding system value`.
 */
export const buildInsertSql = (table, tableCatalog, columns, { onConflictDoNothing = false } = {}) => {
    const list = columns.map(quoteIdent).join(", ");
    const identityAlways = tableCatalog.columns.some((column) => column.identity === "a" && columns.includes(column.name));
    return `insert into ${qualifiedName(table)} (${list})${identityAlways ? " overriding system value" : ""} `
        + `select ${list} from jsonb_populate_recordset(null::${qualifiedName(table)}, $1::jsonb)`
        + (onConflictDoNothing ? " on conflict do nothing" : "");
};

/**
 * Lleva la secuencia de una columna por encima de lo copiado (los valores explícitos no la mueven).
 * Una columna entera aporta su máximo. Una de texto con folio ('INV-' || lpad(nextval(...)::text, 6, '0'),
 * en tax_documents y support_tickets) aporta el número del final de cada valor con la forma prefijo + número;
 * lo demás (un número del SRI, 001-001-000000123) no cuenta.
 * Con `dryRun` solo calcula el valor, sin moverla: setval no se deshace con rollback, pero la consulta queda probada.
 */
export const buildSequenceSyncSql = (table, column, { integer = true, dryRun = false } = {}) => {
    const copied = integer
        ? `max(${quoteIdent(column)})`
        : `max((regexp_match(${quoteIdent(column)}::text, '^[^0-9]*([0-9]{1,18})$'))[1]::bigint)`;
    const target = `greatest(coalesce((select ${copied} from ${qualifiedName(table)}), 0), `
        + "coalesce(pg_sequence_last_value($1::regclass), 0), 1)";
    return dryRun ? `select ${target} as target` : `select setval($1::regclass, ${target}, true)`;
};

/** Parte las filas en lotes por cantidad y por tamaño del JSON. */
export const chunkRows = (rows, { maxRows = 500, maxBytes = 4_000_000 } = {}) => {
    const chunks = [];
    let current = [];
    let size = 0;
    for (const row of rows) {
        const rowSize = JSON.stringify(row).length;
        if (current.length && (current.length >= maxRows || size + rowSize > maxBytes)) {
            chunks.push(current);
            current = [];
            size = 0;
        }
        current.push(row);
        size += rowSize;
    }
    if (current.length) chunks.push(current);
    return chunks;
};

// ---------------------------------------------------------------------------------------------------------
// Usuarios de Auth
// ---------------------------------------------------------------------------------------------------------

/** Columnas de texto de auth.users que GoTrue no acepta en null. */
export const AUTH_EMPTY_TEXT_COLUMNS = Object.freeze([
    "confirmation_token",
    "recovery_token",
    "email_change_token_new",
    "email_change",
    "email_change_token_current",
    "phone_change",
    "phone_change_token",
    "reauthentication_token",
]);

const pickColumns = (row, availableColumns) => {
    const allowed = new Set(availableColumns);
    return Object.fromEntries(Object.entries(row).filter(([column]) => allowed.has(column)));
};

/**
 * Fila de auth.users a partir del usuario de la Admin API de producción: mismo id, correo y metadatos,
 * sin contraseña (se entra con «¿Olvidaste tu contraseña?») y sin factores de MFA.
 */
export const authUserRow = (user, availableColumns) => {
    const row = {
        instance_id: "00000000-0000-0000-0000-000000000000",
        id: user.id,
        aud: "authenticated",
        role: "authenticated",
        email: user.email,
        encrypted_password: "",
        email_confirmed_at: user.email_confirmed_at ?? user.confirmed_at ?? user.created_at,
        raw_app_meta_data: user.app_metadata ?? {},
        raw_user_meta_data: user.user_metadata ?? {},
        created_at: user.created_at,
        updated_at: user.updated_at ?? user.created_at,
        is_sso_user: false,
        is_anonymous: false,
    };
    for (const column of AUTH_EMPTY_TEXT_COLUMNS) row[column] = "";
    return pickColumns(row, availableColumns);
};

/** Identidad de correo de ese usuario: sin ella, GoTrue no lo deja entrar con correo. */
export const authIdentityRow = (user, availableColumns) => pickColumns({
    provider_id: user.id,
    user_id: user.id,
    provider: "email",
    identity_data: { sub: user.id, email: user.email, email_verified: true, phone_verified: false },
    created_at: user.created_at,
    updated_at: user.updated_at ?? user.created_at,
}, availableColumns);

// ---------------------------------------------------------------------------------------------------------
// Storage y revisión
// ---------------------------------------------------------------------------------------------------------

/** Archivos que acompañan a las filas copiadas, sin repetidos: [{ bucket, path, table }]. */
export const storageTargets = (rowsByTable) => {
    const seen = new Set();
    const targets = [];
    for (const ref of STORAGE_REFS) {
        for (const row of rowsByTable.get(ref.table) ?? []) {
            const path = row[ref.path];
            if (typeof path !== "string" || !path.trim()) continue;
            const ownBucket = ref.bucketColumn ? row[ref.bucketColumn] : null;
            const bucket = typeof ownBucket === "string" && ownBucket.trim() ? ownBucket.trim() : ref.bucket;
            const id = `${bucket}/${path}`;
            if (seen.has(id)) continue;
            seen.add(id);
            targets.push({ bucket, path, table: ref.table });
        }
    }
    return targets;
};

/** Patrones de credenciales conocidas. Solo se informa dónde aparecen y cuántas veces, nunca el valor. */
export const SECRET_PATTERNS = Object.freeze([
    ["OpenAI", /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}/],
    ["Google OAuth", /\bGOCSPX-[A-Za-z0-9_-]{10,}/],
    ["Meta", /\bEAA[A-Za-z0-9]{40,}/],
    ["JWT", /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
    ["GitHub", /\b(?:ghp|gho|ghs|github_pat)_[A-Za-z0-9_]{20,}/],
    ["AWS", /\bAKIA[0-9A-Z]{16}\b/],
    ["Supabase", /\bsb_secret_[A-Za-z0-9_-]{10,}/],
]);

/** Dónde hay algo con forma de credencial en lo que se va a copiar: [{ table, column, kind, rows }]. */
export const scanForSecrets = (rowsByTable) => {
    const found = new Map();
    for (const [table, rows] of rowsByTable) {
        for (const row of rows) {
            for (const [column, value] of Object.entries(row)) {
                if (value === null || value === undefined || typeof value === "number" || typeof value === "boolean") continue;
                const text = typeof value === "string" ? value : JSON.stringify(value);
                for (const [kind, pattern] of SECRET_PATTERNS) {
                    if (!pattern.test(text)) continue;
                    const id = `${table}|${column}|${kind}`;
                    const entry = found.get(id) ?? { table, column, kind, rows: 0 };
                    entry.rows += 1;
                    found.set(id, entry);
                }
            }
        }
    }
    return [...found.values()];
};

/** `juan@gmail.com` → `j***@gmail.com`, para los informes. */
export const maskEmail = (email) => {
    const [local = "", domain = ""] = String(email ?? "").split("@");
    return domain ? `${local.slice(0, 1)}***@${domain}` : "***";
};
