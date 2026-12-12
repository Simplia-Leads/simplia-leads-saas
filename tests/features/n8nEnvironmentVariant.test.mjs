/**
 * Flujos de n8n por entorno (docs/operacion/ENTORNO_DE_PRUEBAS.md §14), sobre los 4 flujos reales. Los dos
 * entornos comparten n8n-padre (decisión del dueño, 2026-12-10):
 * - la variante de pruebas no trae nada de producción fuera de las sticky notes, salvo lo compartido
 *   (la dirección de n8n y las credenciales de Redis, Gmail y WhatsApp);
 * - el nombre lleva « - Entorno Pruebas» y el webhook su propia ruta, la misma que usa el código;
 * - las sticky notes no cambian;
 * - la inversa devuelve exactamente lo versionado (salvo lo que la variante quita);
 * - un parche escrito para producción da lo mismo aplicado en pruebas;
 * - sin los datos de pruebas, no arma nada a medias.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

import { loadEnvironment, PRODUCTION, STAGING } from "../../scripts/lib/environment.mjs";
import {
    adoptWorkflowCopy,
    buildVariant,
    CREATION_ORDER,
    createMissingWorkflows,
    environmentWorkflowId,
    fromEnvironment,
    N8nVariantError,
    parseAdoptions,
    productionLeftovers,
    readEnvironmentConfig,
    readVersionedWorkflows,
    STICKY_TYPE,
    SUPPORT_KEY,
    toEnvironment,
    WORKFLOW_KEYS,
    writablePayload,
} from "../../scripts/n8n/environment-variant.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const clone = (value) => JSON.parse(JSON.stringify(value));
const sorted = (value) => Array.isArray(value) ? value.map(sorted)
    : value && typeof value === "object"
        ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]))
        : value;
const canonical = (value) => JSON.stringify(sorted(value));
// Lo que compara n8n_guarded_deploy.mjs: nodos y conexiones.
const shape = (workflow) => canonical({
    nodes: [...workflow.nodes].sort((a, b) => a.name.localeCompare(b.name)),
    connections: workflow.connections,
});
const stickies = (nodes) => canonical((nodes ?? []).filter((node) => node.type === STICKY_TYPE));

const versioned = readVersionedWorkflows(root);
const production = loadEnvironment(PRODUCTION, { root, processEnv: {} });
const realStaging = loadEnvironment(STAGING, { root, processEnv: {} });
const realConfig = readEnvironmentConfig(STAGING, root);

const FAKE_SUPABASE = "https://stagingfakeref000000.supabase.co";
const staging = { ...realStaging, supabaseUrl: FAKE_SUPABASE, supabaseRef: "stagingfakeref000000" };
const FAKE_IDS = { citas: "stgCitas00000001", reuniones: "stgReunion000001", campanas: "stgCampana000001", [SUPPORT_KEY]: "stgSoporte000001" };
const completeConfig = {
    ...realConfig,
    workflows: { ...FAKE_IDS },
    credentials: realConfig.credentials.map((entry, index) => ({ ...entry, id: `stgCred${String(index).padStart(9, "0")}` })),
};
const variant = buildVariant({ environment: staging, production, config: completeConfig, versioned, root });
const productionVariant = buildVariant({ environment: production, production, config: null, versioned, root });
const SHARED_IDS = new Set(realConfig.credentials.filter((entry) => entry.shared).map((entry) => entry.productionId));
const SUFFIX = realConfig.nameSuffix;
const { BOT_WEBHOOK_PATHS } = createJiti(import.meta.url)("../../supabase/functions/_shared/n8n-bot-webhook.ts");
const webhookNodes = (nodes) => (nodes ?? []).filter((node) => node.type === "n8n-nodes-base.webhook");

/** El flujo sin lo que la variante quita a propósito. */
const withoutRemoved = (workflow, key) => {
    const copy = clone(workflow);
    delete copy.pinData;
    if (copy.activeVersion) delete copy.activeVersion.workflowPublishHistory;
    const dropped = new Set(completeConfig.dropNodes[key] ?? []);
    if (!dropped.size) return copy;
    const prune = (connections) => Object.fromEntries(Object.entries(connections)
        .filter(([source]) => !dropped.has(source))
        .map(([source, byType]) => [source, Object.fromEntries(Object.entries(byType).map(([type, outputs]) => [
            type, outputs.map((links) => (Array.isArray(links) ? links.filter((link) => !dropped.has(link.node)) : links)),
        ]))]));
    copy.nodes = copy.nodes.filter((node) => !dropped.has(node.name));
    copy.connections = prune(copy.connections);
    if (copy.activeVersion) {
        copy.activeVersion.nodes = copy.activeVersion.nodes.filter((node) => !dropped.has(node.name));
        copy.activeVersion.connections = prune(copy.activeVersion.connections);
    }
    return copy;
};

