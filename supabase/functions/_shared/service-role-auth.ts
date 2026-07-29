// Reconoce un JWT firmado con claim role="service_role" sin decodificar la
// firma (el gateway de Supabase ya la verificó antes de invocar la función).
// Usado por handlers que atienden tanto peticiones de usuario (JWT normal,
// resuelto vía supabase.auth.getUser) como invocaciones de pg_cron/otros
// servicios internos, que llegan con el JWT de service_role como Bearer token
// y para las que supabase.auth.getUser() no resuelve ningún usuario.
//
// Mantenerlo comparando el claim (no solo `authorization === serviceRoleKey`)
// es lo que permite seguir aceptando la clave tras una rotación automática de
// Supabase, sin depender de que el valor en el entorno ya esté actualizado.
export const readJwtRole = (token: string): string => {
    try {
        const payload = token.split(".")[1];
        if (!payload) return "";
        const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
        const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
        const claims = JSON.parse(atob(padded)) as Record<string, unknown>;
        return String(claims.role ?? "").trim();
    } catch {
        return "";
    }
};

export const isServiceRoleRequest = (authorizationHeader: string | null, serviceRoleKey: string): boolean => {
    const token = String(authorizationHeader ?? "").trim().replace(/^Bearer\s+/i, "");
    if (!token) return false;
    return token === serviceRoleKey || readJwtRole(token) === "service_role";
};
