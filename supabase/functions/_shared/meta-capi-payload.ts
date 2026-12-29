// Constructor compartido del payload de Meta CAPI.
//
// Lo usan la Edge Function `meta-capi` (disparada por un clic en el dashboard) y
// `meta-capi-sweeper` (cron que barre la base). Ambas vias deben producir el MISMO
// `event_id` para la misma conversion, porque es la unica forma de que Meta deduplique
// en vez de contar la conversion dos veces.

/* eslint-disable @typescript-eslint/no-explicit-any */

type UnknownRecord = Record<string, any>;

export type MetaEventKind = "appointment" | "sale" | "lead" | "test";

export const GUAYAQUIL_UTC_OFFSET = "-05:00";

// Meta rechaza eventos de mas de 7 dias (error_subcode 2804003). Se deja una hora de
// margen para que un evento no se vuelva invalido entre que se arma y que se envia.
export const META_EVENT_MAX_AGE_SECONDS = 7 * 24 * 60 * 60 - 60 * 60;

export const cleanText = (value: unknown) => String(value ?? "").trim();

export const normalizeEmail = (value: unknown) => cleanText(value).toLowerCase();

// Meta pide el celular solo con digitos y con el codigo de pais, sin «+» ni ceros de marcacion.
// Quien lo escribe puede poner `+593 98 026 7511`, `+49 151 2345678`, `00593…`, `(593) 98-026-7511`
// o el numero local `098…`: todo eso llega aqui, y se resuelve en el servidor para que ningun
// cliente (la pantalla de prueba, n8n, una importacion) tenga que acordarse de limpiarlo.
export const normalizePhone = (value: unknown) => {
    let text = cleanText(value).replace(/\D/g, "");
    // «00» es el prefijo internacional de marcacion (00593…, 0049…): no forma parte del numero.
    if (text.startsWith("00")) text = text.replace(/^0+/, "");
    if (text.startsWith("09") && text.length === 10) text = `593${text.slice(1)}`;
    else if (text.startsWith("9") && text.length === 9) text = `593${text}`;
    return text;
};

export const normalizeNameText = (value: unknown) =>
    cleanText(value)
        .toLowerCase()
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "");

/**
 * Name, email and phone of a `cw.conversations_current_v2` row for Meta matching. The `nombre_completo`, `correo` and
 * `celular` columns are filled by the Chatwoot webhook only from custom attributes, so the contact's own fields in
 * `meta.sender` are the fallback. Same precedence the screen used before the sale moved to the server
 * (`getLeadName`, `getLeadEmail` and `getRawLeadPhone || getLeadPhone` in src/lib/leadDisplay.ts): the channel name
 * and phone first, the confirmed email first. Without it, a contact with no custom attributes became
 * `skipped_no_match` even though Chatwoot had their phone (Codex review on PR #145).
 */
export const resolveConversationLeadIdentity = (row: {
    nombre_completo?: unknown;
    correo?: unknown;
    celular?: unknown;
    meta?: unknown;
}) => {
    const meta = row.meta && typeof row.meta === "object" && !Array.isArray(row.meta)
        ? row.meta as Record<string, unknown>
        : {};
    const sender = meta.sender && typeof meta.sender === "object" && !Array.isArray(meta.sender)
        ? meta.sender as Record<string, unknown>
        : {};
    return {
        fullName: cleanText(sender.name) || cleanText(row.nombre_completo),
        email: cleanText(row.correo) || cleanText(sender.email),
        phone: cleanText(sender.phone_number) || cleanText(row.celular),
    };
};

export const splitFullName = (value: unknown) => {
    const clean = normalizeNameText(value)
        .replace(/[^a-zñ\s]/g, "")
        .replace(/\s+/g, " ")
        .trim();
    const parts = clean.split(" ").filter(Boolean);
    return {
        firstName: parts[0] || "",
        lastName: parts.length > 1 ? parts.slice(1).join(" ") : "",
    };
};

export const sha256Hex = async (value: string) => {
    const bytes = new TextEncoder().encode(value);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
};

export const normalizeChannel = (value: unknown, fallback: string) => {
    const text = cleanText(value)
        .replace(/^Channel::/i, "")
        .replace(/\s+/g, "_")
        .toLowerCase();
    return text || fallback;
};

