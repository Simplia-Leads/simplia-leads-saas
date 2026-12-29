/**
 * Selector de clics de anuncio (`ctwa_clid`) de la prueba «WhatsApp con anuncio» de Meta CAPI.
 * Tipos del contrato de la acción `list_ad_clicks` de `meta-capi` y las funciones puras de la
 * pantalla. El servidor decide las reglas (qué es un clic, los días, dónde está el lead):
 * `supabase/functions/_shared/meta-ad-click-list.ts`.
 */

export const AD_CLICK_PAGE_SIZE = 20;
export const AD_CLICK_RECENT_DAYS = 7;

/** Las pestañas de Conversaciones donde puede estar un lead (`CONVERSATIONS_VIEWS`). */
export const AD_CLICK_LEAD_VIEWS = ["listado", "atender", "historial"] as const;
export type AdClickLeadView = (typeof AD_CLICK_LEAD_VIEWS)[number];

export interface AdClickItem {
    conversationId: string;
    name: string;
    phone: string;
    ctwaClid: string;
    /** Instante del primer mensaje de la conversación con ese `ctwa_clid` (ISO). */
    clickedAt: string;
    /** Días completos (24 h, UTC) desde el clic. */
    daysAgo: number;
    view: AdClickLeadView;
}

export interface AdClickListParams {
    search: string;
    /** `7` = «Últimos 7 días»; `null` = «Todos». */
    sinceDays: number | null;
    /** Día (YYYY-MM-DD), inclusive. Vacío = sin límite. */
    from: string;
    to: string;
    page: number;
}

export interface AdClickListResult {
    total: number;
    items: AdClickItem[];
    /** El negocio tiene más clics de los que se alcanzan a leer: los más antiguos no salen. */
    truncated: boolean;
}

/** `ctwa_clid` recortado para leerlo de un vistazo: el texto completo se copia con «Usar este clic». */
export const shortenCtwaClid = (value: string, head = 8, tail = 6): string => {
    const text = String(value ?? "").trim();
    if (text.length <= head + tail + 1) return text;
    return `${text.slice(0, head)}…${text.slice(-tail)}`;
};

/** «hoy», «hace 1 día», «hace N días». */
export const formatClickAge = (daysAgo: number): string => {
    const days = Number.isFinite(daysAgo) ? Math.max(0, Math.trunc(daysAgo)) : 0;
    if (days === 0) return "hoy";
    return days === 1 ? "hace 1 día" : `hace ${days} días`;
};

/** Meta solo acepta clics de menos de 7 días en la prueba: lo marca el servidor, la pantalla lo avisa. */
export const isClickTooOldForMeta = (daysAgo: number): boolean => daysAgo >= AD_CLICK_RECENT_DAYS;

/**
 * Enlace interno a la conversación, en la pestaña donde está el lead. El Listado es la vista por
 * omisión de Conversaciones, así que no lleva `view` (igual que `withConversationsView`).
 */
export const buildAdClickLeadHref = (view: AdClickLeadView, conversationId: string): string => {
    const params = new URLSearchParams({ tab: "chats" });
    if (view === "atender" || view === "historial") params.set("view", view);
    params.set("conversation", String(conversationId));
    return `/?${params.toString()}`;
};

/** Misma forma que `WindowedListPaginationMeta` (lo que pinta `TablePaginationControls`). */
export interface ServerPageMeta {
    total: number;
    page: number;
    pageSize: number;
    pageCount: number;
    startIndex: number;
    endIndex: number;
    canPreviousPage: boolean;
    canNextPage: boolean;
}

/** Metadatos para `TablePaginationControls` cuando la paginación la hace el servidor. */
export const buildServerPageMeta = (
    total: number,
    page: number,
    pageSize = AD_CLICK_PAGE_SIZE,
): ServerPageMeta => {
    const safeTotal = Math.max(0, Math.trunc(total) || 0);
    const pageCount = Math.max(1, Math.ceil(safeTotal / pageSize));
    const currentPage = Math.min(Math.max(1, Math.trunc(page) || 1), pageCount);
    const startIndex = safeTotal === 0 ? 0 : (currentPage - 1) * pageSize;
    return {
        total: safeTotal,
        page: currentPage,
        pageSize,
        pageCount,
        startIndex,
        endIndex: Math.min(startIndex + pageSize, safeTotal),
        canPreviousPage: currentPage > 1,
        canNextPage: currentPage < pageCount,
    };
};