test("los 4 flujos versionados tienen la forma de producción y ninguno trae algo de pruebas", () => {
    assert.deepEqual(Object.keys(versioned).sort(), [...WORKFLOW_KEYS].sort());
    for (const [key, workflow] of Object.entries(versioned)) {
        const text = JSON.stringify(workflow);
        for (const stagingValue of ["pruebas.simplialeads.com", ...Object.values(realConfig.webhookPaths)]) {
            assert.ok(!text.includes(stagingValue), `${key} ya trae ${stagingValue}: la inversa dejaría de ser exacta`);
        }
        assert.ok(!workflow.name.endsWith(SUFFIX), `${key}: el nombre versionado no lleva el sufijo de pruebas`);
        assert.equal(productionVariant.workflowIds[key], workflow.id);
    }
});

test("producción es la identidad", () => {
    for (const [key, workflow] of Object.entries(versioned)) {
        assert.deepEqual(toEnvironment(workflow, productionVariant, key), workflow);
        assert.deepEqual(fromEnvironment(workflow, productionVariant, key), workflow);
        assert.deepEqual(productionLeftovers(workflow, productionVariant), []);
    }
});

test("la variante de pruebas no trae nada de producción fuera de las sticky notes", () => {
    for (const [key, workflow] of Object.entries(versioned)) {
        const stats = {};
        const result = toEnvironment(workflow, variant, key, { stats });
        assert.deepEqual(productionLeftovers(result, variant), [], key);
        assert.equal(result.pinData, undefined, `${key}: sin pinData`);
        assert.equal(result.id, FAKE_IDS[key]);
        assert.equal(result.name, `${workflow.name}${SUFFIX}`, `${key}: el nombre dice que es de pruebas`);
        if (key !== SUPPORT_KEY) assert.equal(result.settings.errorWorkflow, FAKE_IDS[SUPPORT_KEY], `${key}: errorWorkflow de pruebas`);
        for (const node of [...result.nodes, ...(result.activeVersion?.nodes ?? [])]) {
            if (node.type === STICKY_TYPE) continue;
            for (const [type, ref] of Object.entries(node.credentials ?? {})) {
                if (SHARED_IDS.has(ref.id)) {
                    assert.ok(["redis", "gmailOAuth2", "whatsAppApi"].includes(type), `${key} «${node.name}»: solo se comparten Redis, Gmail y WhatsApp (${type})`);
                    continue;
                }
                assert.match(ref.id, /^stgCred/, `${key} «${node.name}» usa una credencial de pruebas`);
            }
        }
        const nonSticky = JSON.stringify(result.nodes.filter((node) => node.type !== STICKY_TYPE));
        for (const productionPath of Object.keys(realConfig.webhookPaths)) {
            assert.ok(!nonSticky.includes(productionPath), `${key}: sin la ruta de webhook de producción ${productionPath}`);
        }
        if (key === "citas" || key === "reuniones") {
            assert.ok(stats.Supabase >= 15, `${key}: cambió las URL de Supabase (${stats.Supabase})`);
            assert.ok(stats.app >= 1, `${key}: cambió el enlace a la app`);
            const text = JSON.stringify(result.nodes.filter((node) => node.type !== STICKY_TYPE));
            assert.ok(text.includes(`${FAKE_SUPABASE}/functions/v1/qualification-runtime-api`));
            assert.ok(text.includes("https://pruebas.simplialeads.com/?tab=chats&conversation="));
        }
    }
});

