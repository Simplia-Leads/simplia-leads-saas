/**
 * Las tres pestañas de /integraciones. "Canales" son los inboxes de Chatwoot
 * (SL-PMO-013); "Correo y Calendario" son las cuentas usadas por el bot;
 * "Meta Ads y CAPI" es la publicidad y los eventos de conversión
 * (SL-PMO-014), que NO son un canal de conversación; "Cobros" es que el lead
 * le pague al negocio dentro del chat (SL-PMO-016) — dirección de dinero
 * opuesta a la facturación de Simplia, de ahí que viva aparte de las otras dos.
 */
export const INTEGRATIONS_TABS = ["canales", "correo", "meta", "cobros"] as const;

export type IntegrationsTab = (typeof INTEGRATIONS_TABS)[number];

/** Nombre del query param: /integraciones?tab=meta es un enlace público. */
export const INTEGRATIONS_TAB_PARAM = "tab";

const TAB_LABELS: Record<IntegrationsTab, string> = {
    canales: "Canales",
    correo: "Correo y Calendario",
    meta: "Meta Ads y CAPI",
    cobros: "Cobros",
};

export const integrationsTabLabel = (tab: IntegrationsTab): string => TAB_LABELS[tab];

/**
 * Un valor desconocido nunca rompe la página: cae a "canales", que es la
 * pestaña que el negocio usa a diario.
 */
export const parseIntegrationsTab = (value: string | null | undefined): IntegrationsTab =>
    INTEGRATIONS_TABS.includes(value as IntegrationsTab) ? (value as IntegrationsTab) : "canales";
