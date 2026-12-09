/**
 * Entorno de la app en el navegador (docs/operacion/ENTORNO_DE_PRUEBAS.md).
 *
 * `VITE_APP_ENV` se hornea al compilar: `.env.production` no la define, así
 * que producción queda como siempre, y el build de pruebas la pone en
 * `staging`. Del lado de las funciones, el equivalente es
 * `supabase/functions/_shared/environment.ts`.
 */
export type AppEnvironment = "production" | "staging";

/**
 * Sin definir o `production`: producción. Cualquier otro valor se trata como
 * pruebas: un error de configuración se ve (banda, título) en vez de
 * esconderse detrás de una app que parece la real.
 */
export const parseAppEnvironment = (raw: unknown): AppEnvironment => {
    const value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
    return value === "" || value === "production" ? "production" : "staging";
};

export const STAGING_TITLE_PREFIX = "[PRUEBAS] ";

/** Título de la pestaña: en pruebas siempre empieza con «[PRUEBAS]». Aplicarlo dos veces no lo repite. */
export const environmentDocumentTitle = (title: string, environment: AppEnvironment): string =>
    environment === "staging" && !title.startsWith(STAGING_TITLE_PREFIX) ? `${STAGING_TITLE_PREFIX}${title}` : title;

/** Etiqueta `environment` de la telemetría (Faro). Producción conserva la de siempre: el modo de Vite. */
export const telemetryEnvironmentLabel = (environment: AppEnvironment, viteMode: string): string =>
    environment === "staging" ? "pruebas" : viteMode;