// Mismo algoritmo que `src/domain/lead/amount.ts`: el separador mas a la derecha es el
// decimal, y un separador unico seguido de tres digitos es de miles (10.000 / 10,000).
export const parseAmount = (value: unknown) => {
    const raw = cleanText(value);
    if (!raw) return 0;

    let normalized = raw.replace(/[^0-9,.-]/g, "");
    const lastComma = normalized.lastIndexOf(",");
    const lastDot = normalized.lastIndexOf(".");

    if (lastComma >= 0 && lastDot >= 0) {
        const decimalSeparator = lastComma > lastDot ? "," : ".";
        const groupingSeparator = decimalSeparator === "," ? "." : ",";
        normalized = normalized.split(groupingSeparator).join("");
        normalized = normalized.replace(decimalSeparator, ".");
    } else if (lastComma >= 0 || lastDot >= 0) {
        const separator = lastComma >= 0 ? "," : ".";
        const separatorIndex = Math.max(lastComma, lastDot);
        const decimalDigits = normalized.length - separatorIndex - 1;
        const occurrences = normalized.split(separator).length - 1;

        if (occurrences > 1 || decimalDigits === 3) {
            normalized = normalized.split(separator).join("");
        } else {
            normalized = normalized.replace(separator, ".");
        }
    }

    const parsed = Number.parseFloat(normalized);
    return Number.isFinite(parsed) ? parsed : 0;
};

const STANDARD_EVENT_NAMES = [
    "AddPaymentInfo",
    "AddToCart",
    "AddToWishlist",
    "CompleteRegistration",
    "Contact",
    "CustomizeProduct",
    "Donate",
    "FindLocation",
    "InitiateCheckout",
    "Lead",
    "PageView",
    "Purchase",
    "Schedule",
    "Search",
    "StartTrial",
    "SubmitApplication",
    "Subscribe",
    "ViewContent",
];

const STANDARD_EVENT_BY_LOWERCASE = new Map(
    STANDARD_EVENT_NAMES.map((name) => [name.toLowerCase(), name]),
);

export const STANDARD_EVENT_BY_KIND: Record<string, string> = {
    appointment: "Schedule",
    sale: "Purchase",
    lead: "Lead",
};

// Meta no acepta los mismos nombres en eventos de mensajeria que en eventos web: `Schedule`
// se rechaza con el subcodigo 2804066. Para `business_messaging` solo valen nombres como
// `Purchase`, `LeadSubmitted`, `QualifiedLead` o `ViewContent`.
export const MESSAGING_EVENT_BY_KIND: Record<string, string> = {
    appointment: "QualifiedLead",
    sale: "Purchase",
    lead: "LeadSubmitted",
};

const MESSAGING_EVENT_NAMES = ["Purchase", "LeadSubmitted", "QualifiedLead", "ViewContent"];

const MESSAGING_EVENT_BY_LOWERCASE = new Map(
    MESSAGING_EVENT_NAMES.map((name) => [name.toLowerCase(), name]),
);

// Meta distingue mayusculas: "purchase" se registra como evento personalizado y no como
// el estandar `Purchase`, asi que no sirve para optimizar campanas.
export const normalizeEventName = (value: unknown, messaging = false) => {
    const text = cleanText(value);
    if (!text) return "";
    const lower = text.toLowerCase();
    if (messaging) {
        return MESSAGING_EVENT_BY_LOWERCASE.get(lower)
            || STANDARD_EVENT_BY_LOWERCASE.get(lower)
            || text;
    }
    return STANDARD_EVENT_BY_LOWERCASE.get(lower) || text;
};

export const resolveEventName = (params: {
    kind: MetaEventKind;
    explicit?: unknown;
    configured?: unknown;
    messaging?: boolean;
}) => {
    const messaging = params.messaging === true;
    const explicit = normalizeEventName(params.explicit, messaging);
    if (explicit) return explicit;

    // «Schedule» es válido para web, pero Meta lo rechaza en mensajería.
    if (params.kind === "test" && messaging) return "QualifiedLead";

    const mapped = messaging
        ? MESSAGING_EVENT_BY_KIND[params.kind]
        : STANDARD_EVENT_BY_KIND[params.kind];
    if (mapped) return mapped;

    const configured = normalizeEventName(params.configured, messaging);
    if (configured) return configured;

    return messaging ? "LeadSubmitted" : "Lead";
};

