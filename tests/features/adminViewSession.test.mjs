/**
 * «Entrar como administrador» tiene que sobrevivir a una carga nueva de la misma pestaña (2026-12-21).
 *
 * El dueño pagó con tarjeta en Test 4 desde la sesión de Simplia: PayPhone se llevó el navegador, lo
 * devolvió con la página recargada y la vista se había perdido. Resultado: la confirmación salía sin
 * los encabezados `x-admin-view-*` (el cobro se quedó `pending` y el intento caducó a la hora) y la
 * app del cliente se pintaba sin negocio, con el menú reducido a Dashboard, Ayuda y Ajustes.
 *
 * Dos reglas, probadas aquí:
 *   1. el objetivo de la vista se guarda por pestaña y se restaura al cargar, con la cuenta y la URL
 *      de Chatwoot que viven en memoria;
 *   2. un `platform_admin` SIN vista armada no se queda en ninguna ruta del cliente: vuelve al portal.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import createJiti from "jiti";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const test = (name, fn) => {
    try {
        fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

// --- Una pestaña de mentira, para poder "recargar" el módulo ------------------------------------
const makeTab = (initial = {}) => {
    const data = new Map(Object.entries(initial));
    return {
        getItem: (key) => (data.has(key) ? data.get(key) : null),
        setItem: (key, value) => data.set(key, String(value)),
        removeItem: (key) => data.delete(key),
        size: () => data.size,
    };
};

// Cada "carga" vuelve a evaluar los dos módulos, que entre ellos deben compartir instancia (el
// contexto escribe la cuenta de Chatwoot al restaurar): se vacía la caché de módulos y se requieren
// con la misma instancia de jiti.
const nodeRequire = createRequire(import.meta.url);
const libDir = `${path.sep}src${path.sep}lib${path.sep}`;
const loadWithTab = (tab) => {
    globalThis.window = { sessionStorage: tab };
    for (const key of Object.keys(nodeRequire.cache)) {
        if (key.includes(libDir)) delete nodeRequire.cache[key];
    }
    const jiti = createJiti(import.meta.url, { cache: false });
    const context = jiti("../../src/lib/adminViewContext.ts");
    const chatwoot = jiti("../../src/lib/chatwootRuntimeConfig.ts");
    return { context, chatwoot };
};

const TARGET = {
    organizationId: "00000000-0000-4000-8000-000000000abc",
    organizationName: "Negocio de prueba",
    chatwootAccountId: 7,
    chatwootBaseUrl: "https://chatwoot-test1.example.com",
};

test("armar la vista la deja guardada en la pestaña", () => {
    const tab = makeTab();
    const { context } = loadWithTab(tab);
    context.setAdminViewTarget(TARGET);
    assert.deepEqual(context.parseAdminViewTarget(tab.getItem("sl-admin-view")), TARGET);
});

test("recargar la pestaña devuelve la vista, con la cuenta y la URL de Chatwoot", () => {
    const armed = makeTab();
    loadWithTab(armed).context.setAdminViewTarget(TARGET);

    // Lo que hace el navegador al volver de PayPhone: misma pestaña, módulos de cero.
    const { context, chatwoot } = loadWithTab(armed);
    assert.deepEqual(context.getAdminViewTarget(), TARGET);
    assert.deepEqual(context.getAdminViewHeaders(), {
        "x-admin-view-account": "7",
        "x-admin-view-organization": TARGET.organizationId,
    });
    assert.equal(chatwoot.getChatwootAccountId(), 7, "sin esto requireChatwootAccountId() lanzaría");
    assert.equal(chatwoot.getChatwootBaseUrl(), TARGET.chatwootBaseUrl);
});

test("volver al portal borra lo guardado: una carga nueva ya no tiene vista", () => {
    const tab = makeTab();
    const first = loadWithTab(tab);
    first.context.setAdminViewTarget(TARGET);
    first.context.setAdminViewTarget(null);
    assert.equal(tab.size(), 0, "no queda nada de la vista en la pestaña");
    assert.equal(loadWithTab(tab).context.getAdminViewTarget(), null);
});

test("una pestaña sin la vista guardada arranca sin vista", () => {
    const { context, chatwoot } = loadWithTab(makeTab());
    assert.equal(context.getAdminViewTarget(), null);
    assert.deepEqual(context.getAdminViewHeaders(), {});
    assert.equal(chatwoot.getChatwootAccountId(), null);
});

test("lo guardado a medias o roto no arma una vista", () => {
    const { context } = loadWithTab(makeTab());
    const { parseAdminViewTarget } = context;
    assert.equal(parseAdminViewTarget(null), null);
    assert.equal(parseAdminViewTarget(""), null);
    assert.equal(parseAdminViewTarget("{"), null, "JSON roto");
    assert.equal(parseAdminViewTarget('"texto"'), null);
    assert.equal(parseAdminViewTarget(JSON.stringify({ organizationName: "Solo el nombre" })), null, "sin negocio");
    assert.equal(
        parseAdminViewTarget(JSON.stringify({ organizationId: TARGET.organizationId })),
        null,
        "sin cuenta de Chatwoot no sirve: las lecturas caerían en account_id=0",
    );
    // Una versión anterior guardaba sin la URL de Chatwoot: vale, con la URL en null.
    assert.deepEqual(
        parseAdminViewTarget(JSON.stringify({ organizationId: TARGET.organizationId, chatwootAccountId: 7 })),
        { organizationId: TARGET.organizationId, organizationName: "", chatwootAccountId: 7, chatwootBaseUrl: null },
    );
});

test("el miembro «a nombre de» no se restaura", () => {
    const tab = makeTab();
    const first = loadWithTab(tab);
    first.context.setAdminViewTarget(TARGET);
    first.context.setActingForMember({ userId: "00000000-0000-4000-8000-00000000000f", name: "Propietario", organizationId: TARGET.organizationId });
    assert.equal(loadWithTab(tab).context.getActingForMember(), null);
});

test("«a nombre de» vale solo para el negocio que se mira: la vista o el onboarding abierto (2026-12-27)", () => {
    const { context } = loadWithTab(makeTab());
    const OWNER = "00000000-0000-4000-8000-0000000000aa";
    const url = "https://x.supabase.co/functions/v1/onboarding-bre-api";
    context.setActingForMember({ userId: OWNER, name: "Propietario", organizationId: TARGET.organizationId });
    assert.equal(context.getActingForMember(), null, "sin negocio a la vista no se manda nada");
    assert.deepEqual(context.getActingForHeaders(url), {});

    // «Ver onboarding» sin la vista: la barra fija el negocio del proyecto.
    context.setOnboardingAdminScope(TARGET.organizationId);
    assert.equal(context.getActingForMember()?.userId, OWNER);
    assert.deepEqual(context.getActingForHeaders(url), { "x-acting-for-user": OWNER });
    context.setOnboardingAdminScope("00000000-0000-4000-8000-000000000def");
    assert.equal(context.getActingForMember(), null, "el elegido de otro negocio no viaja");
    context.setOnboardingAdminScope(null);

    // Con la vista armada, el negocio es el de la vista.
    context.setAdminViewTarget(TARGET);
    context.setActingForMember({ userId: OWNER, name: "Propietario", organizationId: TARGET.organizationId });
    assert.equal(context.getActingForMember()?.userId, OWNER);
    context.exitAdminView();
    assert.equal(context.getActingForMember(), null, "«Volver al portal» suelta al elegido");
});

test("la vista guardada se borra sin sesión y con un rol que no sea de Simplia", () => {
    const auth = read("src/context/AuthContext.tsx");
    assert.match(
        auth,
        /setChatwootBaseUrl\(null\);[^]{0,260}?setAdminViewTarget\(null\);\s*setLoading\(false\);/,
        "sin sesión se borra",
    );
    assert.match(
        auth,
        /setInternalRoles\(\[\]\);[^]{0,220}?setAdminViewTarget\(null\);\s*\}\s*await checkOnboardingStatus/,
        "un rol que no es platform_admin borra la vista restaurada",
    );
});

// --- Dónde puede quedarse un platform_admin sin vista armada ------------------------------------
const jiti = createJiti(import.meta.url);
const { isSimpliaPortalRoute } = jiti("../../src/domain/auth/permissions.ts");

test("las rutas del portal son las de Simplia, y ninguna del cliente", () => {
    for (const pathname of ["/admin", "/admin/", "/admin/organizations/abc/dashboard", "/administracion/contactos"]) {
        assert.equal(isSimpliaPortalRoute(pathname), true, pathname);
    }
    for (const pathname of ["/", "/ajustes", "/ajustes/facturacion", "/ayuda", "/campanas", "/asistente-de-ventas", "/aprobaciones"]) {
        assert.equal(isSimpliaPortalRoute(pathname), false, pathname);
    }
});

test("ProtectedRoute devuelve al portal desde cualquier ruta del cliente", () => {
    const guard = read("src/components/ProtectedRoute.tsx");
    assert.match(guard, /import \{ isSimpliaPortalRoute \} from '@\/domain\/auth\/permissions'/);
    assert.match(guard, /if \(isSimpliaPortalRoute\(location\.pathname\)\) return <>\{children\}<\/>;/);
    assert.ok(
        !guard.includes("if (location.pathname === '/') {"),
        "ya no basta con sacarlo de «/»: en /ajustes/facturacion se quedaba colgado al volver de PayPhone",
    );
});

test("la app del cliente se queda en 3 módulos sin negocio, que es el síntoma que se corrige", () => {
    const { getCustomerNavItems } = jiti("../../src/features/navigation/model/customerNavigation.ts");
    const sinNegocio = getCustomerNavItems(false, false).map((item) => item.id);
    assert.deepEqual(sinNegocio, ["dashboard", "help", "settings"]);
});
