/**
 * Navegación de /campanas en dos niveles.
 *
 * Arriba van cuatro módulos: «Seguimiento automático», «WhatsApp y chats»,
 * «Correo» e «Historial». Dentro de «WhatsApp y chats» y de «Correo» hay
 * subpestañas. Con las ocho pestañas en una sola fila los textos se montaban
 * unos sobre otros, y el correo quedaba mezclado con lo de WhatsApp.
 *
 * El parámetro `?tab=` sigue guardando la pestaña final (`ventana`, `correo`,
 * `plantillas-correo`, …), así que los enlaces que ya existen siguen
 * funcionando. El módulo se deduce de la pestaña.
 */
export const CAMPAIGNS_SECTIONS = ["seguimiento", "whatsapp", "correo", "historial"] as const;
export type CampaignsSection = (typeof CAMPAIGNS_SECTIONS)[number];

export const CAMPAIGNS_TABS = [
    "seguimiento",
    "ventana",
    "plantilla",
    "plantillas",
    "costos",
    "correo",
    "plantillas-correo",
    "historial",
] as const;
export type CampaignsTab = (typeof CAMPAIGNS_TABS)[number];

/** Nombre del query param: /campanas?tab=… es un enlace que circula en docs y avisos. */
export const CAMPAIGNS_TAB_PARAM = "tab";

/** Subpestañas de cada módulo, en el orden en que se muestran. La primera es la de entrada. */
export const CAMPAIGNS_SECTION_TABS: Record<CampaignsSection, readonly CampaignsTab[]> = {
    seguimiento: ["seguimiento"],
    // «Ventana abierta» escribe por cualquier canal de chat (WhatsApp, Instagram,
    // Facebook, TikTok, Telegram); los costos son solo de WhatsApp, por eso van aquí.
    whatsapp: ["ventana", "plantilla", "plantillas", "costos"],
    correo: ["correo", "plantillas-correo"],
    historial: ["historial"],
};

const SECTION_LABELS: Record<CampaignsSection, string> = {
    seguimiento: "Seguimiento automático",
    whatsapp: "WhatsApp y chats",
    correo: "Correo",
    historial: "Historial",
};

/** Texto de cada subpestaña, ya dentro de su módulo (por eso «Plantillas» a secas en Correo). */
const TAB_LABELS: Record<CampaignsTab, string> = {
    seguimiento: "Seguimiento automático",
    ventana: "Ventana abierta (‑24 h)",
    plantilla: "Fuera de ventana (+24 h)",
    plantillas: "Plantillas de WhatsApp",
    costos: "Costos",
    correo: "Campañas",
    "plantillas-correo": "Plantillas",
    historial: "Historial",
};

export const campaignsSectionLabel = (section: CampaignsSection): string => SECTION_LABELS[section];
export const campaignsTabLabel = (tab: CampaignsTab): string => TAB_LABELS[tab];

export const isCampaignsSection = (value: string | null | undefined): value is CampaignsSection =>
    CAMPAIGNS_SECTIONS.includes(value as CampaignsSection);

/**
 * Lee `?tab=`. Acepta la pestaña final o el nombre de un módulo
 * (`?tab=whatsapp` abre su primera subpestaña). Un valor desconocido nunca
 * rompe la página: cae a «Seguimiento automático».
 */
export const parseCampaignsTab = (value: string | null | undefined): CampaignsTab => {
    if (CAMPAIGNS_TABS.includes(value as CampaignsTab)) return value as CampaignsTab;
    if (isCampaignsSection(value)) return CAMPAIGNS_SECTION_TABS[value][0];
    return "seguimiento";
};

export const campaignsSectionOf = (tab: CampaignsTab): CampaignsSection =>
    CAMPAIGNS_SECTIONS.find((section) => CAMPAIGNS_SECTION_TABS[section].includes(tab)) ?? "seguimiento";

/**
 * Pestaña a la que lleva un clic en el módulo: la última que se vio dentro de
 * él, o su primera subpestaña.
 */
export const tabForSection = (
    section: CampaignsSection,
    lastVisited: Partial<Record<CampaignsSection, CampaignsTab>> = {},
): CampaignsTab => {
    const remembered = lastVisited[section];
    return remembered && CAMPAIGNS_SECTION_TABS[section].includes(remembered)
        ? remembered
        : CAMPAIGNS_SECTION_TABS[section][0];
};
