/**
 * Flujos de n8n por entorno (docs/operacion/ENTORNO_DE_PRUEBAS.md §14), sobre los 4 flujos reales:
 * - la variante de pruebas no trae nada de producción fuera de las sticky notes;
 * - las sticky notes y las rutas de los webhooks no cambian;
 * - la inversa devuelve exactamente lo versionado (salvo lo que la variante quita);
 * - un parche escrito para producción da lo mismo aplicado en pruebas;
 * - sin los datos de pruebas, no arma nada a medias.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { loadEnvironment, PRODUCTION, STAGING } from "../../scripts/lib/environment.mjs";
import {
    buildVariant,
    CREATION_ORDER,
    createMissingWorkflows,
    environmentWorkflowId,
    fromEnvironment,
    N8nVariantError,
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
        for (const stagingValue of ["pruebas.simplialeads.com", "n8n-pruebas.simpliaconsulting.com"]) {
            assert.ok(!text.includes(stagingValue), `${key} ya trae ${stagingValue}: la inversa dejaría de ser exacta`);
        }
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
        if (key !== SUPPORT_KEY) assert.equal(result.settings.errorWorkflow, FAKE_IDS[SUPPORT_KEY], `${key}: errorWorkflow de pruebas`);
        for (const node of [...result.nodes, ...(result.activeVersion?.nodes ?? [])]) {
            if (node.type === STICKY_TYPE) continue;
            for (const ref of Object.values(node.credentials ?? {})) {
                assert.match(ref.id, /^stgCred/, `${key} «${node.name}» usa una credencial de pruebas`);
            }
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

test("las sticky notes y los webhooks quedan exactamente iguales", () => {
    for (const [key, workflow] of Object.entries(versioned)) {
        const result = toEnvironment(workflow, variant, key);
        assert.equal(stickies(result.nodes), stickies(workflow.nodes), `${key}: sticky notes`);
        assert.equal(stickies(result.activeVersion?.nodes), stickies(workflow.activeVersion?.nodes), `${key}: sticky notes de la versión activa`);
        const hooks = (nodes) => canonical(nodes.filter((node) => /webhook/i.test(node.type))
            .map((node) => ({ name: node.name, path: node.parameters?.path, webhookId: node.webhookId })));
        assert.equal(hooks(result.nodes), hooks(workflow.nodes), `${key}: rutas de webhook`);
    }
});

test("Soporte Técnico de pruebas solo registra: sin correo, sin WhatsApp y sin los destinatarios de producción", () => {
    const result = toEnvironment(versioned[SUPPORT_KEY], variant, SUPPORT_KEY);
    const types = result.nodes.map((node) => node.type);
    assert.ok(!types.includes("n8n-nodes-base.gmail") && !types.includes("n8n-nodes-base.whatsApp"));
    assert.ok(result.nodes.some((node) => node.name === "Log Error"), "el registro sigue");
    const text = JSON.stringify(result.nodes.filter((node) => node.type !== STICKY_TYPE));
    assert.ok(!/@simpliaconsulting\.com|\+593/.test(text), "sin el correo ni el teléfono del dueño");
    for (const links of Object.values(result.connections).flatMap((byType) => Object.values(byType)).flat(2)) {
        assert.ok(result.nodes.some((node) => node.name === links.node), `conexión a un nodo quitado: ${links.node}`);
    }
    for (const name of realConfig.dropNodes[SUPPORT_KEY]) {
        assert.ok(versioned[SUPPORT_KEY].nodes.some((node) => node.name === name), `«${name}» existe en lo versionado`);
    }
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

    // Las imágenes de marca (/brand/) pueden seguir saliendo del host viejo: son públicas.
    const brand = clone(stagingCitas);
    brand.nodes.find((node) => node.type === "n8n-nodes-base.code").parameters.jsCode += "\n// https://leads.simpliaconsulting.com/brand/x.png";
    assert.deepEqual(productionLeftovers(brand, variant), []);
    const deepLink = clone(stagingCitas);
    deepLink.nodes.find((node) => node.type === "n8n-nodes-base.code").parameters.jsCode += "\n// https://leads.simpliaconsulting.com/?tab=chats";
    assert.equal(productionLeftovers(deepLink, variant).length, 1);
});

test("sin los datos de pruebas (hoy) no arma nada a medias y dice qué falta", () => {
    const today = buildVariant({ environment: realStaging, production, config: realConfig, versioned, root });
    assert.throws(() => toEnvironment(versioned.citas, today, "citas"), (error) => {
        assert.ok(error instanceof N8nVariantError);
        assert.match(error.message, /VITE_SUPABASE_URL en \.env\.staging/);
        assert.match(error.message, /credencial postgres «Simplia Leads SaaS Pruebas»/);
        assert.match(error.message, /flujo «soporte-tecnico»/);
        assert.ok(!/flujo «citas»/.test(error.message), "su propio id lo pone n8n al crearlo");
        return true;
    });
    assert.throws(() => environmentWorkflowId(today, "citas"), /n8n\/environments\/pruebas\.json/);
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
    for (const entry of realConfig.credentials) assert.ok(!/production|producci/i.test(entry.name), entry.name);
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
    const api = async (method, route, body) => {
        calls.push({ method, route, body });
        if (method === "GET") return { data: [] };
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

    await assert.rejects(createMissingWorkflows({
        api: async (method) => (method === "GET" ? { data: [{ id: "x", name: versioned[SUPPORT_KEY].name }] } : { id: "y" }),
        environment: staging, production, config, versioned, root, saveConfig: () => {}, log: () => {},
    }), /Ya hay un flujo/);
    await assert.rejects(createMissingWorkflows({
        api, environment: production, production, config, versioned, root, saveConfig: () => {}, log: () => {},
    }), /solo para pruebas/);
});

test("writablePayload: lo que la API pública acepta", () => {
    const payload = writablePayload(versioned.citas);
    assert.deepEqual(Object.keys(payload).sort(), ["connections", "name", "nodes", "settings"]);
    assert.equal(payload.settings.errorWorkflow, versioned.citas.settings.errorWorkflow);
    assert.ok(!("binaryMode" in payload.settings));
});
