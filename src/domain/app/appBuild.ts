/**
 * ¿Esta pestaña corre la última publicación? (docs/architecture/ACTUALIZACION_DE_LA_APP_EN_EL_NAVEGADOR.md)
 *
 * Una pestaña abierta nunca se entera sola de que se publicó otra versión: sigue con el código que cargó. La marca
 * de una publicación es el archivo de entrada que Vite pone en el HTML (`assets/index-<hash>.js`): su hash cambia
 * con cualquier cambio del código, porque incluye el de todo lo que importa. Es la misma marca con la que
 * `scripts/deploy-production.mjs` comprueba que una publicación quedó viva.
 *
 * Puro: sin React ni navegador, para probarlo en Node.
 */

const ENTRY_SCRIPT = /assets\/index-[\w-]+\.js/;

/** Cada cuánto se puede volver a preguntar, como mínimo (al volver a la pestaña varias veces seguidas). */
export const APP_UPDATE_MIN_INTERVAL_MS = 60_000;
/** Cada cuánto se pregunta con la pestaña a la vista. Oculta, nunca. */
export const APP_UPDATE_POLL_MS = 5 * 60_000;
/** Si una recarga no trajo la versión nueva (el borde de Cloudflare aún no la tenía), no se insiste antes de esto. */
export const APP_UPDATE_RETRY_AFTER_RELOAD_MS = 10 * 60_000;

/** La marca de la publicación que describe un HTML, o null si no la trae (desarrollo, página de error). */
export const buildSignatureFromHtml = (html: string | null | undefined): string | null =>
    String(html ?? "").match(ENTRY_SCRIPT)?.[0] ?? null;

/** Hay otra publicación solo si se conocen las dos marcas y son distintas: ante la duda, nunca se avisa. */
export const hasNewBuild = (running: string | null, served: string | null): boolean =>
    Boolean(running && served && running !== served);

export interface UpdateCheckState {
    now: number;
    lastCheckAt: number;
    visible: boolean;
    online: boolean;
}

/** Se pregunta solo con la pestaña a la vista, con internet y sin repetir antes del mínimo. */
export const shouldCheckNow = ({ now, lastCheckAt, visible, online }: UpdateCheckState): boolean =>
    visible && online && now - lastCheckAt >= APP_UPDATE_MIN_INTERVAL_MS;

export interface ReloadAttempt {
    signature: string;
    at: number;
}

/** Lee el último intento de recarga guardado en la pestaña. Cualquier cosa rara = no hubo intento. */
export const parseReloadAttempt = (raw: string | null): ReloadAttempt | null => {
    if (!raw) return null;
    try {
        const value = JSON.parse(raw) as Partial<ReloadAttempt>;
        return typeof value.signature === "string" && typeof value.at === "number" ? { signature: value.signature, at: value.at } : null;
    } catch {
        return null;
    }
};

/**
 * ¿Se ofrece actualizar a `served`? No, si ya se recargó por esa misma marca hace poco y la pestaña sigue en la
 * vieja: el HTML nuevo todavía no llegó a ese borde, y ofrecerlo otra vez sería un bucle de recargas.
 */
export const shouldOfferUpdate = (
    running: string | null,
    served: string | null,
    lastAttempt: ReloadAttempt | null,
    now: number,
): boolean => {
    if (!hasNewBuild(running, served)) return false;
    if (lastAttempt && lastAttempt.signature === served && now - lastAttempt.at < APP_UPDATE_RETRY_AFTER_RELOAD_MS) return false;
    return true;
};

export interface NavigationReloadState {
    updateReady: boolean;
    previousPath: string;
    nextPath: string;
    /** Simplia eligió «a nombre de» un miembro: vive solo en memoria y una recarga lo borraría sin avisar. */
    actingForMember: boolean;
}

/**
 * La versión nueva se carga sola al cambiar de pantalla (otra ruta), nunca a mitad de una: cambiar de pestaña
 * dentro de una pantalla (`?tab=`, `?paso=`) no cuenta, porque ahí puede haber un borrador.
 */
export const shouldReloadOnNavigation = ({ updateReady, previousPath, nextPath, actingForMember }: NavigationReloadState): boolean =>
    updateReady && !actingForMember && previousPath !== nextPath;
