// Quién entra como «servicio»: pg_cron, otra función o un script con la llave de servicio.
//
// Nunca por un claim suelto. En una función con verify_jwt = false nadie comprobó la firma antes
// de llegar aquí, y un JWT con "role": "service_role" se arma en cualquier navegador. Hasta el
// 2026-12-09 así se podía entrar como el cron a cleanup-expired-trials (y borrar un negocio en
// prueba con su id), meta-capi-sweeper, qualification-handoff-dispatcher, payments-onboarding-api,
// marketing-api y partners-api (docs/operacion/ENTORNO_DE_PRUEBAS.md, «Seguridad: quién entra
// como servicio»).
//
// Dos caminos, los dos con prueba criptográfica:
// 1. La llave exacta del entorno de la función: SUPABASE_SERVICE_ROLE_KEY o una de
//    SUPABASE_SECRET_KEYS (JSON {"nombre": "sb_secret_…"}), en `Authorization: Bearer` o en
//    `apikey`. Es lo que manda otra función con supabase-js.
// 2. Un JWT que dice ser service_role de ESTE proyecto y que Supabase Auth acepta como
//    administrador: GET /auth/v1/admin/users responde 200 solo con firma válida (401 con una
//    firma falsa, 403 con la llave anon; comprobado en producción el 2026-12-09). Es el camino de
//    los cron: mandan el secreto de Vault `chatwoot_sync_jwt`, la llave legacy del panel, que NO es
//    igual byte a byte a la SUPABASE_SERVICE_ROLE_KEY del runtime (medido por digest el
//    2026-12-09; por eso falló la comparación exacta el 2026-07-24, commit 83cc8b4). Un acierto
//    se recuerda 10 min por aislado. Si Auth no responde, se rechaza.
// El camino 2 se va con las llaves nuevas (Fase 4 del entorno de pruebas): los cron mandarán una
// sb_secret desde Vault y bastará el camino 1.
//
// Devuelve { trusted }, no un booleano: si alguien olvida el `await`, `.trusted` de una promesa
// es undefined y se rechaza (y `deno check` lo marca), en vez de una promesa que siempre es verdad.

type EnvReader = { get(name: string): string | undefined };
type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export type ServiceCallerCheck = { trusted: boolean; via: "exact_key" | "auth_verified" | null };

export type ServiceCallerDeps = {
    env?: EnvReader;
    fetchImpl?: FetchLike;
    now?: () => number;
};

// Una llave antigua mide unos 219 caracteres y una nueva más de 40: nada más corto es una llave.
const MIN_KEY_LENGTH = 32;
const AUTH_TIMEOUT_MS = 5_000;
const VERIFIED_TTL_MS = 10 * 60 * 1000;

const encoder = new TextEncoder();
// Solo aciertos, por digest: nunca se guarda una llave ni un rechazo.
const verifiedUntil = new Map<string, number>();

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

/** Ref del proyecto desde SUPABASE_URL; vacío fuera de *.supabase.co (entonces solo vale el camino 1). */
export const projectRefFromUrl = (supabaseUrl: string): string => {
    try {
        const host = new URL(supabaseUrl).hostname.toLowerCase();
        const suffix = ".supabase.co";
        return host.endsWith(suffix) ? host.slice(0, -suffix.length) : "";
    } catch {
        return "";
    }
};

const decodeBase64Url = (value: string): string => {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    return atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
};

/** Solo decide si vale la pena preguntarle a Auth: un claim no prueba nada. */
export const claimsProjectServiceRole = (token: string, projectRef: string): boolean => {
    if (!projectRef) return false;
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    try {
        const claims = JSON.parse(decodeBase64Url(parts[1])) as Record<string, unknown>;
        if (claims.role !== "service_role") return false;
        const issuer = String(claims.iss ?? "").replace(/\/+$/, "");
        return claims.ref === projectRef || issuer === `https://${projectRef}.supabase.co/auth/v1`;
    } catch {
        return false;
    }
};

/** Supabase Auth solo responde 200 con una lista de usuarios a una llave de administrador con firma válida. */
export const isServiceKeyAcceptedByAuth = async (
    token: string,
    supabaseUrl: string,
    fetchImpl: FetchLike,
): Promise<boolean> => {
    try {
        const response = await fetchImpl(`${supabaseUrl.replace(/\/+$/, "")}/auth/v1/admin/users?page=1&per_page=1`, {
            method: "GET",
            headers: { apikey: token, Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(AUTH_TIMEOUT_MS),
        });
        if (response.status !== 200) {
            await response.body?.cancel();
            return false;
        }
        const body: unknown = await response.json();
        return typeof body === "object" && body !== null && Array.isArray((body as { users?: unknown }).users);
    } catch {
        return false;
    }
};

const sha256Hex = async (value: string): Promise<string> => {
    const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};

/** Para las pruebas: olvida los aciertos guardados. */
export const resetVerifiedServiceKeys = (): void => verifiedUntil.clear();

/** { trusted: true } solo con una llave de servicio de este proyecto: exacta, o confirmada por Supabase Auth. */
export const verifyServiceCaller = async (req: Request, deps: ServiceCallerDeps = {}): Promise<ServiceCallerCheck> => {
    const env = deps.env ?? Deno.env;
    const presented = presentedServiceCredentials(req.headers);
    if (presented.length === 0) return NOT_TRUSTED;
    if (isTrustedServiceCredential(presented, trustedServiceKeys(env))) return { trusted: true, via: "exact_key" };

    const supabaseUrl = (env.get("SUPABASE_URL") ?? "").trim();
    const projectRef = projectRefFromUrl(supabaseUrl);
    const now = deps.now ?? Date.now;
    for (const token of presented) {
        if (!claimsProjectServiceRole(token, projectRef)) continue;
        const cacheKey = await sha256Hex(token);
        if ((verifiedUntil.get(cacheKey) ?? 0) > now()) return { trusted: true, via: "auth_verified" };
        if (await isServiceKeyAcceptedByAuth(token, supabaseUrl, deps.fetchImpl ?? fetch)) {
            verifiedUntil.set(cacheKey, now() + VERIFIED_TTL_MS);
            return { trusted: true, via: "auth_verified" };
        }
    }
    return NOT_TRUSTED;
};
