/**
 * Banda del entorno de pruebas (docs/operacion/ENTORNO_DE_PRUEBAS.md): en
 * pruebas siempre se nota dónde estás. En producción no pinta nada.
 *
 * No intercepta clics (`pointer-events-none`), así que nunca tapa un botón de
 * la app, y queda por encima de los diálogos.
 */
type EnvironmentBannerProps = {
    environment: "production" | "staging";
};

export const EnvironmentBanner = ({ environment }: EnvironmentBannerProps) => {
    if (environment !== "staging") return null;
    return (
        <>
            <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-1 bg-amber-400" />
            <div
                role="note"
                className="pointer-events-none fixed left-1/2 top-1 z-[100] -translate-x-1/2 rounded-b-md bg-amber-400 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#071D4F] shadow"
            >
                Entorno de pruebas
            </div>
        </>
    );
};
