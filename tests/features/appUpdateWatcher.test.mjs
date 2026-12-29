/**
 * La app se pone al día sola después de cada publicación
 * (docs/architecture/ACTUALIZACION_DE_LA_APP_EN_EL_NAVEGADOR.md).
 *
 * El 2026-12-23 se publicó «Legal» en pruebas y el dueño, con la pestaña abierta, recargó y no lo vio: tuvo que
 * hacer Ctrl+F5. Una pestaña abierta nunca se enteraba de una versión nueva.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (relative) => readFileSync(path.join(root, relative), "utf8").replace(/\r\n/g, "\n");
const jiti = createJiti(import.meta.url);
const build = jiti("../../src/domain/app/appBuild.ts");

const VITE_HTML = (hash) => `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <title>SimpliaLeads</title>
    <script type="module" crossorigin src="/assets/index-${hash}.js"></script>
    <link rel="modulepreload" crossorigin href="/assets/vendor-Ab12Cd34.js">
    <link rel="stylesheet" crossorigin href="/assets/index-Zz99Yy88.css">
  </head>
  <body><div id="root"></div></body>
</html>`;

test("la marca de una publicación es el archivo de entrada de Vite, la misma que verifica deploy-production", () => {
    assert.equal(build.buildSignatureFromHtml(VITE_HTML("V-zE1UxQ")), "assets/index-V-zE1UxQ.js");
    assert.equal(build.buildSignatureFromHtml("<html><body>sin código</body></html>"), null);
    assert.equal(build.buildSignatureFromHtml(null), null);
    // deploy-production.mjs reconoce la publicación con el mismo patrón: si uno cambia, el otro también.
    const deploy = read("scripts/deploy-production.mjs");
    assert.ok(deploy.includes(String.raw`/assets\/index-[\w-]+\.js/`), "deploy-production usa el mismo patrón");
    assert.ok(read("src/domain/app/appBuild.ts").includes(String.raw`/assets\/index-[\w-]+\.js/`));
});

test("solo hay versión nueva si se conocen las dos marcas y son distintas", () => {
    assert.equal(build.hasNewBuild("assets/index-a.js", "assets/index-b.js"), true);
    assert.equal(build.hasNewBuild("assets/index-a.js", "assets/index-a.js"), false);
    assert.equal(build.hasNewBuild(null, "assets/index-b.js"), false, "en desarrollo no hay marca: nunca avisa");
    assert.equal(build.hasNewBuild("assets/index-a.js", null), false, "una página de error no es una versión nueva");
});

test("pregunta solo con la pestaña a la vista, con internet y sin repetir antes de un minuto", () => {
    const base = { now: 1_000_000, lastCheckAt: 1_000_000 - build.APP_UPDATE_MIN_INTERVAL_MS, visible: true, online: true };
    assert.equal(build.shouldCheckNow(base), true);
    assert.equal(build.shouldCheckNow({ ...base, visible: false }), false, "oculta, nunca");
    assert.equal(build.shouldCheckNow({ ...base, online: false }), false);
    assert.equal(build.shouldCheckNow({ ...base, lastCheckAt: base.now - 1_000 }), false);
    assert.equal(build.APP_UPDATE_POLL_MS >= 5 * 60_000, true, "como mucho cada 5 min");
});

test("si una recarga no trajo la versión nueva, no la ofrece otra vez enseguida (sin bucle de recargas)", () => {
    const now = 5_000_000;
    const recent = { signature: "assets/index-b.js", at: now - 30_000 };
    assert.equal(build.shouldOfferUpdate("assets/index-a.js", "assets/index-b.js", null, now), true);
    assert.equal(build.shouldOfferUpdate("assets/index-a.js", "assets/index-b.js", recent, now), false);
    assert.equal(build.shouldOfferUpdate("assets/index-a.js", "assets/index-c.js", recent, now), true, "otra publicación sí");
    const old = { signature: "assets/index-b.js", at: now - build.APP_UPDATE_RETRY_AFTER_RELOAD_MS };
    assert.equal(build.shouldOfferUpdate("assets/index-a.js", "assets/index-b.js", old, now), true, "pasado el plazo, vuelve a ofrecer");
    assert.equal(build.parseReloadAttempt("no es json"), null);
    assert.equal(build.parseReloadAttempt('{"signature":1}'), null);
    assert.deepEqual(build.parseReloadAttempt('{"signature":"assets/index-b.js","at":7}'), { signature: "assets/index-b.js", at: 7 });
});

test("se recarga sola al cambiar de pantalla, nunca dentro de una ni con «a nombre de» elegido", () => {
    const base = { updateReady: true, previousPath: "/", nextPath: "/admin", actingForMember: false };
    assert.equal(build.shouldReloadOnNavigation(base), true);
    assert.equal(build.shouldReloadOnNavigation({ ...base, nextPath: "/" }), false, "?tab= o ?paso= no cambian la ruta");
    assert.equal(build.shouldReloadOnNavigation({ ...base, updateReady: false }), false);
    assert.equal(build.shouldReloadOnNavigation({ ...base, actingForMember: true }), false, "una recarga borraría el miembro elegido");
});

test("el vigilante: montado dentro del router, pide el HTML sin caché, nunca con la pestaña oculta y sin Supabase", () => {
    const router = read("src/app/AppRouter.tsx");
    const inside = router.indexOf("<BrowserRouter>") < router.indexOf("<AppUpdateWatcher />")
        && router.indexOf("<AppUpdateWatcher />") < router.indexOf("</BrowserRouter>");
    assert.ok(inside, "AppUpdateWatcher va dentro de BrowserRouter (usa useLocation)");

    const watcher = read("src/app/AppUpdateWatcher.tsx");
    assert.match(watcher, /cache: "no-store"/, "como Ctrl+F5: el navegador pide sin caché");
    assert.match(watcher, /credentials: "omit"/);
    assert.match(watcher, /document\.visibilityState === "visible"/);
    assert.match(watcher, /if \(import\.meta\.env\.DEV\) return;/, "en desarrollo no hace nada");
    assert.doesNotMatch(watcher, /from "[^"]*supabase[^"]*"|\.rpc\(|functions\.invoke|\/rest\/v1/, "no le suma consultas a la base");
    assert.match(watcher, /duration: Infinity/, "el aviso no se va solo");
    assert.match(watcher, /label: "Actualizar"/);
});
