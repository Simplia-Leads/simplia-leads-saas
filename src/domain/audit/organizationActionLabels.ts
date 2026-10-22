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
    start_recurring_payment: 'Inició un pago recurrente',
    upload_recurring_proof: 'Subió un comprobante de pago recurrente',
    submit_recurring_for_review: 'Envió un pago recurrente a revisión',
    prepare_recurring_payphone_payment: 'Inició un pago recurrente con PayPhone',
    confirm_recurring_payphone_payment: 'Confirmó un pago recurrente con PayPhone',
};

/** Etiqueta legible por código de acción; si es una acción desconocida, devuelve el código tal cual. */
export const actionLabel = (action: string): string => ORGANIZATION_ACTION_LABELS[action] ?? action;

export const knownOrganizationActionCodes = (): string[] => Object.keys(ORGANIZATION_ACTION_LABELS);
