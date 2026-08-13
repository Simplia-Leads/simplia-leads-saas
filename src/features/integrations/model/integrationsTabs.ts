/**
 * Las dos pestañas de /integraciones. "Canales" son los inboxes de Chatwoot
 * (SL-PMO-013); "Meta Ads y CAPI" es la publicidad y los eventos de conversión
 * (SL-PMO-014), que NO son un canal de conversación — de ahí que vivan aparte.
 */
export const INTEGRATIONS_TABS = ["canales", "meta"] as const;

export type IntegrationsTab = (typeof INTEGRATIONS_TABS)[number];

/** Nombre del query param: /integraciones?tab=meta es un enlace público. */
export const INTEGRATIONS_TAB_PARAM = "tab";

const TAB_LABELS: Record<IntegrationsTab, string> = {
    canales: "Canales",
    meta: "Meta Ads y CAPI",
};

export const integrationsTabLabel = (tab: IntegrationsTab): string => TAB_LABELS[tab];

/**
 * Un valor desconocido nunca rompe la página: cae a "canales", que es la
 * pestaña que el negocio usa a diario.
 */
export const parseIntegrationsTab = (value: string | null | undefined): IntegrationsTab =>
    INTEGRATIONS_TABS.includes(value as IntegrationsTab) ? (value as IntegrationsTab) : "canales";
