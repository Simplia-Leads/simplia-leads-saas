/**
 * Filtros del «Listado de Conversaciones» (pestaña Conversaciones).
 *
 * Puro a propósito: la pantalla proyecta cada conversación a un `ConversationFilterSubject` (con
 * `lib/leadDisplay`, que sabe leer mensajes y atributos) y aquí solo se decide si pasa. Así las reglas se
 * prueban sin React (`tests/domain/conversationListFilters.test.mjs`).
 *
 * Reglas que no son obvias:
 * - **«Sin respuesta»** es una conversación cuyo último mensaje visible lo escribió el cliente. Una respuesta
 *   del asistente cuenta como respuesta: es lo que el cliente ve. Para «nadie del equipo le respondió» existe
 *   «Leads por atender».
 * - **«Sin etiqueta»** elige las conversaciones que no traen ninguna (las que el asistente todavía no clasificó). Es
 *   excluyente con el filtro de etiquetas: una conversación sin etiqueta no puede tener «alguna de estas».
 * - **Etiquetas**, tres modos: «tiene alguna» (OR), «tiene todas» (AND) y «solo estas» (las etiquetas de la
 *   conversación son exactamente las elegidas, ni una más). Con ninguna etiqueta elegida, el filtro no aplica.
 * - **Campaña** sale solo del anuncio por el que llegó el lead (`lead_ad_attributions`, decisión del dueño,
 *   2026-12-26): la pantalla la pone en el sujeto. `CAMPAIGN_NONE` elige las conversaciones sin ninguna.
 * - **Canal**: los logos se encienden y apagan; ninguno encendido = todos los canales.
 * - **Producto**: se ofrecen los del catálogo y las preguntas filtro del negocio (`organization_catalog_products`,
 *   «con lo que se creó») más los que traen las filas, comparados con `foldProductValue`, el mismo del reparto.
 * - **Las etiquetas que se ofrecen son solo las que tienen las conversaciones de la sección** (decisión del dueño,
 *   2026-12-26): ofrecer todas las del negocio hacía elegir etiquetas que no traía ninguna fila.
 * - **No hay filtro de estado** (abierta, pendiente, pospuesta, resuelta): el dueño lo quitó el 2026-12-26 porque no
 *   dice nada de cómo va el lead; eso lo dicen las etiquetas y las bandejas.
 */

import { foldProductValue } from "../products/assignableProducts";
import { CHANNEL_DISPLAY_NAME } from "../channels/leadChannel";
import type { ChannelSlug } from "../channels/channelCatalog";

export type ConversationLabelMatchMode = "any" | "all" | "only";

/** Valor del filtro de campaña que elige las conversaciones que no traen ninguna. */
export const CAMPAIGN_NONE = "__sin_campana__";
/** Valor del filtro de producto que elige las conversaciones que no traen ninguno. */
export const PRODUCT_NONE = "__sin_producto__";

export type ConversationListFilters = {
    unansweredOnly: boolean;
    /** Solo las conversaciones sin ninguna etiqueta. */
    withoutLabel: boolean;
    /** "" = todas. */
    campaign: string;
    labels: string[];
    labelMode: ConversationLabelMatchMode;
    /** "" = todos. */
    product: string;
    /** Slugs de canal encendidos (`whatsapp`, `web_widget`…). Vacío = todos. */
    channels: string[];
};

export const EMPTY_CONVERSATION_LIST_FILTERS: ConversationListFilters = {
    unansweredOnly: false,
    withoutLabel: false,
    campaign: "",
    labels: [],
    labelMode: "any",
    product: "",
    channels: [],
};

export type ConversationFilterSubject = {
    labels: readonly string[];
    /** Quién escribió el último mensaje visible; null si no hay ninguno. */
    lastMessageRole: "incoming" | "outgoing" | null;
    campaign: string;
    product: string;
    /** Slug del canal (`channelSlugFromName`). */
    channel?: string;
};

/** Lo que dice la columna «Campaña» cuando el lead no trae ninguna. */
export const NO_CAMPAIGN_LABEL = "Sin campaña";

const fold = (value: string) => value.trim().toLowerCase();

export const hasConversationListFilters = (filters: ConversationListFilters): boolean =>
    filters.unansweredOnly
    || filters.withoutLabel
    || filters.campaign !== ""
    || filters.labels.length > 0
    || filters.product !== ""
    || filters.channels.length > 0;

const matchesLabels = (subjectLabels: readonly string[], wanted: readonly string[], mode: ConversationLabelMatchMode) => {
    if (wanted.length === 0) return true;
    const have = new Set(subjectLabels.map(fold));
    const want = [...new Set(wanted.map(fold))];
    if (mode === "any") return want.some((label) => have.has(label));
    if (mode === "all") return want.every((label) => have.has(label));
    return have.size === want.length && want.every((label) => have.has(label));
};

