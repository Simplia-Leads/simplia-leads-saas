/**
 * Rutas visibles al cliente.
 *
 * La configuración inicial vivía en `/onboarding-bre`. «BRE» es jerga interna
 * (Business Rules Engine) y no significa nada para el negocio, así que la ruta
 * pasó a `/configuracion-inicial` (decisión C09 de SL-PMO-009).
 *
 * `LEGACY_ONBOARDING_PATH` NO se elimina nunca: hay correos ya enviados a
 * clientes cuyo botón apunta a la ruta vieja, y esas bandejas son permanentes.
 * `AppRouter` mantiene un redirect que conserva query string y hash.
 *
 * El código interno (schema `bre`, `src/features/onboarding-bre/`, la edge
 * function `onboarding-bre-api`) conserva su nombre: solo cambia lo que el
 * cliente ve.
 */
export const ONBOARDING_PATH = '/configuracion-inicial';
export const LEGACY_ONBOARDING_PATH = '/onboarding-bre';

export const onboardingProjectPath = (projectId: string) => `${ONBOARDING_PATH}/${projectId}`;

/** true para la ruta de configuración inicial, con o sin proyecto, nueva o legacy. */
export const isOnboardingPath = (pathname: string) =>
    pathname.startsWith(ONBOARDING_PATH) || pathname.startsWith(LEGACY_ONBOARDING_PATH);

/** true solo para la ruta sin `:projectId` (nueva o legacy). */
export const isBareOnboardingPath = (pathname: string) =>
    pathname === ONBOARDING_PATH || pathname === LEGACY_ONBOARDING_PATH;
