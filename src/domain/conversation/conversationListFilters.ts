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
 * - **Campaña** sale de `campana`, después `utm_campaign` y después `origen`: el mismo orden que los reportes
 *   (`reportDataExtractors`). `CAMPAIGN_NONE` elige las conversaciones sin ninguna.
 * - **Las etiquetas que se ofrecen son solo las que tienen las conversaciones de la sección** (decisión del dueño,
 *   2026-12-26): ofrecer todas las del negocio hacía elegir etiquetas que no traía ninguna fila.
 * - **No hay filtro de estado** (abierta, pendiente, pospuesta, resuelta): el dueño lo quitó el 2026-12-26 porque no
 *   dice nada de cómo va el lead; eso lo dicen las etiquetas y las bandejas.
 */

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
};

export const EMPTY_CONVERSATION_LIST_FILTERS: ConversationListFilters = {
    unansweredOnly: false,
    withoutLabel: false,
    campaign: "",
    labels: [],
    labelMode: "any",
    product: "",
};

export type ConversationFilterSubject = {
    labels: readonly string[];
    /** Quién escribió el último mensaje visible; null si no hay ninguno. */
    lastMessageRole: "incoming" | "outgoing" | null;
    campaign: string;
    product: string;
};

/** Lo que dice la columna «Campaña» cuando el lead no trae ninguna. */
export const NO_CAMPAIGN_LABEL = "Sin campaña";

const text = (value: unknown): string => {
    if (value === null || value === undefined) return "";
    if (typeof value === "string") return value.trim();
    if (typeof value === "number" || typeof value === "boolean") return String(value).trim();
    return "";
};

/** La campaña de una conversación, con la misma precedencia que los reportes. "" si no tiene. */
export const conversationCampaign = (attrs: Record<string, unknown>): string =>
    text(attrs.campana) || text(attrs.utm_campaign) || text(attrs.origen);

const fold = (value: string) => value.trim().toLowerCase();

export const hasConversationListFilters = (filters: ConversationListFilters): boolean =>
    filters.unansweredOnly
    || filters.withoutLabel
    || filters.campaign !== ""
    || filters.labels.length > 0
    || filters.product !== "";

const matchesLabels = (subjectLabels: readonly string[], wanted: readonly string[], mode: ConversationLabelMatchMode) => {
    if (wanted.length === 0) return true;
    const have = new Set(subjectLabels.map(fold));
    const want = [...new Set(wanted.map(fold))];
    if (mode === "any") return want.some((label) => have.has(label));
    if (mode === "all") return want.every((label) => have.has(label));
    return have.size === want.length && want.every((label) => have.has(label));
};

const matchesOptional = (value: string, wanted: string, noneValue: string) => {
    if (wanted === "") return true;
    if (wanted === noneValue) return value === "";
    return fold(value) === fold(wanted);
};

export const matchesConversationListFilters = (
    subject: ConversationFilterSubject,
    filters: ConversationListFilters,
): boolean => {
    if (filters.unansweredOnly && subject.lastMessageRole !== "incoming") return false;
    if (filters.withoutLabel && subject.labels.some((label) => fold(label) !== "")) return false;
    if (!matchesOptional(subject.campaign, filters.campaign, CAMPAIGN_NONE)) return false;
    if (!matchesOptional(subject.product, filters.product, PRODUCT_NONE)) return false;
    return matchesLabels(subject.labels, filters.labels, filters.labelMode);
};

export type ConversationFilterOptions = {
    campaigns: string[];
    products: string[];
    labels: string[];
    hasWithoutCampaign: boolean;
    hasWithoutProduct: boolean;
};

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

/**
 * Las opciones salen de las conversaciones de la sección, no de una lista fija: una campaña, un producto o una
 * etiqueta que ninguna fila trae no se ofrece, y uno nuevo aparece solo.
 */
export const collectConversationFilterOptions = (
    subjects: readonly ConversationFilterSubject[],
): ConversationFilterOptions => ({
    campaigns: sortedUnique(subjects.map((subject) => subject.campaign)),
    products: sortedUnique(subjects.map((subject) => subject.product)),
    labels: sortedUnique(subjects.flatMap((subject) => subject.labels)),
    hasWithoutCampaign: subjects.some((subject) => subject.campaign === ""),
    hasWithoutProduct: subjects.some((subject) => subject.product === ""),
});