test("las sticky notes no cambian; el webhook del asistente cambia a su ruta de pruebas y los Wait no", () => {
    for (const [key, workflow] of Object.entries(versioned)) {
        const result = toEnvironment(workflow, variant, key);
        assert.equal(stickies(result.nodes), stickies(workflow.nodes), `${key}: sticky notes`);
        assert.equal(stickies(result.activeVersion?.nodes), stickies(workflow.activeVersion?.nodes), `${key}: sticky notes de la versión activa`);
        for (const node of webhookNodes(workflow.nodes)) {
            const staged = result.nodes.find((item) => item.name === node.name);
            const expected = realConfig.webhookPaths[node.parameters.path];
            assert.ok(expected, `${key} «${node.name}»: su ruta tiene una de pruebas`);
            assert.equal(staged.parameters.path, expected, `${key} «${node.name}»: ruta`);
            assert.equal(staged.webhookId, expected, `${key} «${node.name}»: webhookId`);
        }
        // Los Wait reanudan por ejecución, no por ruta: producción ya tiene citas y reuniones activos con los mismos.
        const waits = (nodes) => canonical(nodes.filter((node) => node.type === "n8n-nodes-base.wait").map((node) => [node.name, node.webhookId]));
        assert.equal(waits(result.nodes), waits(workflow.nodes), `${key}: Wait`);
    }
});