const MESSAGING_CHANNEL_BY_CHANNEL: Record<string, string> = {
    whatsapp: "whatsapp",
    wa: "whatsapp",
    instagram: "instagram",
    ig: "instagram",
    facebook: "messenger",
    messenger: "messenger",
};

// Canales donde el cliente llego por la pagina web (un formulario o una agenda web). Son los
// unicos que Meta debe ver como `website`.
const WEB_CHANNELS = new Set(["web", "website", "sitio_web", "pagina_web", "formulario", "form", "web_widget"]);

const isManualChannel = (channel: string) =>
    channel.startsWith("ingreso_manual") || channel === "manual";

// Donde se cerro una venta registrada a mano. El asesor lo elige en "Registrar Venta Manual" y
// viaja tal cual como `action_source`, porque Meta quiere el lugar real del cierre, no el
// sistema que lo registro.
export const SALE_ORIGINS = ["chat", "phone_call", "physical_store", "website"] as const;
export type SaleOrigin = typeof SALE_ORIGINS[number];

const SALE_ORIGIN_ALIASES: Record<string, SaleOrigin> = {
    chat: "chat",
    whatsapp: "chat",
    mensaje: "chat",
    phone_call: "phone_call",
    llamada: "phone_call",
    telefono: "phone_call",
    phone: "phone_call",
    physical_store: "physical_store",
    tienda: "physical_store",
    tienda_fisica: "physical_store",
    presencial: "physical_store",
    local: "physical_store",
    website: "website",
    web: "website",
    pagina_web: "website",
};

export const normalizeSaleOrigin = (value: unknown): SaleOrigin | "" => {
    const key = normalizeNameText(value).replace(/\s+/g, "_");
    return SALE_ORIGIN_ALIASES[key] || "";
};

// Regla acordada con Meta (11-nov-2026) y confirmada contra la documentacion oficial de
// Conversions API for Business Messaging (23-nov-2026): el `action_source` dice DONDE el
// cliente hizo la accion, no quien la registro. Que la mande un bot o un asesor desde el
// dashboard no la convierte en evento web.
//
// Cada canal de mensajeria tiene su PROPIO dataset, colgado de un activo distinto, y su propio
// par de identificadores. Un evento solo puede salir como `business_messaging` si existen las
// dos cosas para ese canal; si falta cualquiera, Meta lo rechaza (subcodigos 2804132 / 2804066)
// o no lo atribuye, asi que se manda como `chat` al dataset principal.
//
//   whatsapp  -> dataset de la cuenta de WhatsApp Business (POST /<waba>/dataset)
//                `whatsapp_business_account_id` + `ctwa_clid` (solo conversaciones de anuncio)
//   messenger -> dataset de la pagina de Facebook (POST /<page>/dataset)
//                `page_id` + `page_scoped_user_id` (el PSID; no hay identificador de clic)
//   instagram -> dataset de la cuenta de Instagram (POST /<ig-user>/dataset)
//                `instagram_business_account_id` + `ig_sid` (el IGSID, que es el id del
//                usuario en la conversacion, NO un identificador de clic)
//
// Messenger e Instagram no exigen que la conversacion venga de un anuncio: la documentacion
// no pide ningun identificador de clic para esos dos canales.
//
// - Venta manual -> el lugar del cierre que eligio el asesor; sin ese dato, `system_generated`.
// - Solo un canal web real -> `website`.
// - TikTok y Telegram -> `chat`: no son canales de mensajeria de Meta.
// ALCANCE (24-nov-2026): solo WhatsApp lee de que anuncio vino la conversacion.
//
// Messenger (Facebook), Instagram y TikTok Ads quedan FUERA DE ALCANCE por ahora. Sus
// conversiones SI se le avisan a Meta, como `chat` al conjunto principal, pero el sistema no
// intenta saber si la conversacion nacio de un anuncio de esos canales. Se hara cuando se
// sepa mas del tema. El codigo de Messenger e Instagram ya esta escrito y probado: para
// encenderlos basta con agregar el canal a este conjunto (ademas de tener los permisos
// page_events / instagram_manage_events en el token). TikTok iria por la Events API de
// TikTok, que es otra integracion.
export const AD_ATTRIBUTION_CHANNELS: ReadonlySet<string> = new Set(["whatsapp"]);

