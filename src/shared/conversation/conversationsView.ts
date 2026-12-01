/**
 * Las dos vistas de la pestaña Conversaciones (2026-12-01):
 *   - «listado»: el Listado de Conversaciones, todas las del negocio.
 *   - «atender»: «Leads para atender», el trabajo que el asistente le dejó al equipo, con su asesor.
 *
 * La vista vive en la URL (`/?tab=chats&view=atender`) porque es un enlace que circula: lo llevan el correo
 * de derivación al asesor y al negocio (`supabase/functions/_shared/handoff-email.ts`, que arma el mismo
 * enlace a mano porque corre en Deno; los compara `tests/features/conversationsView.test.mjs`) y el aviso de
 * «el asistente falló». Sin `view`, o con un valor desconocido, se abre el listado: un enlace viejo nunca se
 * rompe.
 */

export const CONVERSATIONS_VIEW_PARAM = "view";

export const CONVERSATIONS_VIEWS = ["listado", "atender"] as const;

export type ConversationsView = (typeof CONVERSATIONS_VIEWS)[number];

export const parseConversationsView = (value: string | null | undefined): ConversationsView =>
    value === "atender" ? "atender" : "listado";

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

/** El enlace interno a «Leads para atender», opcionalmente con una conversación abierta. */
export const leadsToAttendHref = (conversationId?: string | number | null): string => {
    const base = `/?tab=chats&${CONVERSATIONS_VIEW_PARAM}=atender`;
    if (conversationId === null || conversationId === undefined || String(conversationId).trim() === "") return base;
    return `${base}&conversation=${encodeURIComponent(String(conversationId))}`;
};
