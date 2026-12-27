/**
 * Cargadores de las páginas perezosas que alguien quiere descargar ANTES de navegar a ellas.
 *
 * «Entrar como administrador» (`AdminOrgDashboardView`) llama `preloadCustomerApp()` mientras Simplia escribe el
 * código 2FA: así, al terminar, la app del negocio ya está descargada y la pantalla no espera esa descarga
 * (2026-12-27). `AppRouter` usa estos mismos cargadores, así que la descarga es una sola.
 */
export const loadDashboardLayout = () => import("@/components/DashboardLayout");
export const loadCustomerAppShell = () => import("@/components/CustomerAppShell");

/** Descarga la app del negocio sin esperar ni fallar: si no se pudo, la ruta la vuelve a pedir al entrar. */
export const preloadCustomerApp = (): void => {
    void Promise.all([loadDashboardLayout(), loadCustomerAppShell()]).catch(() => undefined);
};