export const resolveActionSource = (params: {
    channel?: unknown;
    // Se mantiene por compatibilidad: ya no decide el origen de una conversacion.
    configured?: unknown;
    // Existe el dataset de la cuenta de WhatsApp Business.
    messagingEnabled?: boolean;
    hasAdClickId?: boolean;
    // Existe el dataset de la pagina de Facebook.
    messengerEnabled?: boolean;
    // Existe el dataset de la cuenta de Instagram.
    instagramEnabled?: boolean;
    // Hay PSID (Messenger) o IGSID (Instagram) para identificar la conversacion.
    hasChannelUserId?: boolean;
    saleOrigin?: unknown;
}) => {
    const channel = normalizeChannel(params.channel, "");
    const messagingChannel = MESSAGING_CHANNEL_BY_CHANNEL[channel];

    if (messagingChannel) {
        const usable = AD_ATTRIBUTION_CHANNELS.has(messagingChannel) && (messagingChannel === "whatsapp"
            ? params.messagingEnabled === true && params.hasAdClickId === true
            : messagingChannel === "messenger"
            ? params.messengerEnabled === true && params.hasChannelUserId === true
            : params.instagramEnabled === true && params.hasChannelUserId === true);
        if (usable) {
            return { actionSource: "business_messaging", messagingChannel };
        }
        return { actionSource: "chat", messagingChannel: "" };
    }

    if (isManualChannel(channel)) {
        return {
            actionSource: normalizeSaleOrigin(params.saleOrigin) || "system_generated",
            messagingChannel: "",
        };
    }

    if (WEB_CHANNELS.has(channel)) {
        return { actionSource: "website", messagingChannel: "" };
    }

    return { actionSource: "chat", messagingChannel: "" };
};

const ISO_DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_FIRST_DATE = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/;
const TIME_PREFIX = /^(\d{1,2}):(\d{2})/;

const parseInstant = (value: unknown) => {
    const text = cleanText(value);
    if (!text) return null;
    const millis = Date.parse(text);
    return Number.isFinite(millis) ? millis : null;
};

// El dashboard guarda `fecha_visita` como texto libre: hay `2026-10-01`, `01/10/2026` (dia
// primero, como se escribe en Ecuador), rangos `01/10/2026 - 03/10/2026` y errores de tipeo
// con el ano incompleto. `Date.parse` leeria `01/10/2026` como 10 de enero, asi que la fecha
// se arma a mano y lo que no sea plausible se descarta en vez de inventar un dia.
const isPlausibleDate = (parts: { year: number; month: number; day: number }) =>
    parts.year >= 2000 && parts.year <= 2100
    && parts.month >= 1 && parts.month <= 12
    && parts.day >= 1 && parts.day <= 31;

// Una fecha sin hora se interpreta como mediodia de Guayaquil: evita que un evento de hoy
// quede en el futuro (Meta lo rechaza) o se corra al dia anterior.
const buildGuayaquilInstant = (
    parts: { year: number; month: number; day: number },
    time: unknown,
) => {
    if (!isPlausibleDate(parts)) return null;
    const timeMatch = TIME_PREFIX.exec(cleanText(time));
    const clock = timeMatch
        ? `${timeMatch[1].padStart(2, "0")}:${timeMatch[2]}:00`
        : "12:00:00";
    const month = String(parts.month).padStart(2, "0");
    const day = String(parts.day).padStart(2, "0");
    return parseInstant(`${parts.year}-${month}-${day}T${clock}${GUAYAQUIL_UTC_OFFSET}`);
};

