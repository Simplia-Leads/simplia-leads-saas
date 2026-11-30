export interface MetaCapiConfig {
    configured: boolean;
    accountId: number;
    graphVersion: string;
    datasetId: string;
    tokenLast4: string;
    eventSourceUrl: string;
    eventName: string;
    source: string;
    systemName: string;
    appointmentStatus: string;
    actionSource: string;
    defaultChannel: string;
    clientUserAgent: string;
    testEventCode: string;
    // Atribución de WhatsApp: el dataset creado sobre la cuenta de WhatsApp Business es lo que
    // permite a Meta cerrar el circulo anuncio de clic a WhatsApp -> conversacion -> conversion.
    whatsappBusinessAccountId: string;
    pageId: string;
    messagingDatasetId: string;
    // Messenger e Instagram tienen su propio conjunto de datos, colgado de la pagina de
    // Facebook y de la cuenta de Instagram. Los resuelve el servidor igual que el de WhatsApp.
    messengerDatasetId: string;
    instagramAccountId: string;
    instagramDatasetId: string;
    // Estado de la asignacion de cada conjunto a la cuenta publicitaria del negocio. Crearlo
    // no basta: sin asignarlo, los eventos llegan pero no sirven para optimizar campanas.
    datasetAssignment?: Record<string, { assigned?: boolean; ad_account_id?: string; error?: string }>;
    enabled: boolean;
    configuredAt?: string;
    updatedAt?: string;
}

export interface MetaCapiConfigResponse {
    ok: boolean;
    // `messagingDatasetNotice` solo viene al guardar: dice si el conjunto de datos de WhatsApp
    // se creo, ya existia, o no se pudo (por ejemplo, token sin el permiso necesario).
    // `tokenCheckNotice` tambien viene solo al guardar encendido: lo que Meta confirmo del token.
    config: MetaCapiConfig & { messagingDatasetNotice?: string; tokenCheckNotice?: string };
}

export interface SaveMetaCapiConfigParams {
    graphVersion?: string;
    datasetId: string;
    accessToken?: string;
    eventSourceUrl: string;
    eventName?: string;
    source?: string;
    systemName: string;
    appointmentStatus?: string;
    actionSource?: string;
    defaultChannel?: string;
    clientUserAgent?: string;
    testEventCode?: string;
    whatsappBusinessAccountId?: string;
    pageId?: string;
    enabled?: boolean;
    accountId?: number;
}

export type MetaCapiEventKind = "appointment" | "sale" | "test";

export interface MetaCapiLeadPayload {
    id?: number | string;
    fullName?: string;
    email?: string;
    phone?: string;
    conversationId?: string | number;
    meetingId?: string | number;
    clientUserAgent?: string;
}

// Donde se cerro una venta registrada a mano. Meta lo recibe tal cual como `action_source`:
// quiere el lugar real del cierre, no el sistema que lo registro.
export type MetaCapiSaleOrigin = "chat" | "phone_call" | "physical_store" | "website";

export const META_CAPI_SALE_ORIGIN_OPTIONS: Array<{ value: MetaCapiSaleOrigin; label: string; hint: string }> = [
    { value: "chat", label: "Chat", hint: "WhatsApp, Instagram, Messenger u otra conversación" },
    { value: "phone_call", label: "Llamada telefónica", hint: "Se cerró por teléfono" },
    { value: "physical_store", label: "Tienda física", hint: "El cliente fue al local" },
    { value: "website", label: "Página web", hint: "El cliente compró o se registró en la web" },
];

export interface SendMetaCapiEventParams {
    eventKind: Exclude<MetaCapiEventKind, "test">;
    lead: MetaCapiLeadPayload;
    channel: string;
    appointmentDate: string;
    appointmentTime: string;
    saleOrigin?: MetaCapiSaleOrigin;
}

// Las dos pruebas que el negocio puede mandar. "WhatsApp con anuncio" sale como
// QualifiedLead al conjunto de WhatsApp y necesita un clic real (ctwa_clid); "Otra red
// social, sin anuncio" sale como Schedule + chat al conjunto principal.
export type MetaCapiTestScenario = "whatsapp_ad" | "no_ad";

export const META_CAPI_TEST_SCENARIOS: Array<{ value: MetaCapiTestScenario; label: string; hint: string }> = [
    {
        value: "whatsapp_ad",
        label: "WhatsApp con anuncio",
        hint: "Alguien llegó desde un anuncio de clic a WhatsApp y agendó. Va al conjunto de WhatsApp.",
    },
    {
        value: "no_ad",
        label: "Otra red social, sin anuncio",
        hint: "Alguien escribió por Instagram, Messenger, TikTok o WhatsApp sin anuncio y agendó. Va al conjunto principal.",
    },
];

export const META_CAPI_NO_AD_CHANNELS: Array<{ value: string; label: string }> = [
    { value: "instagram", label: "Instagram" },
    { value: "messenger", label: "Messenger (Facebook)" },
    { value: "tiktok", label: "TikTok" },
    { value: "whatsapp", label: "WhatsApp, sin anuncio" },
    { value: "telegram", label: "Telegram" },
];

export interface TestMetaCapiEventParams {
    lead: Required<Pick<MetaCapiLeadPayload, "fullName">> & MetaCapiLeadPayload;
    channel: string;
    appointmentDate: string;
    appointmentTime: string;
    testEventCode?: string;
    scenario?: MetaCapiTestScenario;
    // Solo para "WhatsApp con anuncio". Vacio = el clic real mas reciente del negocio.
    ctwaClid?: string;
    // true = solo arma el payload y lo devuelve, sin mandarlo a Meta.
    preview?: boolean;
}

export interface MetaCapiTestAdClick {
    source: "manual" | "conversation";
    conversationId?: string;
    date?: string;
}

export interface MetaCapiEventResponse {
    ok: boolean;
    sent: boolean;
    skipped: boolean;
    reason?: string;
    testMode?: boolean;
    eventId?: string;
    response?: unknown;
    error?: string;
    // Solo en las pruebas: el payload exacto, el conjunto al que va y de donde salio el clic.
    preview?: boolean;
    payload?: unknown;
    datasetId?: string;
    adClick?: MetaCapiTestAdClick | null;
}

export const META_CAPI_DEFAULT_CONFIG: MetaCapiConfig = {
    configured: false,
    accountId: 0,
    graphVersion: "v20.0",
    datasetId: "",
    tokenLast4: "",
    eventSourceUrl: "",
    eventName: "Schedule",
    source: "chatwoot",
    systemName: "Simplia Leads",
    appointmentStatus: "scheduled",
    actionSource: "website",
    defaultChannel: "whatsapp",
    clientUserAgent: "Mozilla/5.0",
    testEventCode: "",
    whatsappBusinessAccountId: "",
    pageId: "",
    messagingDatasetId: "",
    messengerDatasetId: "",
    instagramAccountId: "",
    instagramDatasetId: "",
    datasetAssignment: {},
    enabled: true,
};

export const META_CAPI_DEFAULT_TEST_EVENT: TestMetaCapiEventParams = {
    lead: {
        fullName: "Juan Gomez",
        email: "juan@gmail.com",
        phone: "593980267511",
        conversationId: "test-capi-conversation",
        meetingId: "test-capi-meeting",
    },
    channel: "whatsapp",
    appointmentDate: "",
    appointmentTime: "15:00:00",
};
