/**
 * Los temas de Ajustes → Actividad (2026-12-28): cada acción de `public.organization_action_log` va en uno solo, y
 * cada tema es un módulo de la pantalla que filtra la consulta (`.in('action', …)`). Una acción sin tema solo aparece
 * en «Todo»: `tests/domain/organizationActionCategories.test.mjs` exige darle uno a cada acción nueva.
 *
 * Vive aparte de `organizationActionLabels.ts` a propósito: ese archivo es copia exacta del de Deno
 * (`_shared/organization-action-labels.ts`) y el servidor no necesita los temas.
 * Doc: docs/admin/AUDITORIA_ACCIONES_NEGOCIO.md §«Temas de Actividad».
 */

export type OrganizationActionCategory = 'leads' | 'equipo' | 'asistente' | 'canales' | 'campanas' | 'facturacion';

export interface OrganizationActionCategoryDefinition {
    id: OrganizationActionCategory;
    label: string;
    description: string;
}

export const ORGANIZATION_ACTION_CATEGORIES: readonly OrganizationActionCategoryDefinition[] = [
    { id: 'leads', label: 'Leads', description: 'Respuestas, etapas, citas, ventas y bandejas de cada lead.' },
    { id: 'equipo', label: 'Equipo', description: 'Personas, grupos, reparto de leads y avisos a los asesores.' },
    { id: 'asistente', label: 'Asistente de Ventas', description: 'Configuración inicial, versiones y ajustes del asistente.' },
    { id: 'canales', label: 'Canales e integraciones', description: 'Canales, Chatwoot, Meta, correo y calendario.' },
    { id: 'campanas', label: 'Campañas', description: 'Campañas, plantillas de WhatsApp y de correo.' },
    { id: 'facturacion', label: 'Facturación', description: 'Pagos, comprobantes y cobros.' },
];

export const ORGANIZATION_ACTION_CATEGORY_CODES: Readonly<Record<OrganizationActionCategory, readonly string[]>> = {
    leads: [
        'reply_to_lead',
        'change_lead_stage',
        'update_lead_attributes',
        'toggle_agent_handoff',
        'update_lead_contact',
        'schedule_human_appointment',
        'register_sale',
        'record_manual_sale',
        'mark_appointment_completed',
        'mark_appointment_no_show',
        'send_lead_to_history',
        'assign_lead_to_member',
        'lead_send_to_listado',
        'lead_send_to_advisor',
        'lead_assign_from_listado',
        'lead_request_lead',
        'lead_resolve',
        'lead_return_to_attend',
        'lead_register_sale',
        'lead_mark_sale_lost',
        'lead_request_follow_up',
        'lead_assign_follow_up',
        'lead_send_to_my_tray',
        'lead_approval_decided',
        'lead_approval_rejected',
        'lead_sync_history_mirror',
        'lead_enroll_followup',
    ],
    equipo: [
        'set_member_products',
        'set_member_lead_settings',
        'set_my_lead_availability',
        'set_attend_reminder',
        'set_advisor_assignment_notice',
        'request_lead_unavailability',
        'cancel_lead_unavailability_request',
        'approve_lead_unavailability',
        'reject_lead_unavailability',
        'create_member_group',
        'rename_member_group',
        'delete_member_group',
        'set_member_group',
        'replace_group_member',
        'resend_member_invitation',
        'reinvite_member',
        'accept_pending_invitation',
        'update_member_display_name',
        'update_own_display_name',
        'request_member_email_change',
        'resend_member_email_change',
        'cancel_member_email_change',
        'confirm_member_email_change',
        'send_member_password_reset',
    ],
    asistente: [
        'save_bot_openai_key',
        'create_project',
        'save_coordination_request',
        'save_sources',
        'start_scrape',
        'retry_source',
        'save_context_answer',
        'save_context_field',
        'save_internal_data',
        'finalize_base_context',
        'save_operational_objective',
        'save_locations',
        'save_agenda_config',
        'save_catalog_items',
        'create_catalog_upload',
        'register_catalog_document',
        'delete_catalog_document',
        'reindex_catalog',
        'save_qualifying_tree',
        'save_qualifying_flow',
        'save_lead_capture_fields',
        'save_conversation_options',
        'save_style_preference',
        'generate_bot_version',
        'save_prompt_candidate',
        'save_matcher_candidate',
        'regenerate_bot_settings',
        'update_bot_settings_module',
        'publish_prompt_version',
        'rollback_prompt_version',
        'toggle_bot_enabled',
        'update_response_wait',
        'update_service_hours',
    ],
    canales: [
        'save_chatwoot_credentials',
        'save_pending_meta_ads',
        'save_pending_meta_capi',
        'save_pending_telegram',
        'save_pending_website',
        'save_google_calendar_credential',
        'save_microsoft_credential',
        'set_integration_providers',
        'request_activation',
        'create_telegram_channel',
        'create_website_channel',
        'create_whatsapp_channel',
        'reconnect_channel',
        'delete_channel',
        'set_channel_bot_enabled',
        'set_channel_notice_enabled',
        'set_website_whatsapp_invite',
    ],
    campanas: [
        'save_whatsapp_cloud_config',
        'test_whatsapp_cloud_config',
        'sync_whatsapp_templates',
        'create_whatsapp_template',
        'update_whatsapp_template',
        'delete_whatsapp_template',
        'create_campaign',
        'update_campaign',
        'add_campaign_import_rows',
        'clear_campaign_import',
        'launch_campaign',
        'pause_campaign',
        'resume_campaign',
        'cancel_campaign',
        'delete_campaign',
        'add_campaign_suppression',
        'remove_campaign_suppression',
        'create_email_template',
        'update_email_template',
        'duplicate_email_template',
        'archive_email_template',
        'upload_email_asset',
        'send_email_test',
    ],
    facturacion: [
        'start_recurring_payment',
        'upload_recurring_proof',
        'submit_recurring_for_review',
        'prepare_member_payphone_cajita',
        'confirm_member_payphone_cajita',
        'issue_onboarding_second_installment',
        'void_one_time_charge',
        'prepare_recurring_payphone_payment',
        'confirm_recurring_payphone_payment',
    ],
};

/**
 * Los temas que ve quien no administra el negocio. La RLS de `organization_action_log` solo le entrega las acciones
 * sobre leads y las suyas (migración 20261130100000): los demás temas le saldrían vacíos.
 */
export const LIMITED_ACTIVITY_CATEGORIES: readonly OrganizationActionCategory[] = ['leads', 'equipo'];

export const isOrganizationActionCategory = (value: string): value is OrganizationActionCategory =>
    ORGANIZATION_ACTION_CATEGORIES.some((category) => category.id === value);

/** Las acciones de un tema, para filtrar la consulta. */
export const actionCodesForCategory = (category: OrganizationActionCategory): readonly string[] =>
    ORGANIZATION_ACTION_CATEGORY_CODES[category];

/** El tema de una acción, o null si todavía no tiene (aparece solo en «Todo»). */
export const actionCategoryOf = (action: string): OrganizationActionCategory | null => {
    for (const category of ORGANIZATION_ACTION_CATEGORIES) {
        if (ORGANIZATION_ACTION_CATEGORY_CODES[category.id].includes(action)) return category.id;
    }
    return null;
};
