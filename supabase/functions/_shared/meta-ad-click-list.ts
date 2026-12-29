// Lista de «clics de anuncio» (ctwa_clid) de un negocio, para el selector de la prueba de
// Meta Conversions API. Funciones puras a proposito: la Edge Function `meta-capi` solo lee la
// base y le pasa las filas; la regla se prueba sin red ni base.
//
// El momento del clic NO se guarda aparte: es la fecha del PRIMER mensaje de la conversacion que
// trae el referral con `ctwa_clid` (el instante en que la persona entro por el anuncio).
// Los dias se cuentan en UTC, en bloques de 24 h desde ese instante: asi no dependen del huso
// del negocio ni de quien mire la pantalla.

export const AD_CLICK_PAGE_SIZE = 20;
export const AD_CLICK_RECENT_DAYS = 7;
export const AD_CLICK_SEARCH_MAX_LENGTH = 80;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type AdClickView = "listado" | "atender" | "historial";

export interface AdClickReferralRow {
    conversationId: string;
    ctwaClid: string;
    clickedAt: string;
}

export interface AdClickListQuery {
    search: string;
    sinceDays: number | null;
    /** Inicio del dia `from` (UTC), inclusive. */
    fromMs: number | null;
    /** Fin del dia `to` (UTC), inclusive. */
    toMs: number | null;
    limit: number;
    offset: number;
}

const cleanText = (value: unknown) => String(value ?? "").trim();

const toInteger = (value: unknown, fallback: number) => {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? Math.trunc(numeric) : fallback;
};

const parseDayStartMs = (value: unknown): number | null => {
    const text = cleanText(value).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
    const ms = Date.parse(`${text}T00:00:00.000Z`);
    return Number.isFinite(ms) ? ms : null;
};

/** Lee y sanea el cuerpo de la accion. Un valor raro cae en su valor por defecto, nunca falla. */
export const parseAdClickListQuery = (body: Record<string, unknown>): AdClickListQuery => {
    const sinceRaw = body.sinceDays ?? body.since_days;
    const sinceDays = sinceRaw === null || sinceRaw === undefined || sinceRaw === ""
        ? null
        : Math.min(Math.max(toInteger(sinceRaw, AD_CLICK_RECENT_DAYS), 1), 3650);
    const fromMs = parseDayStartMs(body.from);
    const toStart = parseDayStartMs(body.to);
    return {
        search: cleanText(body.search).slice(0, AD_CLICK_SEARCH_MAX_LENGTH),
        sinceDays,
        fromMs,
        toMs: toStart === null ? null : toStart + MS_PER_DAY - 1,
        limit: Math.min(Math.max(toInteger(body.limit, AD_CLICK_PAGE_SIZE), 1), AD_CLICK_PAGE_SIZE),
        offset: Math.max(toInteger(body.offset, 0), 0),
    };
};

/** Dias completos (24 h) desde el clic. Nunca negativo: un reloj adelantado cuenta como hoy. */
export const daysSinceClick = (clickedAt: string, nowMs: number): number => {
    const clickMs = Date.parse(clickedAt);
    if (!Number.isFinite(clickMs)) return 0;
    return Math.max(0, Math.floor((nowMs - clickMs) / MS_PER_DAY));
};

/**
 * Una fila por conversacion: la del primer mensaje con `ctwa_clid` (el clic con el que la persona
 * entro). Devuelve de la mas reciente a la mas antigua, con desempate estable por conversacion.
 */
export const collapseToFirstClicks = (rows: AdClickReferralRow[]): AdClickReferralRow[] => {
    const first = new Map<string, AdClickReferralRow & { ms: number }>();
    for (const row of rows) {
        const conversationId = cleanText(row.conversationId);
        const ctwaClid = cleanText(row.ctwaClid);
        const ms = Date.parse(row.clickedAt);
        if (!conversationId || !ctwaClid || !Number.isFinite(ms)) continue;
        const current = first.get(conversationId);
        if (!current || ms < current.ms) first.set(conversationId, { conversationId, ctwaClid, clickedAt: row.clickedAt, ms });
    }
    return [...first.values()]
        .sort((a, b) => b.ms - a.ms || Number(b.conversationId) - Number(a.conversationId))
        .map(({ conversationId, ctwaClid, clickedAt }) => ({ conversationId, ctwaClid, clickedAt }));
};

/** Filtra por ventana de fechas del clic (ya colapsado). `nowMs` es el instante de la consulta. */
export const filterByClickWindow = (
    rows: AdClickReferralRow[],
    query: Pick<AdClickListQuery, "sinceDays" | "fromMs" | "toMs">,
    nowMs: number,
): AdClickReferralRow[] => {
    const sinceMs = query.sinceDays === null ? null : nowMs - query.sinceDays * MS_PER_DAY;
    return rows.filter((row) => {
        const ms = Date.parse(row.clickedAt);
        if (!Number.isFinite(ms)) return false;
        if (sinceMs !== null && ms < sinceMs) return false;
        if (query.fromMs !== null && ms < query.fromMs) return false;
        if (query.toMs !== null && ms > query.toMs) return false;
        return true;
    });
};

const digitsOnly = (value: string) => value.replace(/\D+/g, "");

const foldText = (value: string) =>
    value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Busca por nombre (sin tildes ni mayusculas) o por telefono (solo digitos, en cualquier parte). */
export const matchesAdClickSearch = (search: string, name: string, phone: string): boolean => {
    const needle = cleanText(search);
    if (!needle) return true;
    const needleDigits = digitsOnly(needle);
    // «+593 98…» o «0980…»: si lo escrito son solo digitos y simbolos de telefono, se compara el numero.
    if (needleDigits.length >= 3 && /^[\d\s()+\-.]+$/.test(needle)) {
        return digitsOnly(phone).includes(needleDigits);
    }
    return foldText(name).includes(foldText(needle));
};

/**
 * Donde esta el lead en Conversaciones. «atender» gana: si volvio a entrar a la bandeja despues
 * de salir, esta ahi. Si ya salio al historial, «historial»; si no, el Listado.
 */
export const resolveAdClickLeadView = (
    conversationId: string,
    attendIds: ReadonlySet<string>,
    historyIds: ReadonlySet<string>,
): AdClickView => {
    if (attendIds.has(conversationId)) return "atender";
    if (historyIds.has(conversationId)) return "historial";
    return "listado";
};