const matchesOptional = (value: string, wanted: string, noneValue: string, compare: (text: string) => string = fold) => {
    if (wanted === "") return true;
    if (wanted === noneValue) return value.trim() === "";
    return compare(value) === compare(wanted);
};

export const matchesConversationListFilters = (
    subject: ConversationFilterSubject,
    filters: ConversationListFilters,
): boolean => {
    if (filters.unansweredOnly && subject.lastMessageRole !== "incoming") return false;
    if (filters.withoutLabel && subject.labels.some((label) => fold(label) !== "")) return false;
    if (!matchesOptional(subject.campaign, filters.campaign, CAMPAIGN_NONE)) return false;
    if (!matchesOptional(subject.product, filters.product, PRODUCT_NONE, foldProductValue)) return false;
    if (filters.channels.length > 0 && !filters.channels.includes(subject.channel ?? "")) return false;
    return matchesLabels(subject.labels, filters.labels, filters.labelMode);
};

export type ConversationFilterOptions = {
    campaigns: string[];
    products: string[];
    labels: string[];
    /** Los canales que traen las filas, en el orden de `CHANNEL_FILTER_ORDER`. */
    channels: string[];
    hasWithoutCampaign: boolean;
    hasWithoutProduct: boolean;
};

/** El orden de los logos en la barra. */
export const CHANNEL_FILTER_ORDER = ["whatsapp", "instagram", "facebook", "tiktok", "telegram", "web_widget", "otro"] as const;

const sortedUnique = (values: Iterable<string>) => {
    const byKey = new Map<string, string>();
    for (const value of values) {
        const trimmed = value.trim();
        if (!trimmed) continue;
        const key = fold(trimmed);
        if (!byKey.has(key)) byKey.set(key, trimmed);
    }
    return [...byKey.values()].sort((a, b) => a.localeCompare(b, "es"));
};

/** Productos del catálogo primero (su grafía gana), después los que solo traen las filas; sin repetir por `fold`. */
const mergeProducts = (catalogProducts: readonly string[], rowProducts: readonly string[]): string[] => {
    const byFold = new Map<string, string>();
    for (const value of [...catalogProducts, ...rowProducts]) {
        const trimmed = value.trim();
        const key = foldProductValue(trimmed);
        if (key && !byFold.has(key)) byFold.set(key, trimmed);
    }
    return [...byFold.values()].sort((a, b) => a.localeCompare(b, "es"));
};

/**
 * Las campañas, etiquetas y canales salen de las conversaciones de la sección, no de una lista fija: lo que ninguna
 * fila trae no se ofrece, y lo nuevo aparece solo. Los productos suman además los del catálogo del negocio.
 */
export const collectConversationFilterOptions = (
    subjects: readonly ConversationFilterSubject[],
    catalogProducts: readonly string[] = [],
): ConversationFilterOptions => {
    const presentChannels = new Set(subjects.map((subject) => subject.channel ?? "").filter(Boolean));
    return {
        campaigns: sortedUnique(subjects.map((subject) => subject.campaign)),
        products: mergeProducts(catalogProducts, subjects.map((subject) => subject.product)),
        labels: sortedUnique(subjects.flatMap((subject) => subject.labels)),
        channels: CHANNEL_FILTER_ORDER.filter((channel) => presentChannels.has(channel)),
        hasWithoutCampaign: subjects.some((subject) => subject.campaign.trim() === ""),
        hasWithoutProduct: subjects.some((subject) => subject.product.trim() === ""),
    };
};

export type FilterChoice = { value: string; label: string };

/** Lo que pinta la barra (`LeadFilterBar`, en `shared/`), ya armado: la barra no conoce los valores centinela. */
export type FilterBarChoices = {
    channelItems: Array<{ slug: ChannelSlug; label: string }>;
    campaignOptions: FilterChoice[];
    productOptions: FilterChoice[];
    labelOptions: string[];
};

const isChannelSlug = (value: string): value is ChannelSlug => value in CHANNEL_DISPLAY_NAME;

export const filterBarChoices = (options: ConversationFilterOptions): FilterBarChoices => ({
    channelItems: options.channels.filter(isChannelSlug).map((slug) => ({ slug, label: CHANNEL_DISPLAY_NAME[slug] })),
    campaignOptions: [
        ...(options.hasWithoutCampaign ? [{ value: CAMPAIGN_NONE, label: NO_CAMPAIGN_LABEL }] : []),
        ...options.campaigns.map((campaign) => ({ value: campaign, label: campaign })),
    ],
    productOptions: [
        ...(options.hasWithoutProduct ? [{ value: PRODUCT_NONE, label: "Sin producto" }] : []),
        ...options.products.map((product) => ({ value: product, label: product })),
    ],
    labelOptions: options.labels,
});
