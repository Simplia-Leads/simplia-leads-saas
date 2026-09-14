// Reintento para fallos TRANSITORIOS de la capa PostgREST/gateway, no de la
// consulta en sí. Encontrado en vivo 2026-09-14 investigando por qué
// `support-sla-sweep` fallaba en TODAS sus corridas incluso ya aislado del
// "thundering herd" de cron (ver 20260914060000_stagger_cron_schedules.sql):
// el error real, capturado en `function_logs`, era literalmente
// `Error: Gateway Timeout` lanzado desde un `select ... .single()` trivial —
// tanto en `support-api` (`runSupportSlaSweep`) como, de forma independiente,
// en `provider-status-api` (`getChatwootSource`). No es un texto que este
// repo escriba en ningún lado (columna, RLS, etc.): es el fallback de
// `postgrest-js`/`fetch` cuando la respuesta HTTP no trae JSON, usando el
// reason-phrase estándar de un 504 — es decir, PostgREST/el pooler devolvió
// un 504 real ante una consulta mínima, casi seguro por contención breve de
// conexiones cuando coinciden varios cron jobs. `cron_job_heartbeats.last_error`
// NO estaba mal etiquetado (una hipótesis descartada durante esta misma
// investigación) — el mensaje ya era el real; lo engañoso era el status HTTP
// de vuelta al llamador (400 genérico, porque el catch externo de cada
// función no distingue "error sin status explícito" de verdad de "acción no
// soportada").
//
// Este helper reintenta SOLO cuando el mensaje calza con un patrón de fallo
// transitorio conocido; cualquier otro error (RLS, columna inexistente,
// violación de constraint) se propaga en el primer intento, sin retraso.
const TRANSIENT_ERROR_PATTERNS = [/gateway timeout/i, /upstream connect error/i, /timeout/i, /fetch failed/i, /network error/i, /connection.*(reset|refused|closed)/i];

export const isTransientPostgrestError = (message: string): boolean =>
    TRANSIENT_ERROR_PATTERNS.some((pattern) => pattern.test(message));

type PostgrestResult<T> = { data: T; error: { message: string } | null };

// El builder de supabase-js (`PostgrestFilterBuilder`) es "thenable" pero no
// un `Promise` real (le faltan `.catch`/`.finally`) — `run` acepta
// `PromiseLike` para poder recibir la llamada al builder sin un `await`
// envolviendo, ej. `withPostgrestRetry(() => supabase.from(...).select(...))`.
//
// `attempts` cuenta el intento inicial: attempts=3 → hasta 2 reintentos.
export const withPostgrestRetry = async <T>(
    run: () => PromiseLike<PostgrestResult<T>>,
    attempts = 3,
    baseDelayMs = 300,
): Promise<PostgrestResult<T>> => {
    let lastResult: PostgrestResult<T> | null = null;
    for (let attempt = 1; attempt <= attempts; attempt++) {
        const result = await run();
        if (!result.error || attempt === attempts || !isTransientPostgrestError(result.error.message)) {
            return result;
        }
        lastResult = result;
        await new Promise((resolve) => setTimeout(resolve, baseDelayMs * attempt));
    }
    // Inalcanzable con attempts >= 1 (el bucle siempre retorna en el último
    // intento), pero TypeScript no puede probarlo — lastResult está poblado.
    return lastResult as PostgrestResult<T>;
};