const parseBusinessDate = (date: unknown, time?: unknown) => {
    const dateText = cleanText(date);
    if (!dateText) return null;

    // De un rango (`01/10/2026 - 03/10/2026`) se toma la primera fecha.
    const text = dateText.split(/\s+(?:a|al|-|hasta)\s+/i)[0].trim();
    if (!text) return null;

    const iso = ISO_DATE_ONLY.exec(text);
    if (iso) {
        return buildGuayaquilInstant(
            { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) },
            time,
        );
    }

    // Si tiene forma de fecha con separadores pero no es plausible (ano incompleto, mes 13),
    // se descarta sin intentar `Date.parse`: ese leeria `01/10/206` como el ano 206.
    const dayFirst = DAY_FIRST_DATE.exec(text);
    if (dayFirst) {
        const yearText = dayFirst[3];
        if (yearText.length === 3) return null;
        const year = yearText.length === 2 ? 2000 + Number(yearText) : Number(yearText);
        return buildGuayaquilInstant(
            { year, month: Number(dayFirst[2]), day: Number(dayFirst[1]) },
            time,
        );
    }

    return parseInstant(dateText);
};

export const guayaquilDateKey = (unixSeconds: number) => {
    const shifted = new Date((unixSeconds - 5 * 60 * 60) * 1000);
    return shifted.toISOString().slice(0, 10);
};

export interface EventTimeResult {
    unixSeconds: number;
    dateKey: string;
    tooOld: boolean;
    source: "sale" | "appointment" | "occurred_at" | "now";
}

// El `event_time` debe ser cuando ocurrio la conversion, no cuando se envia: de eso dependen
// las ventanas de atribucion de Meta.
export const resolveEventTime = (params: {
    kind: MetaEventKind;
    saleDate?: unknown;
    appointmentDate?: unknown;
    appointmentTime?: unknown;
    occurredAt?: unknown;
    now?: Date;
}): EventTimeResult => {
    const nowMillis = (params.now ?? new Date()).getTime();

    const candidates: Array<{ millis: number | null; source: EventTimeResult["source"] }> =
        params.kind === "sale"
            ? [
                { millis: parseBusinessDate(params.saleDate), source: "sale" },
                { millis: parseInstant(params.occurredAt), source: "occurred_at" },
            ]
            : params.kind === "appointment"
            ? [
                // La conversión sucede al confirmar la reserva, no en la fecha
                // futura de la visita. Ambos caminos usan la misma hora para
                // conservar un event_id estable aunque el cron corra después.
                { millis: parseInstant(params.occurredAt), source: "occurred_at" },
                { millis: parseBusinessDate(params.appointmentDate, params.appointmentTime), source: "appointment" },
            ]
            : [
                { millis: parseBusinessDate(params.appointmentDate, params.appointmentTime), source: "appointment" },
                { millis: parseInstant(params.occurredAt), source: "occurred_at" },
            ];

    const picked = candidates.find((candidate) => candidate.millis !== null);
    const millis = picked?.millis ?? nowMillis;
    const source = picked?.source ?? "now";

    const nowSeconds = Math.floor(nowMillis / 1000);
    const rawSeconds = Math.floor(millis / 1000);
    const unixSeconds = Math.min(rawSeconds, nowSeconds);

    return {
        unixSeconds,
        dateKey: guayaquilDateKey(unixSeconds),
        tooOld: nowSeconds - unixSeconds > META_EVENT_MAX_AGE_SECONDS,
        source,
    };
};

// Determinista a proposito: el navegador y el cron generan el mismo id para la misma
// conversion del mismo dia, y Meta los trata como un solo evento.
export const buildEventId = (params: {
    kind: MetaEventKind;
    conversationId: unknown;
    dateKey?: unknown;
}) => {
    const conversationId = cleanText(params.conversationId);
    if (!conversationId) return "";
    const dateKey = cleanText(params.dateKey);
    return [params.kind, conversationId, dateKey].filter(Boolean).join("_");
};

export interface MetaCapiConfigView {
    systemName?: unknown;
    source?: unknown;
    appointmentStatus?: unknown;
    eventSourceUrl?: unknown;
    eventName?: unknown;
    actionSource?: unknown;
    defaultChannel?: unknown;
    testEventCode?: unknown;
    whatsappBusinessAccountId?: unknown;
    pageId?: unknown;
    // Dataset vinculado a la pagina de Facebook (POST /<page>/dataset). Habilita Messenger.
    messengerDatasetId?: unknown;
    // Cuenta de Instagram Business y su dataset (POST /<ig-user>/dataset). Habilita Instagram.
    instagramAccountId?: unknown;
    instagramDatasetId?: unknown;
    // Dataset vinculado a la cuenta de WhatsApp Business. Si esta vacio, los eventos de
    // mensajeria se envian como `chat` al dataset normal.
    messagingDatasetId?: unknown;
    // Identifica el despliegue que origino el evento en Meta Events Manager
    // (crm_quski_oro, crm_monte_midas, crm_saas, crm_simplia_interno).
    originSystem?: unknown;
}

