import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { initializeFaro } from "./lib/faro";
import { APP_ENVIRONMENT } from "./lib/appEnvironment";
import { environmentDocumentTitle } from "./domain/environment/appEnvironment";

// Antes que nada, así captura hasta los errores más tempranos del arranque.
initializeFaro();

// En pruebas: «[PRUEBAS]» en la pestaña y fuera de los buscadores
// (docs/operacion/ENTORNO_DE_PRUEBAS.md). En producción no cambia nada.
document.title = environmentDocumentTitle(document.title, APP_ENVIRONMENT);
if (APP_ENVIRONMENT === "staging") {
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex, nofollow";
    document.head.appendChild(robots);
}

// After a redeploy, Vite's content-hashed chunk filenames change; a tab left
// open on an older build (or a route lazy-loaded later) can try to fetch a
// chunk that no longer exists, which Cloudflare's SPA fallback serves as
// index.html (text/html) instead of a 404 — breaking module loading. Reload
// once to pick up the current index.html + matching chunks; the timestamp
// guard prevents a reload loop if the failure isn't actually stale-cache
// (e.g. a real network outage).
window.addEventListener("vite:preloadError", () => {
    const key = "vite-preload-reload-at";
    const lastReload = Number(sessionStorage.getItem(key) || 0);
    if (Date.now() - lastReload > 10_000) {
        sessionStorage.setItem(key, String(Date.now()));
        window.location.reload();
    }
});

createRoot(document.getElementById("root")!).render(<App />);
