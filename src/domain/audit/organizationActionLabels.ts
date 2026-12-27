// Etiquetas legibles en español para las acciones registradas en
// public.organization_action_log (auditoría de acciones de negocio — NO
// confundir con audit_events, que es solo staff interno de Simplia). Ver
// docs/admin/AUDITORIA_ACCIONES_NEGOCIO.md.
//
// Espejo exacto en supabase/functions/_shared/organization-action-labels.ts
// (Deno no importa de src/) — paridad forzada por
// tests/features/organizationActionLabelsParity.test.mjs.
export const ORGANIZATION_ACTION_LABELS: Record<string, string> = {
    save_chatwoot_credentials: 'Configuró Chatwoot',
    save_pending_meta_ads: 'Configuró Meta Ads Insights',
    save_pending_meta_capi: 'Configuró Meta CAPI',
    save_pending_telegram: 'Preparó Telegram para la activación',
    save_pending_website: 'Preparó el sitio web para la activación',
    save_google_calendar_credential: 'Configuró Google Calendar y Gmail',
    save_microsoft_credential: 'Configuró Microsoft 365',
    set_integration_providers: 'Cambió proveedores de correo y calendario',
    save_bot_openai_key: 'Configuró la API key de OpenAI del bot',
    request_activation: 'Solicitó la activación del negocio',
    create_telegram_channel: 'Conectó un canal de Telegram',
    create_website_channel: 'Conectó un canal de Sitio web',
    create_whatsapp_channel: 'Conectó un canal de WhatsApp',
    reconnect_channel: 'Reconectó un canal',
    delete_channel: 'Eliminó un canal',
    set_channel_bot_enabled: 'Encendió o apagó el asistente en un canal',
    set_channel_notice_enabled: 'Cambió un aviso automático de un canal',
    set_website_whatsapp_invite: 'Cambió la invitación a WhatsApp del chat del sitio web',
    start_recurring_payment: 'Inició un pago recurrente',
    upload_recurring_proof: 'Subió un comprobante de pago recurrente',
    submit_recurring_for_review: 'Envió un pago recurrente a revisión',
    prepare_member_payphone_cajita: 'Inició un pago con tarjeta',
    confirm_member_payphone_cajita: 'Confirmó un pago con tarjeta',
    issue_onboarding_second_installment: 'Simplia envió a cobrar la segunda cuota del onboarding',
    void_one_time_charge: 'Simplia anuló un cobro único',
    prepare_recurring_payphone_payment: 'Inició un pago recurrente con PayPhone',
    confirm_recurring_payphone_payment: 'Confirmó un pago recurrente con PayPhone',
    save_whatsapp_cloud_config: 'Configuró WhatsApp Cloud para plantillas',
    test_whatsapp_cloud_config: 'Comprobó la conexión de WhatsApp Cloud',
    sync_whatsapp_templates: 'Sincronizó las plantillas de WhatsApp',
    create_whatsapp_template: 'Creó una plantilla de WhatsApp',
    update_whatsapp_template: 'Editó una plantilla de WhatsApp',
    delete_whatsapp_template: 'Eliminó una plantilla de WhatsApp',
    create_campaign: 'Creó una campaña',
    update_campaign: 'Editó una campaña',
    add_campaign_import_rows: 'Importó destinatarios a una campaña',
    clear_campaign_import: 'Vació la lista importada de una campaña',
    launch_campaign: 'Lanzó una campaña',
    pause_campaign: 'Pausó una campaña',
    resume_campaign: 'Reanudó una campaña',
    cancel_campaign: 'Canceló una campaña',
    delete_campaign: 'Eliminó una campaña',
    add_campaign_suppression: 'Excluyó un contacto de las campañas',
    remove_campaign_suppression: 'Quitó un contacto de la exclusión de campañas',
    create_email_template: 'Creó una plantilla de correo',
    update_email_template: 'Editó una plantilla de correo',
    duplicate_email_template: 'Duplicó una plantilla de correo',
    archive_email_template: 'Eliminó una plantilla de correo',
    upload_email_asset: 'Subió una imagen para los correos',
    send_email_test: 'Se envió un correo de prueba',
    // Acciones sobre un lead (chatwoot-proxy/leadActions.ts, desde 2026-11-27).
    reply_to_lead: 'Respondió a un lead',
    change_lead_stage: 'Cambió la etapa de un lead',
    update_lead_attributes: 'Editó los datos de un lead',
    toggle_agent_handoff: 'Cambió el seguimiento manual de un lead',
    update_lead_contact: 'Editó el contacto de un lead',
    // Acciones con nombre propio (fase 2 del rediseño, 2026-12-01): las que cuentan en Operación.
    schedule_human_appointment: 'Registró una cita',
    register_sale: 'Registró una venta',
    record_manual_sale: 'Registró una venta manual',
    mark_appointment_completed: 'Marcó la cita como completada',
    mark_appointment_no_show: 'Marcó que el cliente no se presentó',
    // Conversaciones por rol e Historial de leads (2026-12-01, fase A).
    send_lead_to_history: 'Envió un lead al historial',
    assign_lead_to_member: 'Le mandó un lead a un asesor',
    // Bandejas y aprobaciones (2026-12-15, lead-workflow-api).
    lead_send_to_listado: 'Envió un lead al Listado',
    lead_send_to_advisor: 'Envió un lead a otro asesor',
    lead_assign_from_listado: 'Asignó un lead del Listado a un asesor',
    lead_request_lead: 'Pidió o tomó un lead',
    lead_resolve: 'Resolvió un lead',
    lead_return_to_attend: 'Regresó un lead del Historial a Leads por atender',
    lead_register_sale: 'Registró una venta desde el Historial o Citas Agendadas',
    lead_mark_sale_lost: 'Marcó una venta como perdida',
    lead_request_follow_up: 'Pidió o tomó el seguimiento de un lead de la Cola',
    lead_assign_follow_up: 'Asignó el seguimiento de un lead de la Cola',
    lead_send_to_my_tray: 'Se llevó un lead de la Cola a su bandeja',
    lead_approval_decided: 'Aprobó una solicitud de un asesor (o quedó «Ya no aplica»)',
    lead_approval_rejected: 'No aprobó una solicitud de un asesor',
    lead_sync_history_mirror: 'Reflejó el Historial en Chatwoot',
    lead_enroll_followup: 'Inscribió un lead del Historial en el seguimiento automático',
    // Reparto por asesor (2026-11-30).
    set_member_products: 'Cambió los productos de un asesor',
    set_member_lead_settings: 'Cambió cómo recibe leads un asesor',
    set_my_lead_availability: 'Cambió su disponibilidad para recibir leads',
    // Advisor reminder for unanswered leads (2026-12-24): a trigger writes it when Notificaciones is saved.
    set_attend_reminder: 'Cambió el recordatorio al asesor de leads sin responder',
    set_advisor_assignment_notice: 'Cambió si «Avisarle por correo» viene marcada al enviar un lead',
    // Apagarse con aprobación (2026-12-01, fase B).
    request_lead_unavailability: 'Pidió dejar de recibir leads',
    cancel_lead_unavailability_request: 'Canceló su solicitud para dejar de recibir leads',
    approve_lead_unavailability: 'Aprobó que un asesor deje de recibir leads y repartió sus leads',
    reject_lead_unavailability: 'No aprobó que un asesor deje de recibir leads',
    // Grupos del equipo (2026-12-08).
    create_member_group: 'Creó un grupo del equipo',
    rename_member_group: 'Renombró un grupo del equipo',
    delete_member_group: 'Borró un grupo del equipo',
    set_member_group: 'Cambió el grupo de una persona',
    replace_group_member: 'Actualizó el contacto de un grupo',
    // Nombre, correo y contraseña del equipo (2026-12-22/23).
    resend_member_invitation: 'Reenvió la invitación a una persona del equipo',
    update_member_display_name: 'Cambió el nombre de una persona del equipo',
    update_own_display_name: 'Cambió su propio nombre',
    request_member_email_change: 'Pidió cambiar el correo de una persona del equipo',
    resend_member_email_change: 'Reenvió el enlace para confirmar un correo nuevo',
    cancel_member_email_change: 'Canceló un cambio de correo pendiente',
    confirm_member_email_change: 'Confirmó su nuevo correo de acceso',
    send_member_password_reset: 'Envió a una persona del equipo el correo para cambiar su contraseña',
};

/** Etiqueta legible por código de acción; si es una acción desconocida, devuelve el código tal cual. */
export const actionLabel = (action: string): string => ORGANIZATION_ACTION_LABELS[action] ?? action;

export const knownOrganizationActionCodes = (): string[] => Object.keys(ORGANIZATION_ACTION_LABELS);