export interface MetaCapiBuildInput {
    kind: MetaEventKind;
    config: MetaCapiConfigView;
    lead: {
        conversationId?: unknown;
        meetingId?: unknown;
        identityKey?: unknown;
        fullName?: unknown;
        email?: unknown;
        phone?: unknown;
        city?: unknown;
        channel?: unknown;
        // Identificador de la persona dentro del canal, como lo guarda Chatwoot en
        // contact_inbox.source_id: el PSID en Messenger, el IGSID en Instagram.
        channelUserId?: unknown;
    };
    sale?: {
        amountRaw?: unknown;
        amountNumber?: unknown;
        date?: unknown;
        // Donde se cerro la venta manual (chat, phone_call, physical_store, website).
        origin?: unknown;
    };
    appointment?: { date?: unknown; time?: unknown };
    attribution?: {
        ctwaClid?: unknown;
        adSourceId?: unknown;
        adSourceUrl?: unknown;
        adHeadline?: unknown;
        fbp?: unknown;
        fbc?: unknown;
        clientUserAgent?: unknown;
        clientIpAddress?: unknown;
    };
    occurredAt?: unknown;
    explicitEventName?: unknown;
    testEventCode?: unknown;
    now?: Date;
}

export interface MetaCapiBuildResult {
    shouldSend: boolean;
    reason: string;
    skipCode: "" | "no_conversation" | "no_match_data" | "too_old" | "no_value";
    eventId: string;
    eventName: string;
    eventTime: EventTimeResult;
    conversationId: string;
    meetingId: string;
    testMode: boolean;
    // Dataset al que debe ir este evento: el de mensajeria cuando aplica, si no el de la config.
    datasetId: string;
    payload: UnknownRecord | null;
}

