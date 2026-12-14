import { getWebInstrumentations, initializeFaro as initFaro } from "@grafana/faro-web-sdk";
import { TracingInstrumentation } from "@grafana/faro-web-tracing";
import { telemetryEnvironmentLabel } from "@/domain/environment/appEnvironment";
import { APP_ENVIRONMENT } from "@/lib/appEnvironment";

// Observabilidad real del navegador (errores de React, Core Web Vitals,
// sesiones, fetch/XHR) — lo que Workers Logs y las trazas OTLP del propio
// Worker NO pueden ver: simplia-leads-saas es un Worker de solo-assets, así
// que nunca ejecuta código por request y no hay nada que trazar del lado del
// edge (ver docs/architecture/Decision_Tecnica_Observabilidad_OpenTelemetry_
// 2026-08-28.md §10). Faro corre en el navegador de cada usuario, así que sí
// ve lo que realmente pasa.
//
// Sin VITE_GRAFANA_FARO_URL no inicializa nada — mismo patrón que
// VITE_TURNSTILE_SITE_KEY en src/config.ts. La URL del colector es segura de
// exponer en el build: es un endpoint de solo-ingesta pensado para vivir en
// código de cliente, no una credencial secreta.
export const initializeFaro = () => {
    const url = import.meta.env.VITE_GRAFANA_FARO_URL;
    if (!url) return;

    initFaro({
        url,
        app: {
            name: "simplialeads-frontend",
            // Producción sigue reportando el modo de Vite; el build de pruebas, «pruebas».
            environment: telemetryEnvironmentLabel(APP_ENVIRONMENT, import.meta.env.MODE),
        },
        instrumentations: [
            ...getWebInstrumentations(),
            new TracingInstrumentation(),
        ],
    });
};
