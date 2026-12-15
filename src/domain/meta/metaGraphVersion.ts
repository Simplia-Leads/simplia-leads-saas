// Fuente unica de la version de la Graph API de Meta.
//
// Copia EXACTA de supabase/functions/_shared/meta-graph-version.ts (prueba de paridad en
// tests/features/metaGraphVersionParity.test.mjs). Si cambias una, cambia la otra.
//
// Por que existe: hasta el 2026-12-14 el valor por defecto `v20.0` vivia repetido en tres
// `normalizeVersion` del backend, en dos defaults de SQL y en ocho literales del frontend. Meta
// retiro v20.0 el 24/09/2026, asi que todo negocio guardado seguia llamando a una version muerta
// y nadie lo notaba: la pantalla incluso decia «dejalo en v20.0».
//
// Las fechas de retiro son las que publica Meta en su calendario de versiones (una version vive
// dos anios desde su salida). Se guardan aqui para poder avisar ANTES de que deje de responder.

export interface MetaGraphVersionInfo {
    /** Como lo quiere la URL de Graph: `v25.0`. */
    value: string;
    /** Fecha de retiro anunciada por Meta, en ISO (YYYY-MM-DD). */
    retiresOn: string;
    /** Texto para el negocio, sin jerga. */
    label: string;
}

/**
 * Versiones que este producto acepta. Una version fuera de esta lista no se guarda: pedirle a
 * Meta una version que no existe falla con un 400 que el negocio no sabe leer.
 */
export const META_GRAPH_VERSIONS: MetaGraphVersionInfo[] = [
    { value: "v25.0", retiresOn: "2028-07-29", label: "v25.0 (recomendada)" },
    { value: "v26.0", retiresOn: "2029-01-21", label: "v26.0" },
    { value: "v27.0", retiresOn: "2029-05-29", label: "v27.0" },
];

export const DEFAULT_META_GRAPH_VERSION = "v25.0";

/** Versiones que Meta ya retiro y que seguimos reconociendo solo para avisar y migrar. */
export const RETIRED_META_GRAPH_VERSIONS = [
    "v18.0",
    "v19.0",
    "v20.0",
    "v21.0",
    "v22.0",
    "v23.0",
    "v24.0",
] as const;

const clean = (value: unknown) => String(value ?? "").trim();

/** `20.0`, ` v20.0 `, `V20.0` -> `v20.0`. Vacio -> cadena vacia (no inventa una version). */
export const canonicalMetaGraphVersion = (value: unknown): string => {
    const text = clean(value).toLowerCase();
    if (!text) return "";
    return text.startsWith("v") ? text : `v${text}`;
};

export const isSupportedMetaGraphVersion = (value: unknown): boolean => {
    const canonical = canonicalMetaGraphVersion(value);
    return META_GRAPH_VERSIONS.some((entry) => entry.value === canonical);
};

export const isRetiredMetaGraphVersion = (value: unknown): boolean => {
    const canonical = canonicalMetaGraphVersion(value);
    return (RETIRED_META_GRAPH_VERSIONS as readonly string[]).includes(canonical);
};

/**
 * Lo que se guarda y lo que viaja en la URL. Vacio, retirada o desconocida caen en la
 * recomendada: un negocio guardado en v20.0 se migra solo la proxima vez que guarde.
 */
export const normalizeMetaGraphVersion = (value: unknown): string => {
    const canonical = canonicalMetaGraphVersion(value);
    if (!canonical) return DEFAULT_META_GRAPH_VERSION;
    return isSupportedMetaGraphVersion(canonical) ? canonical : DEFAULT_META_GRAPH_VERSION;
};

export const metaGraphVersionInfo = (value: unknown): MetaGraphVersionInfo | null => {
    const canonical = canonicalMetaGraphVersion(value);
    return META_GRAPH_VERSIONS.find((entry) => entry.value === canonical) || null;
};

/**
 * Motivo por el que una version no se puede guardar, o cadena vacia si se puede. El texto es
 * para el dueno del negocio: dice que hacer, no que regla se rompio.
 */
export const describeMetaGraphVersionProblem = (value: unknown): string => {
    const canonical = canonicalMetaGraphVersion(value);
    if (!canonical) return "";
    if (isSupportedMetaGraphVersion(canonical)) return "";
    if (isRetiredMetaGraphVersion(canonical)) {
        return `Meta ya retiró ${canonical} y dejó de responder a esa versión. `
            + `Usa ${DEFAULT_META_GRAPH_VERSION}.`;
    }
    return `${canonical} no es una versión que podamos usar. `
        + `Elige ${META_GRAPH_VERSIONS.map((entry) => entry.value).join(", ")}.`;
};
