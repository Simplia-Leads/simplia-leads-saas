import { DEFAULT_META_GRAPH_VERSION } from "./metaGraphVersion";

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

/**
 * Lo que guarda la tarjeta de Conversions API. **No lleva token ni versión de la Graph API**: son
 * la credencial compartida de Meta, que se guarda una sola vez arriba (decisión del dueño,
 * 2026-12-14). Tampoco lleva `testEventCode`: el código de Probar eventos es distinto en cada
 * conjunto de datos y vive dentro del panel de prueba, sin guardarse.
 */
export interface SaveMetaCapiConfigParams {
    datasetId: string;
    eventSourceUrl: string;
    eventName?: string;
    source?: string;
    systemName: string;
    appointmentStatus?: string;
    actionSource?: string;
    defaultChannel?: string;
    clientUserAgent?: string;
    whatsappBusinessAccountId?: string;
    pageId?: string;
    enabled?: boolean;
    accountId?: number;
}

/**
 * La credencial de Meta del negocio: UN token y UNA versión de la Graph API para Meta Ads Insights
 * y para Conversions API. El token completo nunca llega al navegador.
 */
export interface MetaCredential {
    connected: boolean;
    tokenLast4: string;
    graphVersion: string;
    /** Permisos que Meta dice que tiene el token. Solo viene al verificar. */
    scopes?: string[];
    /** Segundos Unix; 0 = no vence. */
    expiresAt?: number;
    problems?: Array<{ code: string; problem: string; fix: string }>;
    notices?: string[];
    passed?: string[];
    checkedAt?: string;
}

export interface SaveMetaCredentialParams {
    /** Vacío conserva el token guardado; solo se manda al cambiarlo. */
    accessToken?: string;
    graphVersion?: string;
    accountId?: number;
}

/** Estado real, leído de Meta, de la asignación de un conjunto a la cuenta publicitaria. */
export interface MetaDatasetAssignmentCheck {
    key: string;
    datasetId: string;
    /** El nombre que Meta le da al conjunto dentro de la cuenta publicitaria; vacío si no aparece. */
    datasetName: string;
    /** Portafolio de Meta dueño del conjunto; vacíos si Meta no lo dijo. */
    businessId: string;
    businessName: string;
    checked: boolean;
    assigned: boolean;
    /** Si el conjunto aparece en la lista de la cuenta publicitaria. */
    inList: boolean;
    adAccountId: string;
    error: string;
}

/** Un conjunto de datos que la cuenta publicitaria ya tiene (solo informativo). */
export interface MetaAdAccountDataset {
    id: string;
    name: string;
    /** Portafolio dueño del conjunto; vacíos si Meta no lo devolvió. */
    businessId: string;
    businessName: string;
}

export interface MetaDatasetAssignmentResponse {
    ok: boolean;
    adAccountId: string;
    assignments: MetaDatasetAssignmentCheck[];
    /** Todos los conjuntos que la cuenta publicitaria tiene hoy, no solo los de Simplia Leads. */
    datasets: MetaAdAccountDataset[];
    datasetsChecked: boolean;
    datasetsError: string;
}

export type MetaDatasetAssignmentKey = "principal" | "whatsapp";

export interface MetaAssignDatasetResult {
    ok: boolean;
    key: MetaDatasetAssignmentKey;
    datasetId: string;
    assigned: boolean;
    already: boolean;
    error: string;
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
        value: "no_ad",
        label: "Conjunto principal — sin anuncio de WhatsApp",
        hint: "Instagram, Messenger, TikTok, Telegram, WhatsApp sin anuncio, tu web y las ventas "
            + "registradas a mano. Va a tu conjunto de datos principal.",
    },
    {
        value: "whatsapp_ad",
        label: "WhatsApp con anuncio",
        hint: "Alguien llegó desde un anuncio de clic a WhatsApp y agendó. Va al conjunto de WhatsApp, "
            + "que solo existe si conectaste tu cuenta de WhatsApp Business.",
    },
];

/** Qué acción se simula en la prueba. Antes solo se podía probar la cita. */
export type MetaCapiTestKind = "appointment" | "sale";

export const META_CAPI_TEST_KINDS: Array<{ value: MetaCapiTestKind; label: string; hint: string }> = [
    { value: "appointment", label: "Cita agendada", hint: "Lo que se avisa cuando un lead agenda." },
    { value: "sale", label: "Venta exitosa", hint: "Lo que se avisa cuando se registra una venta, con su monto." },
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
    // Nombre del evento que Meta debe recibir: lo decide la acción elegida (cita o venta).
    eventName?: string;
    // Monto, solo en la prueba de venta: Meta exige `value` para `Purchase`.
    value?: number;
}

/** Lo que Meta contesta cuando rechaza un evento. El texto de Meta manda sobre el nuestro. */
export interface MetaCapiErrorInfo {
    title: string;
    message: string;
    raw: string;
    code: number;
    subcode: number;
    fbtraceId: string;
    status: number;
    body?: unknown;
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
    // Lo que contestó Meta, literal, cuando rechazó el evento.
    metaError?: MetaCapiErrorInfo | null;
    // Solo en las pruebas: el payload exacto, el conjunto al que va y de donde salio el clic.
    preview?: boolean;
    payload?: unknown;
    datasetId?: string;
    adClick?: MetaCapiTestAdClick | null;
}

export const META_CAPI_DEFAULT_CONFIG: MetaCapiConfig = {
    configured: false,
    accountId: 0,
    graphVersion: DEFAULT_META_GRAPH_VERSION,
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
    // La pantalla los rellena con hoy y la hora actual de Guayaquil: una prueba representa algo que
    // acaba de pasar. Antes la hora era `15:00:00` fija, que en una prueba de la noche no significa
    // nada y obliga a corregirla a mano.
    appointmentDate: "",
    appointmentTime: "",
};
