// Espejo exacto de src/domain/audit/organizationActionLabels.ts (Deno no
// importa de src/). Paridad forzada por
// tests/features/organizationActionLabelsParity.test.mjs. Hoy no hay ningún
// consumidor Deno todavía (el portal lee el código de acción crudo y lo
// resuelve en el frontend) — existe para cuando una Edge Function necesite
// generar copy/notificaciones en español a partir de una acción (mismo
// motivo por el que existen otros espejos ya en este directorio).
export const ORGANIZATION_ACTION_LABELS: Record<string, string> = {
    save_chatwoot_credentials: "Configuró Chatwoot",
    save_pending_meta_ads: "Configuró Meta Ads Insights",
    save_pending_meta_capi: "Configuró Meta CAPI",
    save_pending_telegram: "Preparó Telegram para la activación",
    save_pending_website: "Preparó el sitio web para la activación",
    save_google_calendar_credential: "Configuró Google Calendar y Gmail",
    save_microsoft_credential: "Configuró Microsoft 365",
    set_integration_providers: "Cambió proveedores de correo y calendario",
    save_bot_openai_key: "Configuró la API key de OpenAI del bot",
    request_activation: "Solicitó la activación del negocio",
    create_telegram_channel: "Conectó un canal de Telegram",
    create_website_channel: "Conectó un canal de Sitio web",
    create_whatsapp_channel: "Conectó un canal de WhatsApp",
    reconnect_channel: "Reconectó un canal",
    delete_channel: "Eliminó un canal",
    start_recurring_payment: "Inició un pago recurrente",
    upload_recurring_proof: "Subió un comprobante de pago recurrente",
    submit_recurring_for_review: "Envió un pago recurrente a revisión",
    prepare_recurring_payphone_payment: "Inició un pago recurrente con PayPhone",
    confirm_recurring_payphone_payment: "Confirmó un pago recurrente con PayPhone",
};

export const actionLabel = (action: string): string => ORGANIZATION_ACTION_LABELS[action] ?? action;

export const knownOrganizationActionCodes = (): string[] => Object.keys(ORGANIZATION_ACTION_LABELS);