test("las rutas de pruebas del mapa son las que usa el código, y ninguna choca con producción", () => {
    const routeOf = (url) => url.replace(/^\/webhook\//, "");
    const routes = Object.fromEntries(Object.entries(BOT_WEBHOOK_PATHS.production).map(([objective, url]) => [routeOf(url), objective]));
    assert.deepEqual(Object.keys(realConfig.webhookPaths).sort(), Object.keys(routes).sort(), "cada ruta de producción del código está en el mapa");
    for (const [productionRoute, stagingRoute] of Object.entries(realConfig.webhookPaths)) {
        assert.equal(`/webhook/${stagingRoute}`, BOT_WEBHOOK_PATHS.staging[routes[productionRoute]], `${routes[productionRoute]}: misma ruta de pruebas`);
        assert.ok(!Object.keys(realConfig.webhookPaths).includes(stagingRoute));
    }
    const flows = { appointments: "citas", meetings: "reuniones" };
    for (const [objective, key] of Object.entries(flows)) {
        assert.equal(`/webhook/${webhookNodes(versioned[key].nodes)[0].parameters.path}`, BOT_WEBHOOK_PATHS.production[objective], `${key}: ruta viva = código`);
    }
});

test("un webhook de producción sin ruta de pruebas no arma nada: n8n no activaría dos flujos en la misma ruta", () => {
    const [first] = Object.keys(realConfig.webhookPaths);
    const missing = { ...completeConfig, webhookPaths: Object.fromEntries(Object.entries(realConfig.webhookPaths).filter(([from]) => from !== first)) };
    assert.throws(() => buildVariant({ environment: staging, production, config: missing, versioned, root }), /no tiene ruta de pruebas/);
    const withoutSuffix = { ...completeConfig, nameSuffix: "" };
    assert.throws(() => buildVariant({ environment: staging, production, config: withoutSuffix, versioned, root }), /nameSuffix/);
});

test("Soporte Técnico de pruebas avisa igual que producción, y el aviso se reconoce por el nombre del flujo", () => {
    const result = toEnvironment(versioned[SUPPORT_KEY], variant, SUPPORT_KEY);
    const types = result.nodes.map((node) => node.type);
    assert.ok(types.includes("n8n-nodes-base.gmail") && types.includes("n8n-nodes-base.whatsApp"), "correo y WhatsApp siguen");
    assert.ok(result.nodes.some((node) => node.name === "Log Error"), "el registro sigue");
    assert.deepEqual(realConfig.dropNodes, {}, "pruebas no quita nodos");
    // El correo y el WhatsApp muestran el nombre del flujo que falló, que en pruebas termina en el sufijo.
    const whatsapp = JSON.stringify(versioned[SUPPORT_KEY].nodes.find((node) => node.type === "n8n-nodes-base.whatsApp").parameters);
    assert.match(whatsapp, /\$json\.workflow_name/);
    const email = JSON.stringify(versioned[SUPPORT_KEY].nodes.find((node) => node.type === "n8n-nodes-base.gmail").parameters);
    assert.match(email, /workflow_name/);
    for (const key of WORKFLOW_KEYS) assert.ok(toEnvironment(versioned[key], variant, key).name.endsWith(" - Entorno Pruebas"), key);
});

test("el nombre: el sufijo se pone al armar, se quita al leer, y un flujo sin él no se lee como de pruebas", () => {
    const stagingCitas = toEnvironment(versioned.citas, variant, "citas");
    assert.equal(fromEnvironment(stagingCitas, variant, "citas").name, versioned.citas.name);
    const productionNamed = { ...clone(stagingCitas), name: versioned.citas.name };
    assert.ok(productionLeftovers(productionNamed, variant).some((item) => item.includes("sin «- Entorno Pruebas»")));
    assert.throws(() => fromEnvironment(productionNamed, variant, "citas"), /trae cosas de producción/);
});

test("la inversa devuelve exactamente lo versionado (sin lo que la variante quita)", () => {
    for (const [key, workflow] of Object.entries(versioned)) {
        const roundTrip = fromEnvironment(toEnvironment(workflow, variant, key), variant, key);
        assert.equal(canonical(roundTrip), canonical(withoutRemoved(workflow, key)), key);
    }
});

test("un parche escrito para producción da lo mismo aplicado en pruebas", () => {
    // Igual que un parche real: agrega un nodo Code con la URL de producción y edita uno existente.
    const supabaseFunctions = `${production.supabaseUrl}/functions/v1`;
    const patchWorkflow = (workflow) => {
        const next = clone(workflow);
        next.nodes.push({
            id: "11111111-2222-4333-8444-555555555555",
            name: "PATCH_PROBE",
            type: "n8n-nodes-base.code",
            typeVersion: 2,
            position: [0, 0],
            parameters: { jsCode: `const URL = '${supabaseFunctions}/qualification-runtime-api';\nreturn [];` },
        });
        const code = next.nodes.find((node) => node.type === "n8n-nodes-base.code" && node.name !== "PATCH_PROBE");
        code.parameters.jsCode = `// parche\n${code.parameters.jsCode}`;
        return next;
    };
    for (const key of ["citas", "reuniones"]) {
        const stagingLive = toEnvironment(versioned[key], variant, key);
        const deployed = toEnvironment(patchWorkflow(fromEnvironment(stagingLive, variant, key)), variant, key);
        const expected = toEnvironment(patchWorkflow(versioned[key]), variant, key);
        assert.equal(shape(deployed), shape(expected), key);
        assert.deepEqual(productionLeftovers(deployed, variant), [], `${key}: el parche no dejó la URL de producción`);
        assert.ok(JSON.stringify(deployed.nodes.find((node) => node.name === "PATCH_PROBE")).includes(FAKE_SUPABASE));
    }
});

test("lo que ya es de pruebas no se vuelve a armar, y lo vivo con cosas de producción no se lee", () => {
    const stagingCitas = toEnvironment(versioned.citas, variant, "citas");
    assert.throws(() => toEnvironment(stagingCitas, variant, "citas"), /no tiene la forma de producción/);

    const leaked = clone(stagingCitas);
    const code = leaked.nodes.find((node) => node.type === "n8n-nodes-base.code");
    code.parameters.jsCode += `\nconst X = '${production.supabaseUrl}/functions/v1/x';`;
    assert.ok(productionLeftovers(leaked, variant).some((item) => item.includes(code.name)));
    assert.throws(() => fromEnvironment(leaked, variant, "citas"), /trae cosas de producción/);

    const productionCredential = clone(stagingCitas);
    const withCredential = productionCredential.nodes.find((node) => node.credentials?.postgres);
    withCredential.credentials.postgres = { id: "0bbeSrwCut57D5Gb", name: "x" };
    assert.ok(productionLeftovers(productionCredential, variant).some((item) => item.includes("credencial postgres")));
    // Redis es compartido: su id de producción no es un resto.
    assert.ok(!productionLeftovers(stagingCitas, variant).some((item) => item.includes("credencial redis")));
    assert.ok(JSON.stringify(stagingCitas.nodes).includes("IqPbGnXkW8ColeTy"), "citas de pruebas usa el mismo Redis");

    // La ruta de webhook de producción en un flujo de pruebas sí es un resto: chocaría con el flujo real.
    const productionRoute = clone(stagingCitas);
    const hook = webhookNodes(productionRoute.nodes)[0];
    hook.parameters.path = Object.keys(realConfig.webhookPaths)[0];
    assert.ok(productionLeftovers(productionRoute, variant).some((item) => item.includes("ruta de webhook de producción")));

    // La dirección de n8n es la misma en los dos entornos: no es un resto.
    const n8nLink = clone(stagingCitas);
    n8nLink.nodes.find((node) => node.type === "n8n-nodes-base.code").parameters.jsCode += `\n// ${production.n8nBaseUrl}/workflow/x`;
    assert.deepEqual(productionLeftovers(n8nLink, variant), []);

    // Las imágenes de marca (/brand/) pueden seguir saliendo del host viejo: son públicas.
    const brand = clone(stagingCitas);
    brand.nodes.find((node) => node.type === "n8n-nodes-base.code").parameters.jsCode += "\n// https://leads.simpliaconsulting.com/brand/x.png";
    assert.deepEqual(productionLeftovers(brand, variant), []);
    const deepLink = clone(stagingCitas);
    deepLink.nodes.find((node) => node.type === "n8n-nodes-base.code").parameters.jsCode += "\n// https://leads.simpliaconsulting.com/?tab=chats";
    assert.equal(productionLeftovers(deepLink, variant).length, 1);
});

test("el mapa real de pruebas está completo: los 4 flujos se arman sin restos de producción (2026-12-12)", () => {
    const today = buildVariant({ environment: realStaging, production, config: realConfig, versioned, root });
    for (const key of WORKFLOW_KEYS) {
        const result = toEnvironment(versioned[key], today, key);
        assert.deepEqual(productionLeftovers(result, today), [], key);
        assert.match(environmentWorkflowId(today, key), /^[A-Za-z0-9]{16}$/, key);
    }
});

test("con un dato de pruebas faltante no arma nada a medias y dice qué falta", () => {
    const missing = {
        ...realConfig,
        workflows: { ...realConfig.workflows, [SUPPORT_KEY]: null },
        credentials: realConfig.credentials.map((entry) => (entry.type === "postgres" ? { ...entry, id: null } : entry)),
    };
    const partial = buildVariant({ environment: realStaging, production, config: missing, versioned, root });
    assert.throws(() => toEnvironment(versioned.citas, partial, "citas"), (error) => {
        assert.ok(error instanceof N8nVariantError);
        assert.match(error.message, /credencial postgres «Simplia Leads SaaS Pruebas»/);
        assert.match(error.message, /flujo «soporte-tecnico»/);
        assert.ok(!/flujo «citas»/.test(error.message), "su propio id lo pone n8n al crearlo");
        return true;
    });
    assert.throws(() => environmentWorkflowId(partial, SUPPORT_KEY), /n8n\/environments\/pruebas\.json/);
});

test("el mapa de pruebas cubre toda credencial que usan los flujos y no trae nada de producción", () => {
    const mapped = new Set(realConfig.credentials.map((entry) => entry.productionId));
    for (const [key, workflow] of Object.entries(versioned)) {
        const dropped = new Set(realConfig.dropNodes[key] ?? []);
        for (const node of workflow.nodes) {
            if (node.type === STICKY_TYPE || dropped.has(node.name)) continue;
            for (const [type, ref] of Object.entries(node.credentials ?? {})) {
                assert.ok(mapped.has(ref.id), `${key} «${node.name}»: la credencial ${type} no está en el mapa`);
            }
        }
    }
    for (const entry of realConfig.credentials.filter((item) => !item.shared)) assert.ok(!/production|producci/i.test(entry.name), entry.name);
    // Solo Redis, Gmail y WhatsApp se comparten: la base, Supabase y el secreto de cobros son de pruebas.
    assert.deepEqual(realConfig.credentials.filter((item) => item.shared).map((item) => item.type).sort(), ["gmailOAuth2", "redis", "whatsAppApi"]);
    assert.equal(readFileSync(path.join(root, "n8n/environments/pruebas.json"), "utf8"), `${JSON.stringify(realConfig, null, 2)}\n`,
        "formato canónico: --crear lo reescribe sin ensuciar el diff");
});

test("el mapa no acepta ids de producción", () => {
    const withProductionWorkflow = { ...completeConfig, workflows: { ...FAKE_IDS, citas: versioned.citas.id } };
    assert.throws(() => buildVariant({ environment: staging, production, config: withProductionWorkflow, versioned, root }), /id de producción/);
    const withProductionCredential = {
        ...completeConfig,
        credentials: completeConfig.credentials.map((entry, index) => (index ? entry : { ...entry, id: entry.productionId })),
    };
    assert.throws(() => buildVariant({ environment: staging, production, config: withProductionCredential, versioned, root }), /id de producción/);
    const pointingToProduction = { ...staging, supabaseUrl: production.supabaseUrl };
    assert.throws(() => buildVariant({ environment: pointingToProduction, production, config: completeConfig, versioned, root }), /es de producción/);
});

test("--crear: Soporte Técnico primero, cada id anotado al momento y nunca en producción", async () => {
    const calls = [];
    const saved = [];
    let next = 0;
    // El n8n compartido ya tiene los flujos de producción (y de otros productos), en más de una página.
    const productionFlows = WORKFLOW_KEYS.map((key) => ({ id: versioned[key].id, name: versioned[key].name }));
    const api = async (method, route, body) => {
        calls.push({ method, route, body });
        if (method === "GET") {
            return route.includes("cursor=") ? { data: productionFlows.slice(2), nextCursor: null } : { data: productionFlows.slice(0, 2), nextCursor: "p2" };
        }
        next += 1;
        return { id: `created${String(next).padStart(9, "0")}` };
    };
    const config = { ...completeConfig, workflows: { citas: null, reuniones: null, campanas: null, [SUPPORT_KEY]: null } };
    const { created, config: final } = await createMissingWorkflows({
        api, environment: staging, production, config, versioned, root, saveConfig: (value) => saved.push(clone(value)), log: () => {},
    });
    assert.deepEqual(created.map((item) => item.key), [...CREATION_ORDER]);
    const posts = calls.filter((call) => call.method === "POST");
    assert.equal(posts.length, 4);
    const supportId = created[0].id;
    for (const post of posts.slice(1)) assert.equal(post.body.settings.errorWorkflow, supportId);
    for (const post of posts) {
        assert.deepEqual(Object.keys(post.body).sort(), ["connections", "name", "nodes", "settings"]);
        assert.ok(!("binaryMode" in post.body.settings) && !("availableInMCP" in post.body.settings));
    }
    assert.equal(saved.length, 4, "anota cada id apenas se crea");
    assert.equal(final.workflows.citas, created.find((item) => item.key === "citas").id);
    assert.equal(calls.filter((call) => call.method === "GET").length, 2, "lee todas las páginas");
    for (const post of posts) assert.ok(post.body.name.endsWith(SUFFIX), `${post.body.name}: nombre de pruebas`);

    // Un flujo de pruebas con el mismo nombre (en la segunda página) sí detiene la creación.
    await assert.rejects(createMissingWorkflows({
        api: async (method, route) => {
            if (method !== "GET") return { id: "y" };
            return route.includes("cursor=")
                ? { data: [{ id: "x", name: `${versioned[SUPPORT_KEY].name}${SUFFIX}` }] }
                : { data: productionFlows, nextCursor: "p2" };
        },
        environment: staging, production, config, versioned, root, saveConfig: () => {}, log: () => {},
    }), /Ya hay un flujo/);
    await assert.rejects(createMissingWorkflows({
        api, environment: production, production, config, versioned, root, saveConfig: () => {}, log: () => {},
    }), /solo para pruebas/);
});

/**
 * Un n8n de mentira con lo que importa del real: un PUT con binaryMode da 400 y uno sin él lo conserva, y no
 * activa dos flujos con la misma ruta de webhook.
 */
const fakeN8n = (store, { failPut = false } = {}) => {
    const calls = [];
    const pathsOf = (workflow) => webhookNodes(workflow.nodes).map((node) => node.parameters?.path);
    const api = async (method, route, body) => {
        calls.push(`${method} ${route}`);
        const [, , id, action] = route.split("/");
        const current = store[id];
        if (!current) throw new Error(`${method} ${route}: HTTP 404`);
        if (method === "GET") return clone(current);
        if (method === "PUT") {
            if (failPut) throw new Error(`PUT ${route}: HTTP 500`);
            if ("binaryMode" in (body.settings ?? {})) throw new Error(`PUT ${route}: HTTP 400`);
            store[id] = { ...current, name: body.name, nodes: body.nodes, connections: body.connections,
                settings: { ...body.settings, ...(current.settings?.binaryMode ? { binaryMode: current.settings.binaryMode } : {}) } };
            return clone(store[id]);
        }
        if (method === "POST" && action === "activate") {
            const busy = Object.values(store).find((other) => other.id !== id && other.active
                && pathsOf(other).some((item) => pathsOf(current).includes(item)));
            if (busy) throw new Error(`activate ${id}: la ruta ya la usa ${busy.id}`);
            store[id] = { ...current, active: true };
            return clone(store[id]);
        }
        if (method === "POST" && action === "deactivate") {
            store[id] = { ...current, active: false };
            return clone(store[id]);
        }
        if (method === "DELETE") {
            delete store[id];
            return clone(current);
        }
        throw new Error(`${method} ${route}: no simulado`);
    };
    return { api, calls };
};

test("--adoptar: la variante va sobre la copia, que conserva binaryMode; el anterior se apaga antes y se borra al final", async () => {
    const copyId = "copyCitas0000001";
    const previous = toEnvironment(versioned.citas, variant, "citas");
    const store = {
        [FAKE_IDS.citas]: { ...clone(previous), id: FAKE_IDS.citas, active: true, settings: { ...previous.settings } },
        [copyId]: { ...clone(versioned.citas), id: copyId, name: `${versioned.citas.name} copy`, active: false, isArchived: false },
    };
    delete store[FAKE_IDS.citas].settings.binaryMode;
    const saved = [];
    const { api, calls } = fakeN8n(store);
    const result = await adoptWorkflowCopy({
        api, environment: staging, production, config: completeConfig, versioned, key: "citas", copyId, root,
        saveConfig: (value) => saved.push(clone(value)), log: () => {},
    });
    assert.equal(result.activated, true);
    assert.equal(result.previousDeleted, true);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].workflows.citas, copyId);
    assert.equal(saved[0].workflows.reuniones, FAKE_IDS.reuniones, "los demás no cambian");
    assert.ok(!(FAKE_IDS.citas in store), "el anterior se borra");
    const adopted = store[copyId];
    assert.equal(adopted.active, true);
    assert.equal(adopted.settings.binaryMode, versioned.citas.settings.binaryMode);
    assert.ok(adopted.name.endsWith(SUFFIX));
    assert.deepEqual(webhookNodes(adopted.nodes).map((node) => `/webhook/${node.parameters.path}`), [BOT_WEBHOOK_PATHS.staging.appointments]);
    assert.equal(canonical(adopted.nodes), canonical(previous.nodes), "los mismos nodos que arma la variante");
    const at = (call) => calls.indexOf(call);
    assert.ok(at(`POST /workflows/${FAKE_IDS.citas}/deactivate`) < at(`PUT /workflows/${copyId}`));
    assert.ok(at(`PUT /workflows/${copyId}`) < at(`POST /workflows/${copyId}/activate`));
    assert.ok(at(`POST /workflows/${copyId}/activate`) < at(`DELETE /workflows/${FAKE_IDS.citas}`));
});

