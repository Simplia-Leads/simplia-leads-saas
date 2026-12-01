/**
 * Las vistas de la pestaña Conversaciones (decisión del dueño, 2026-12-01):
 *   - «listado»: el Listado de conversaciones, todas las del negocio. Solo para quien ve todo el negocio
 *     (administradores y Simplia): desde ahí mandan un lead a un asesor.
 *   - «atender»: «Leads por atender», la bandeja de cada asesor (el administrador ve la de todos o la de uno).
 *   - «historial»: «Historial de leads», lo que ya salió de la bandeja (cita, venta o enviado al historial).
 *
 * El asesor (operator) solo tiene «atender» e «historial», y en las dos solo lo suyo: no ve el Listado ni los
 * leads de otros asesores. El servidor aplica lo mismo (`leads_to_attend` / `lead_history`).
 *
 * La vista vive en la URL (`/?tab=chats&view=atender`) porque es un enlace que circula: lo llevan el correo
 * de derivación al asesor y al negocio (`supabase/functions/_shared/handoff-email.ts`, que arma el mismo
 * enlace a mano porque corre en Deno; los compara `tests/features/conversationsView.test.mjs`) y el aviso de
 * «el asistente falló». Sin `view`, o con un valor desconocido, se abre la primera vista que esa persona
 * tiene: un enlace viejo nunca se rompe.
 */

export const CONVERSATIONS_VIEW_PARAM = "view";

export const CONVERSATIONS_VIEWS = ["listado", "atender", "historial"] as const;

export type ConversationsView = (typeof CONVERSATIONS_VIEWS)[number];

export const CONVERSATIONS_VIEW_LABEL: Record<ConversationsView, string> = {
    listado: "Listado de conversaciones",
    atender: "Leads por atender",
    historial: "Historial de leads",
};

export const parseConversationsView = (value: string | null | undefined): ConversationsView =>
    value === "atender" || value === "historial" ? value : "listado";

/** Las vistas de cada quien. El asesor no tiene el Listado. */
export const allowedConversationsViews = (seesEverything: boolean): readonly ConversationsView[] =>
    seesEverything ? CONVERSATIONS_VIEWS : ["atender", "historial"];

/**
 * La vista que se abre de verdad: la que pide la URL si esa persona la tiene, y si no su primera vista. Un
 * asesor que llega con un enlace al Listado (o sin `view`) cae en su bandeja.
 */
export const resolveConversationsView = (value: string | null | undefined, seesEverything: boolean): ConversationsView => {
    const allowed = allowedConversationsViews(seesEverything);
    const requested = value === "listado" || value === "atender" || value === "historial" ? value : null;
    return requested && allowed.includes(requested) ? requested : allowed[0];
};

/**
 * La búsqueda de la URL con la vista puesta. «listado» quita el parámetro, para que la URL de siempre siga
 * siendo la de siempre. Devuelve sin el «?» inicial.
 */
export const withConversationsView = (search: string, view: ConversationsView): string => {
    const params = new URLSearchParams(search);
    if (view === "listado") params.delete(CONVERSATIONS_VIEW_PARAM);
    else params.set(CONVERSATIONS_VIEW_PARAM, view);
    return params.toString();
};

/** El enlace interno a «Leads por atender», opcionalmente con una conversación abierta. */
export const leadsToAttendHref = (conversationId?: string | number | null): string => {
    const base = `/?tab=chats&${CONVERSATIONS_VIEW_PARAM}=atender`;
    if (conversationId === null || conversationId === undefined || String(conversationId).trim() === "") return base;
    return `${base}&conversation=${encodeURIComponent(String(conversationId))}`;
};
