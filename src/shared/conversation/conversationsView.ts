/**
 * Las vistas de la pestaña Conversaciones (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5):
 *   - «listado»: el Listado de conversaciones, todas las del negocio. Lo ven todos; el administrador cambia la
 *     etiqueta entre las de la escalera o asigna el lead a un asesor, y el asesor lo ve en SOLO LECTURA (sin
 *     escribir, sin etiquetas) y puede «Pedir este lead», con aprobación. Desde el 2026-12-15 el asesor también
 *     lo tiene: revierte la decisión del 2026-12-01.
 *   - «atender»: «Leads por atender», la bandeja de cada asesor (el administrador ve la de todos o la de uno).
 *   - «historial»: «Historial de leads», lo que una persona cerró (Resuelto, venta, cita…).
 *
 * El asesor ve lo suyo en «atender» e «historial»: lo recortan en el servidor `leads_to_attend` / `lead_history`.
 * Al abrir sin `view` arranca en su bandeja; el administrador, en el Listado.
 *
 * La vista vive en la URL (`/?tab=chats&view=atender`) porque es un enlace que circula: lo llevan el correo
 * de derivación al asesor y al negocio (`supabase/functions/_shared/handoff-email.ts`, que arma el mismo
 * enlace a mano porque corre en Deno; los compara `tests/features/conversationsView.test.mjs`) y el aviso de
 * «el asistente falló». Con un valor desconocido se abre la vista por defecto de esa persona: un enlace viejo
 * nunca se rompe.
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

/** Las vistas de cada quien: las tres, para todos. Lo que cambia por rol está dentro de cada vista. */
export const allowedConversationsViews = (): readonly ConversationsView[] => CONVERSATIONS_VIEWS;

/** Con qué vista abre cada quien cuando la URL no pide una: el administrador, el Listado; el asesor, su bandeja. */
export const defaultConversationsView = (seesEverything: boolean): ConversationsView =>
    seesEverything ? "listado" : "atender";

/** La vista que se abre de verdad: la que pide la URL si existe, y si no la que le toca a esa persona. */
export const resolveConversationsView = (value: string | null | undefined, seesEverything: boolean): ConversationsView => {
    const requested = value === "listado" || value === "atender" || value === "historial" ? value : null;
    return requested ?? defaultConversationsView(seesEverything);
};

/**
 * La búsqueda de la URL con la vista puesta. La vista por defecto de esa persona quita el parámetro (el Listado del
 * administrador, la bandeja del asesor), para que la URL de siempre siga siendo la de siempre: a un asesor, el
 * Listado sí se escribe, porque sin `view` abriría su bandeja. Devuelve sin el «?» inicial.
 */
export const withConversationsView = (search: string, view: ConversationsView, seesEverything = true): string => {
    const params = new URLSearchParams(search);
    if (view === defaultConversationsView(seesEverything)) params.delete(CONVERSATIONS_VIEW_PARAM);
    else params.set(CONVERSATIONS_VIEW_PARAM, view);
    return params.toString();
};

/** El enlace interno a «Leads por atender», opcionalmente con una conversación abierta. */
export const leadsToAttendHref = (conversationId?: string | number | null): string => {
    const base = `/?tab=chats&${CONVERSATIONS_VIEW_PARAM}=atender`;
    if (conversationId === null || conversationId === undefined || String(conversationId).trim() === "") return base;
    return `${base}&conversation=${encodeURIComponent(String(conversationId))}`;
};
