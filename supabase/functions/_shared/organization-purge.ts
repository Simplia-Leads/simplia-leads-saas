// Contrato de salida de `public.purge_organization_data`.
//
// Hasta la migración 20260812140000 devolvía `text[]` con las rutas de
// `bre-raw`, y eso era lo único que se limpiaba de Storage: los comprobantes de
// pago, los PDF de factura y los adjuntos de soporte de un negocio borrado se
// quedaban en el bucket para siempre. Ahora devuelve
// `{ "<bucket>": ["<ruta>", ...] }`.
//
// Vive en `_shared/` porque la función tiene DOS llamadores y ambos deben
// interpretarla igual: `organization-integrations-api`
// (`admin_delete_organization`, borrado manual desde /admin) y
// `cleanup-expired-trials` (el cron que purga pruebas gratuitas abandonadas —
// es el que de hecho borró un negocio de prueba en producción el 2026-08-12).
// Duplicar el parseo era la vía directa a que uno de los dos se quedara con el
// contrato antiguo.
//
// Se aceptan las dos formas a propósito: la migración y el despliegue de las
// Edge Functions no son atómicos entre sí, y un desfase en cualquiera de los
// dos sentidos no debe dejar el borrado de negocios roto.
export const parsePurgeStorageTargets = (value: unknown): Record<string, string[]> => {
    const collect = (raw: unknown): string[] =>
        (Array.isArray(raw) ? raw : [])
            .map((item) => String(item ?? "").trim())
            .filter(Boolean);

    if (Array.isArray(value)) {
        const legacyPaths = collect(value);
        return legacyPaths.length ? { "bre-raw": legacyPaths } : {};
    }
    if (!value || typeof value !== "object") return {};

    const targets: Record<string, string[]> = {};
    for (const [rawBucket, rawPaths] of Object.entries(value as Record<string, unknown>)) {
        const bucket = String(rawBucket ?? "").trim();
        const paths = collect(rawPaths);
        if (bucket && paths.length) targets[bucket] = paths;
    }
    return targets;
};