export const buildCapiPayload = async (
    input: MetaCapiBuildInput,
): Promise<MetaCapiBuildResult> => {
    const config = input.config || {};
    const lead = input.lead || {};
    const attribution = input.attribution || {};

    const conversationId = cleanText(lead.conversationId);
    const meetingId = cleanText(lead.meetingId) || conversationId;
    const channel = normalizeChannel(lead.channel, cleanText(config.defaultChannel) || "whatsapp");
    const messagingDatasetId = cleanText(config.messagingDatasetId);
    const messengerDatasetId = cleanText(config.messengerDatasetId);
    const instagramDatasetId = cleanText(config.instagramDatasetId);
    const ctwaClid = cleanText(attribution.ctwaClid);
    const channelUserId = cleanText(lead.channelUserId);
    const saleOrigin = normalizeSaleOrigin(input.sale?.origin);
    const { actionSource, messagingChannel } = resolveActionSource({
        channel,
        configured: config.actionSource,
        messagingEnabled: Boolean(messagingDatasetId),
        hasAdClickId: Boolean(ctwaClid),
        messengerEnabled: Boolean(messengerDatasetId),
        instagramEnabled: Boolean(instagramDatasetId),
        hasChannelUserId: Boolean(channelUserId),
        saleOrigin,
    });
    const messaging = actionSource === "business_messaging";
    // Cada canal de mensajeria tiene su propio dataset: el de la cuenta de WhatsApp, el de la
    // pagina o el de la cuenta de Instagram. Mandarlo al que no es termina en rechazo.
    const DATASET_BY_MESSAGING_CHANNEL: Record<string, string> = {
        whatsapp: messagingDatasetId,
        messenger: messengerDatasetId,
        instagram: instagramDatasetId,
    };
    const datasetId = messaging ? (DATASET_BY_MESSAGING_CHANNEL[messagingChannel] || "") : "";
    const eventName = resolveEventName({
        kind: input.kind,
        explicit: input.explicitEventName,
        configured: config.eventName,
        messaging,
    });
    const eventTime = resolveEventTime({
        kind: input.kind,
        saleDate: input.sale?.date,
        appointmentDate: input.appointment?.date,
        appointmentTime: input.appointment?.time,
        occurredAt: input.occurredAt,
        now: input.now,
    });
    // SOLO una prueba lleva `test_event_code`, y el llamador no puede saltarse esta regla.
    // Antes del 2026-12-14 bastaba con mandar `testEventCode` en el cuerpo de `send_event` para
    // que una cita REAL saliera marcada como prueba, y entonces Meta no la cuenta como conversion:
    // una venta perdida sin ningun error a la vista. En pruebas el codigo lo inyecta el transporte
    // (`withStagingTestEventCode`), que es otra capa y no depende de esto.
    const testEventCode = input.kind === "test"
        ? (cleanText(input.testEventCode) || cleanText(config.testEventCode))
        : "";
    const stableEventId = buildEventId({
        kind: input.kind,
        conversationId,
        dateKey: input.kind === "lead" ? "" : eventTime.dateKey,
    });
    // Una conversión real conserva su ID estable para deduplicar navegador/cron.
    // Cada clic en «Enviar prueba» representa un ensayo nuevo en Events Manager.
    const eventId = input.kind === "test" && stableEventId
        ? `${stableEventId}_${crypto.randomUUID()}`
        : stableEventId;

    const fail = (skipCode: MetaCapiBuildResult["skipCode"], reason: string): MetaCapiBuildResult => ({
        shouldSend: false,
        reason,
        skipCode,
        eventId,
        eventName,
        eventTime,
        conversationId,
        meetingId,
        testMode: Boolean(testEventCode),
        datasetId,
        payload: null,
    });

    // Sin conversacion no hay identificador estable, y un id inventado rompe la
    // deduplicacion: es mejor no enviar el evento que duplicarlo en cada reintento.
    if (!conversationId) {
        return fail("no_conversation", "Falta el id de conversacion para construir un event_id estable.");
    }

    const normalizedEmail = normalizeEmail(lead.email);
    const normalizedPhone = normalizePhone(lead.phone);
    const nameParts = splitFullName(lead.fullName);
    const city = normalizeNameText(lead.city).replace(/[^a-z\s]/g, "").replace(/\s+/g, "");

    const userData: UnknownRecord = {};
    if (normalizedEmail) userData.em = [await sha256Hex(normalizedEmail)];
    if (normalizedPhone) userData.ph = [await sha256Hex(normalizedPhone)];
    if (nameParts.firstName) userData.fn = [await sha256Hex(nameParts.firstName)];
    if (nameParts.lastName) userData.ln = [await sha256Hex(nameParts.lastName)];
    if (city) userData.ct = [await sha256Hex(city)];
    if (normalizedPhone || normalizedEmail || nameParts.firstName) {
        userData.country = [await sha256Hex("ec")];
    }

    const externalId = cleanText(lead.identityKey) || conversationId;
    userData.external_id = [await sha256Hex(externalId)];

    // Identificadores de mensajeria. Van sin hashear: no son datos personales, son el id de la
    // cuenta del negocio y el id de la persona dentro de esa conversacion. Cada canal lleva su
    // propia pareja y Meta no espera ninguno fuera de un evento `business_messaging`.
    if (messaging) {
        if (messagingChannel === "whatsapp") {
            if (ctwaClid) userData.ctwa_clid = ctwaClid;
            const wabaId = cleanText(config.whatsappBusinessAccountId);
            if (wabaId) userData.whatsapp_business_account_id = wabaId;
        } else if (messagingChannel === "messenger") {
            const pageId = cleanText(config.pageId);
            if (pageId) userData.page_id = pageId;
            if (channelUserId) userData.page_scoped_user_id = channelUserId;
        } else if (messagingChannel === "instagram") {
            const igId = cleanText(config.instagramAccountId);
            if (igId) userData.instagram_business_account_id = igId;
            if (channelUserId) userData.ig_sid = channelUserId;
        }
    }

    // El navegador y la IP solo tienen sentido cuando el cliente actuo en la web. En una
    // conversacion o en una venta manual no hay navegador del cliente: mandar el del asesor o
    // uno inventado ("Mozilla/5.0") solo baja la calidad del evento.
    if (actionSource === "website") {
        const clientUserAgent = cleanText(attribution.clientUserAgent);
        if (clientUserAgent) userData.client_user_agent = clientUserAgent;
        const clientIpAddress = cleanText(attribution.clientIpAddress);
        if (clientIpAddress) userData.client_ip_address = clientIpAddress;
    }
    const fbp = cleanText(attribution.fbp);
    if (fbp) userData.fbp = fbp;
    const fbc = cleanText(attribution.fbc);
    if (fbc) userData.fbc = fbc;

    // En Messenger e Instagram la persona se identifica con su id dentro de la conversacion
    // (PSID / IGSID), que para Meta es un dato de match por si solo.
    const hasMatchData = Boolean(
        userData.em || userData.ph || userData.fn || userData.ln
        || userData.ctwa_clid || userData.page_scoped_user_id || userData.ig_sid,
    );
    if (!hasMatchData) {
        return fail(
            "no_match_data",
            "Sin datos de match para Meta: falta correo, telefono, nombre o un identificador de la conversacion.",
        );
    }

    if (eventTime.tooOld) {
        return fail("too_old", "El evento tiene mas de 7 dias y Meta lo rechazaria.");
    }

    const amountNumber = Number(input.sale?.amountNumber);
    const amount = Number.isFinite(amountNumber) && amountNumber > 0
        ? amountNumber
        : parseAmount(input.sale?.amountRaw);

    // Meta exige `value` y `currency` en un Purchase de mensajeria. Una venta sin monto
    // registrado se deja pendiente de dato en vez de enviarla y que la rechacen.
    if (messaging && input.kind === "sale" && eventName === "Purchase" && !(amount > 0)) {
        return fail("no_value", "La venta no tiene monto registrado y Meta exige value para Purchase.");
    }

    const customData: UnknownRecord = {
        source: cleanText(config.source) || "chatwoot",
        system: cleanText(config.systemName),
        origin_system: cleanText(config.originSystem) || "crm",
        appointment_status: cleanText(config.appointmentStatus),
        channel,
        appointment_date: cleanText(input.appointment?.date),
        appointment_time: cleanText(input.appointment?.time),
        conversation_id: conversationId,
        meeting_id: meetingId,
        event_kind: input.kind,
        event_time_source: eventTime.source,
    };

    if (eventName === "Purchase" && amount > 0) {
        customData.value = amount;
        customData.currency = "USD";
    }

    // Copia legible del lugar del cierre, para verlo en Events Manager junto al action_source.
    if (saleOrigin && isManualChannel(channel)) {
        customData.sale_origin = saleOrigin;
    }

    const adSourceId = cleanText(attribution.adSourceId);
    if (adSourceId) customData.ad_source_id = adSourceId;
    const adSourceUrl = cleanText(attribution.adSourceUrl);
    if (adSourceUrl) customData.ad_source_url = adSourceUrl;
    const adHeadline = cleanText(attribution.adHeadline);
    if (adHeadline) customData.ad_headline = adHeadline;

    const event: UnknownRecord = {
        event_name: eventName,
        event_time: eventTime.unixSeconds,
        action_source: actionSource,
        event_id: eventId,
        user_data: userData,
        custom_data: customData,
    };

    // `messaging_channel` va al nivel del evento, junto a `action_source`, no dentro de
    // `user_data`. Sin el, Meta no reconoce el evento como conversacion de mensajeria.
    if (messagingChannel) event.messaging_channel = messagingChannel;

    // En eventos que no son web, Meta no pide `event_source_url`.
    const eventSourceUrl = cleanText(config.eventSourceUrl);
    if (eventSourceUrl && actionSource === "website") event.event_source_url = eventSourceUrl;

    const payload: UnknownRecord = { data: [event] };
    if (testEventCode) payload.test_event_code = testEventCode;

    return {
        shouldSend: true,
        reason: "",
        skipCode: "",
        eventId,
        eventName,
        eventTime,
        conversationId,
        meetingId,
        testMode: Boolean(testEventCode),
        datasetId,
        payload,
    };
};
