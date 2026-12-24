// Quién entra como «servicio»: pg_cron, otra función o un script con la llave de servicio.
//
// Nunca por un claim suelto. En una función con verify_jwt = false nadie comprobó la firma antes
// de llegar aquí, y un JWT con "role": "service_role" se arma en cualquier navegador. Hasta el
// 2026-12-09 así se podía entrar como el cron a cleanup-expired-trials (y borrar un negocio en
// prueba con su id), meta-capi-sweeper, qualification-handoff-dispatcher, payments-onboarding-api,
// marketing-api y partners-api (docs/operacion/ENTORNO_DE_PRUEBAS.md, «Seguridad: quién entra
// como servicio»).
//
// Un solo camino: la llave exacta del entorno de la función, SUPABASE_SERVICE_ROLE_KEY o una de
// SUPABASE_SECRET_KEYS (JSON {"nombre": "sb_secret_…"}), en `Authorization: Bearer` o en `apikey`,
// comparada en tiempo constante. Es lo que mandan los cron (Vault `cron_service_key` por
// public.cron_service_headers()) y otra función con supabase-js.
// Hubo un segundo camino, un JWT que Supabase Auth confirmaba como administrador, porque la llave
// antigua que mandaban los cron no era igual byte a byte a la del runtime; se borró con la Fase 4
// (paso 9), cuando los dos entornos pasaron a la `sb_secret_…` y apagaron las llaves antiguas.
//
// Devuelve { trusted }, no un booleano: si alguien olvida el `await`, `.trusted` de una promesa
// es undefined y se rechaza (y `deno check` lo marca), en vez de una promesa que siempre es verdad.

type EnvReader = { get(name: string): string | undefined };

export type ServiceCallerCheck = { trusted: boolean; via: "exact_key" | null };

export type ServiceCallerDeps = {
    env?: EnvReader;
};

// Una llave antigua mide unos 219 caracteres y una nueva más de 40: nada más corto es una llave.
const MIN_KEY_LENGTH = 32;

const encoder = new TextEncoder();

const NOT_TRUSTED: ServiceCallerCheck = { trusted: false, via: null };

/** Compara sin cortar en el primer byte distinto. La longitud no es secreta. */
export const constantTimeEquals = (left: string, right: string): boolean => {
    const a = encoder.encode(left);
    const b = encoder.encode(right);
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let index = 0; index < a.length; index += 1) diff |= a[index] ^ b[index];
    return diff === 0;
};

/** SUPABASE_SECRET_KEYS llega como JSON ({"default": "sb_secret_…"}); se toleran una lista o una llave suelta. */
export const parseSecretKeys = (raw: string | undefined | null): string[] => {
    const text = String(raw ?? "").trim();
    if (!text) return [];
    if (!text.startsWith("{") && !text.startsWith("[")) return [text];
    try {
        const parsed: unknown = JSON.parse(text);
        const values = Array.isArray(parsed)
            ? parsed
            : parsed && typeof parsed === "object"
                ? Object.values(parsed as Record<string, unknown>)
                : [];
        return values.filter((value): value is string => typeof value === "string");
    } catch {
        return [];
    }
};

export const trustedServiceKeys = (env: EnvReader): string[] => {
    const keys = [env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", ...parseSecretKeys(env.get("SUPABASE_SECRET_KEYS"))]
        .map((key) => key.trim())
        .filter((key) => key.length >= MIN_KEY_LENGTH);
    return [...new Set(keys)];
};

export const presentedServiceCredentials = (headers: Headers): string[] => {
    const bearer = (headers.get("authorization") ?? "").trim().replace(/^Bearer\s+/i, "").trim();
    const apiKey = (headers.get("apikey") ?? "").trim();
    return [...new Set([bearer, apiKey].filter((value) => value.length > 0))];
};

export const isTrustedServiceCredential = (presented: readonly string[], trusted: readonly string[]): boolean => {
    let match = false;
    for (const candidate of presented) {
        for (const key of trusted) {
            if (constantTimeEquals(candidate, key)) match = true;
        }
    }
    return match;
};

/** { trusted: true } solo con la llave de servicio exacta de este entorno. No le pregunta nada a nadie. */
export const verifyServiceCaller = async (req: Request, deps: ServiceCallerDeps = {}): Promise<ServiceCallerCheck> => {
    const env = deps.env ?? Deno.env;
    const presented = presentedServiceCredentials(req.headers);
    if (presented.length === 0) return NOT_TRUSTED;
    if (isTrustedServiceCredential(presented, trustedServiceKeys(env))) return { trusted: true, via: "exact_key" };
    return NOT_TRUSTED;
};