test("--adoptar: si el PUT falla, el anterior vuelve a quedar activo y no se anota ni se borra nada", async () => {
    const copyId = "copyCitas0000002";
    const store = {
        [FAKE_IDS.citas]: { ...toEnvironment(versioned.citas, variant, "citas"), id: FAKE_IDS.citas, active: true },
        [copyId]: { ...clone(versioned.citas), id: copyId, active: false },
    };
    const saved = [];
    const { api, calls } = fakeN8n(store, { failPut: true });
    await assert.rejects(adoptWorkflowCopy({
        api, environment: staging, production, config: completeConfig, versioned, key: "citas", copyId, root,
        saveConfig: (value) => saved.push(value), log: () => {},
    }), /HTTP 500/);
    assert.equal(store[FAKE_IDS.citas].active, true);
    assert.equal(store[copyId].active, false);
    assert.equal(saved.length, 0);
    assert.ok(!calls.some((call) => call.startsWith("DELETE")));
});

test("--adoptar: rechaza un flujo de producción, una copia activa o sin binaryMode, y producción", async () => {
    const adopt = (store, overrides = {}) => adoptWorkflowCopy({
        api: fakeN8n(store).api, environment: staging, production, config: completeConfig, versioned, key: "citas", root,
        saveConfig: () => {}, log: () => {}, copyId: "copyCitas0000003", ...overrides,
    });
    const copy = (extra) => ({ copyCitas0000003: { ...clone(versioned.citas), id: "copyCitas0000003", active: false, ...extra } });
    await assert.rejects(adopt(copy(), { copyId: versioned.citas.id }), /flujo de producción/);
    await assert.rejects(adopt(copy({ active: true })), /está activa/);
    await assert.rejects(adopt(copy({ settings: { executionOrder: "v1" } })), /binaryMode/);
    await assert.rejects(adopt(copy(), { copyId: FAKE_IDS.citas }), /ya es/);
    await assert.rejects(adopt(copy(), { key: "otro" }), /Flujo desconocido/);
    await assert.rejects(adopt(copy(), { environment: production }), /solo para pruebas/);
});

test("--adoptar=clave:id, separados por coma; una clave repetida o sin id no sirve", () => {
    assert.deepEqual(parseAdoptions(["--env=pruebas", "--adoptar=citas:abc,reuniones:def"]),
        [{ key: "citas", copyId: "abc" }, { key: "reuniones", copyId: "def" }]);
    assert.deepEqual(parseAdoptions(["--env=pruebas"]), []);
    assert.throws(() => parseAdoptions(["--adoptar=citas"]), /clave:id/);
    assert.throws(() => parseAdoptions(["--adoptar=citas:a,citas:b"]), /una sola vez/);
});

test("writablePayload: lo que la API pública acepta", () => {
    const payload = writablePayload(versioned.citas);
    assert.deepEqual(Object.keys(payload).sort(), ["connections", "name", "nodes", "settings"]);
    assert.equal(payload.settings.errorWorkflow, versioned.citas.settings.errorWorkflow);
    assert.ok(!("binaryMode" in payload.settings));
});
