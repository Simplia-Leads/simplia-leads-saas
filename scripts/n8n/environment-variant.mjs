// Los flujos de n8n de otro entorno, armados desde los versionados en n8n/workflows/ (que tienen la
// forma de producción). Detalle: docs/operacion/ENTORNO_DE_PRUEBAS.md §14.
//
// toEnvironment(flujo, variante, clave)   producción → entorno
// fromEnvironment(flujo, variante, clave) entorno → producción (la inversa)
//
// Los dos entornos comparten el mismo n8n (n8n-padre; decisión del dueño, 2026-12-10). Los flujos de pruebas
// son copias de los de producción, en su propia carpeta, y se distinguen por:
//   - el nombre, con el sufijo `nameSuffix` (« - Entorno Pruebas»). Los avisos de Soporte Técnico muestran el
//     nombre del flujo que falló, así que un aviso de pruebas se reconoce solo;
//   - las rutas de los webhooks (`webhookPaths`): n8n no activa dos flujos en la misma ruta. Son las mismas que
//     BOT_WEBHOOK_PATHS.staging de supabase/functions/_shared/n8n-bot-webhook.ts;
//   - las credenciales de la base (Postgres, Supabase y el secreto de cobros apuntan al proyecto de pruebas).
//     Redis, Gmail y WhatsApp se comparten (`shared: true`): las llaves de Redis empiezan por el project_id, y
//     cada negocio vive en un solo entorno a la vez;
//   - la URL de Supabase y la de la app, y los ids de los flujos (settings.errorWorkflow).
// También se quitan pinData y el historial de publicación (activeVersion.workflowPublishHistory), y los nodos
// de `dropNodes`, si el mapa los pide.
// Qué no cambia: las sticky notes (nunca se tocan), la dirección de n8n (es la misma) y las imágenes de marca
// de los correos (/brand/, archivos públicos sin datos).
//
// La inversa es exacta salvo lo que se quita: con ella un parche escrito contra la forma de producción
// se aplica igual en pruebas (n8n_guarded_deploy.mjs --env=pruebas).
//
// Uso:
//   node scripts/n8n/environment-variant.mjs --env=pruebas            qué cambiaría y qué falta (sin red)
//   node scripts/n8n/environment-variant.mjs --env=pruebas --crear    crea en n8n-padre los flujos de pruebas
//                                                                      que falten (desactivados) y anota sus ids
//   node scripts/n8n/environment-variant.mjs --env=pruebas --adoptar=citas:<id>[,reuniones:<id>]
//        pone la variante sobre una copia hecha con «Duplicate» en la interfaz de n8n (trae binaryMode, que la API
//        pública descarta al crear), la deja en lugar del flujo de pruebas anterior y borra el anterior
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
    loadEnvironment,
    PRODUCTION,
    productionAddressPattern,
    REPO_ROOT,
    resolveScriptEnvironment,
} from "../lib/environment.mjs";

export const STICKY_TYPE = "n8n-nodes-base.stickyNote";
const WEBHOOK_TYPE = "n8n-nodes-base.webhook";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const SUPPORT_KEY = "soporte-tecnico";
export const WORKFLOW_KEYS = Object.freeze(["citas", "reuniones", "campanas", SUPPORT_KEY]);
// En un n8n vacío, Soporte Técnico va primero: los demás lo nombran en settings.errorWorkflow.
export const CREATION_ORDER = Object.freeze([SUPPORT_KEY, "campanas", "citas", "reuniones"]);
export const VERSIONED_DIR = "n8n/workflows";
export const ENVIRONMENTS_DIR = "n8n/environments";
// Las imágenes de marca de los correos pueden seguir saliendo de producción: son públicas y no llevan datos.
const SHARED_ASSET_PREFIX = "/brand/";

export class N8nVariantError extends Error {
    constructor(message) {
        super(message);
        this.name = "N8nVariantError";
    }
}

const clone = (value) => JSON.parse(JSON.stringify(value));
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, (char) => `\\${char}`);
const isSticky = (node) => node?.type === STICKY_TYPE;
// Un valor se reemplaza entero: «https://app.ejemplo.com» nunca dentro de «https://app.ejemplo.company».
const tokenPattern = (value) => new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(value)}(?![A-Za-z0-9-]|\\.[A-Za-z0-9])`, "g");
const matches = (pattern, text) => {
    pattern.lastIndex = 0;
    return pattern.test(text);
};

export const readVersionedWorkflow = (key, root = REPO_ROOT) =>
    JSON.parse(readFileSync(path.join(root, VERSIONED_DIR, `${key}.json`), "utf8"));
export const readVersionedWorkflows = (root = REPO_ROOT) =>
    Object.fromEntries(WORKFLOW_KEYS.map((key) => [key, readVersionedWorkflow(key, root)]));
export const environmentConfigFile = (name) => `${ENVIRONMENTS_DIR}/${name}.json`;
export const readEnvironmentConfig = (name, root = REPO_ROOT) =>
    JSON.parse(readFileSync(path.join(root, environmentConfigFile(name)), "utf8"));
export const writeEnvironmentConfig = (name, config, root = REPO_ROOT) =>
    writeFileSync(path.join(root, environmentConfigFile(name)), `${JSON.stringify(config, null, 2)}\n`, "utf8");

/** Credenciales que usan los flujos versionados: id de producción → { type, id, name }. */
const productionCredentialRefs = (versioned) => {
    const refs = new Map();
    for (const workflow of Object.values(versioned)) {
        for (const node of [...(workflow.nodes ?? []), ...(workflow.activeVersion?.nodes ?? [])]) {
            for (const [type, ref] of Object.entries(node.credentials ?? {})) {
                if (ref?.id) refs.set(ref.id, { type, id: ref.id, name: ref.name });
            }
        }
    }
    return refs;
};

/**
 * La variante de `environment`. En producción es la identidad. `production` es el entorno de producción
 * (de donde salen las direcciones a reemplazar), `config` el mapa de n8n/environments/<entorno>.json y
 * `versioned` los flujos de n8n/workflows/.
 */
export const buildVariant = ({ environment, production, config, versioned, root = REPO_ROOT }) => {
    const productionIds = Object.fromEntries(WORKFLOW_KEYS.map((key) => [key, versioned[key]?.id ?? null]));
    if (environment.isProduction) {
        return Object.freeze({ name: PRODUCTION, identity: true, productionIds, workflowIds: productionIds, dropNodes: {} });
    }
    const configFile = environmentConfigFile(environment.name);
    const credentialRefs = productionCredentialRefs(versioned);
    const workflowIds = Object.fromEntries(WORKFLOW_KEYS.map((key) => [key, config?.workflows?.[key] || null]));
    // Una credencial compartida usa la misma de producción: su id en el entorno es el de producción.
    const entries = (config?.credentials ?? []).map((entry) => ({
        ...entry,
        shared: entry.shared === true,
        id: entry.shared === true ? entry.productionId : (entry.id || null),
        name: entry.shared === true ? (credentialRefs.get(entry.productionId)?.name ?? entry.name) : entry.name,
    }));
    // El mismo n8n en los dos entornos: su dirección no se reemplaza ni cuenta como resto de producción.
    const sharedN8nHost = environment.n8nBaseUrl && environment.n8nBaseUrl === production.n8nBaseUrl
        ? new URL(environment.n8nBaseUrl).hostname.toLowerCase()
        : null;
    const nameSuffix = typeof config?.nameSuffix === "string" ? config.nameSuffix : "";
    const webhookPaths = Object.entries(config?.webhookPaths ?? {});

    const problems = [];
    for (const key of WORKFLOW_KEYS) {
        if (workflowIds[key] && Object.values(productionIds).includes(workflowIds[key])) {
            problems.push(`El id de «${key}» en ${configFile} es un id de producción.`);
        }
    }
    const seen = new Set();
    for (const entry of entries) {
        if (!entry.id) continue;
        if (entry.shared) {
            if (!credentialRefs.has(entry.productionId)) {
                problems.push(`La credencial compartida ${entry.type} (${entry.productionId}) de ${configFile} no la usa ningún flujo.`);
            }
        } else if (credentialRefs.has(entry.id)) {
            problems.push(`La credencial «${entry.name}» de ${configFile} trae un id de producción.`);
        }
        if (seen.has(entry.id)) problems.push(`El id de credencial ${entry.id} se repite en ${configFile}.`);
        seen.add(entry.id);
    }
    if (sharedN8nHost && !nameSuffix.trim()) {
        problems.push(`Con el mismo n8n que producción, ${configFile} necesita nameSuffix: si no, los flujos se llamarían igual.`);
    }
    if (sharedN8nHost) {
        // Toda ruta de webhook de producción necesita la suya: dos flujos activos no comparten ruta.
        for (const [key, workflow] of Object.entries(versioned)) {
            for (const node of workflow?.nodes ?? []) {
                if (node.type !== WEBHOOK_TYPE || !node.parameters?.path) continue;
                if (!(config?.webhookPaths ?? {})[node.parameters.path]) {
                    problems.push(`El webhook «${node.name}» de «${key}» (${node.parameters.path}) no tiene ruta de ${environment.label} en webhookPaths de ${configFile}.`);
                }
            }
        }
    }
    const targets = new Set();
    for (const [from, to] of webhookPaths) {
        if (!UUID.test(from) || !UUID.test(to)) problems.push(`webhookPaths de ${configFile}: «${from}» → «${to}» no son rutas válidas.`);
        if (from === to || targets.has(to)) problems.push(`webhookPaths de ${configFile}: la ruta ${to} se repite o es la de producción.`);
        targets.add(to);
    }
    const pattern = productionAddressPattern(root);
    for (const [what, value] of [["app", environment.appBaseUrl], ["n8n", sharedN8nHost ? "" : environment.n8nBaseUrl], ["Supabase", environment.supabaseUrl]]) {
        if (value && matches(new RegExp(pattern.source, "gi"), value)) problems.push(`La dirección de ${what} de ${environment.label} es de producción.`);
    }
    if (problems.length) throw new N8nVariantError(problems.join("\n"));

    const pairs = [
        {
            what: "Supabase",
            from: production.supabaseUrl,
            to: environment.supabaseUrl,
            missing: `Falta la URL de Supabase de ${environment.label}: VITE_SUPABASE_URL en .env.staging (Fase 3).`,
        },
        { what: "app", from: production.appBaseUrl, to: environment.appBaseUrl, missing: "" },
        ...(sharedN8nHost ? [] : [{ what: "n8n", from: production.n8nBaseUrl, to: environment.n8nBaseUrl, missing: "" }]),
        ...webhookPaths.map(([from, to]) => ({ what: "ruta de webhook", from, to, missing: "" })),
        ...WORKFLOW_KEYS.map((key) => ({
            what: `flujo ${key}`,
            from: productionIds[key],
            to: workflowIds[key],
            missing: `Falta el id del flujo «${key}» de ${environment.label} en ${configFile} (se anota al crearlo con --crear).`,
        })),
    ].filter((pair) => pair.from).map((pair) => ({
        ...pair,
        fromPattern: tokenPattern(pair.from),
        toPattern: pair.to ? tokenPattern(pair.to) : null,
    }));

    return Object.freeze({
        name: environment.name,
        label: environment.label,
        identity: false,
        configFile,
        productionIds,
        workflowIds,
        pairs,
        nameSuffix,
        sharedN8nHost,
        productionWebhookPaths: webhookPaths.map(([from]) => from),
        credentialsByProductionId: new Map(entries.map((entry) => [entry.productionId, entry])),
        credentialsById: new Map(entries.filter((entry) => entry.id).map((entry) => [entry.id, entry])),
        sharedCredentialIds: new Set(entries.filter((entry) => entry.shared).map((entry) => entry.id)),
        credentialRefs,
        dropNodes: config?.dropNodes ?? {},
        productionPattern: new RegExp(pattern.source, "gi"),
    });
};

/** La variante del entorno de un script: lee n8n/workflows/ y n8n/environments/<entorno>.json. */
export const loadVariant = (environment, { root = REPO_ROOT } = {}) => buildVariant({
    environment,
    production: environment.isProduction ? environment : loadEnvironment(PRODUCTION, { root }),
    config: environment.isProduction ? null : readEnvironmentConfig(environment.name, root),
    versioned: readVersionedWorkflows(root),
    root,
});

/** Id del flujo `key` en el entorno de la variante; lanza si todavía no existe allí. */
export const environmentWorkflowId = (variant, key) => {
    const id = variant.workflowIds[key];
    if (!id) {
        throw new N8nVariantError(
            `Falta el id del flujo «${key}» de ${variant.label} en ${variant.configFile} (se anota al crearlo con --crear).`,
        );
    }
    return id;
};

// --- recorrido --------------------------------------------------------------------------------------

const mapDeep = (value, mapString) => {
    if (Array.isArray(value)) return value.map((item) => mapDeep(item, mapString));
    if (value && typeof value === "object") {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapDeep(item, mapString)]));
    }
    return typeof value === "string" ? mapString(value) : value;
};

const mapNode = (node, ops) => {
    if (isSticky(node)) return clone(node);
    const out = {};
    for (const [key, value] of Object.entries(node)) {
        out[key] = key === "credentials" ? ops.mapCredentials(value ?? {}) : mapDeep(value, ops.mapString);
    }
    return out;
};

const dropFromConnections = (connections, dropped) => {
    if (!connections || !dropped.size) return connections;
    return Object.fromEntries(Object.entries(connections)
        .filter(([source]) => !dropped.has(source))
        .map(([source, byType]) => [source, Object.fromEntries(Object.entries(byType ?? {}).map(([type, outputs]) => [
            type,
            (outputs ?? []).map((links) => (Array.isArray(links) ? links.filter((link) => !dropped.has(link?.node)) : links)),
        ]))]));
};

const mapWorkflow = (workflow, ops) => {
    const dropped = ops.dropped ?? new Set();
    const mapNodes = (nodes) => (nodes ?? []).filter((node) => !dropped.has(node.name)).map((node) => mapNode(node, ops));
    const mapConnections = (connections) => mapDeep(dropFromConnections(connections, dropped), ops.mapString);
    const out = {};
    for (const [key, value] of Object.entries(workflow)) {
        if (key === "pinData") {
            if (ops.keepPinData) out.pinData = clone(value);
        } else if (key === "nodes") {
            out.nodes = mapNodes(value);
        } else if (key === "connections") {
            out.connections = mapConnections(value);
        } else if (key === "activeVersion" && value && typeof value === "object") {
            out.activeVersion = {};
            for (const [inner, item] of Object.entries(value)) {
                out.activeVersion[inner] = inner === "nodes" ? mapNodes(item)
                    : inner === "connections" ? mapConnections(item)
                        : mapDeep(item, ops.mapString);
            }
        } else {
            out[key] = mapDeep(value, ops.mapString);
        }
    }
    return out;
};

/** Visita cada texto que no sea de una sticky note, con dónde está. Las credenciales van aparte. */
const forEachContent = (workflow, visitString, visitCredential = () => {}) => {
    const visitDeep = (value, where) => {
        if (Array.isArray(value)) value.forEach((item) => visitDeep(item, where));
        else if (value && typeof value === "object") Object.values(value).forEach((item) => visitDeep(item, where));
        else if (typeof value === "string") visitString(value, where);
    };
    const visitNodes = (nodes, prefix) => (nodes ?? []).forEach((node) => {
        if (isSticky(node)) return;
        const where = `${prefix}nodo «${node.name}»`;
        for (const [key, value] of Object.entries(node)) {
            if (key === "credentials") {
                for (const [type, ref] of Object.entries(value ?? {})) visitCredential(type, ref, where);
            } else {
                visitDeep(value, where);
            }
        }
    });
    for (const [key, value] of Object.entries(workflow)) {
        if (key === "pinData") continue;
        if (key === "nodes") visitNodes(value, "");
        else if (key === "activeVersion" && value && typeof value === "object") {
            for (const [inner, item] of Object.entries(value)) {
                if (inner === "nodes") visitNodes(item, "versión activa, ");
                else visitDeep(item, `activeVersion.${inner}`);
            }
        } else visitDeep(value, key);
    }
};

const fail = (title, problems) => {
    throw new N8nVariantError(`${title}\n${[...problems].map((problem) => `  - ${problem}`).join("\n")}`);
};

// --- transformaciones -------------------------------------------------------------------------------

/**
 * El flujo `key` (forma de producción) armado para el entorno de la variante. Si se pasa `stats`, cuenta
 * cuántos textos cambió cada par.
 */
export const toEnvironment = (workflow, variant, key, { stats } = {}) => {
    if (variant.identity) return clone(workflow);
    const problems = new Set();

    // Lo que ya trae valores del entorno no es de producción: armarlo dos veces rompería la inversa.
    forEachContent(workflow, (text, where) => {
        for (const pair of variant.pairs) {
            if (pair.toPattern && matches(pair.toPattern, text)) problems.add(`${where} ya trae ${pair.what} de ${variant.label}.`);
        }
    }, (type, ref, where) => {
        if (variant.credentialsById.has(ref?.id) && !variant.sharedCredentialIds.has(ref?.id)) {
            problems.add(`${where} ya usa una credencial de ${variant.label}.`);
        }
    });
    if (variant.nameSuffix && String(workflow.name ?? "").endsWith(variant.nameSuffix)) {
        problems.add(`el nombre ya lleva «${variant.nameSuffix.trim()}».`);
    }
    if (problems.size) fail(`«${key}» no tiene la forma de producción:`, problems);

    const source = clone(workflow);
    // Quién activó el flujo y cuándo, en el n8n de producción: en otro n8n no significa nada.
    if (source.activeVersion) delete source.activeVersion.workflowPublishHistory;
    if (!variant.workflowIds[key]) {
        // Todavía no existe en el entorno: el id lo pondrá n8n al crearlo.
        delete source.id;
        if (source.activeVersion) delete source.activeVersion.workflowId;
    }
    const mapString = (text) => {
        let result = text;
        for (const pair of variant.pairs) {
            if (!matches(pair.fromPattern, result)) continue;
            if (!pair.to) {
                problems.add(pair.missing);
                continue;
            }
            if (stats) stats[pair.what] = (stats[pair.what] ?? 0) + 1;
            result = result.replace(pair.fromPattern, () => pair.to);
        }
        return result;
    };
    const mapCredentials = (credentials) => Object.fromEntries(Object.entries(credentials).map(([type, ref]) => {
        const entry = variant.credentialsByProductionId.get(ref?.id);
        if (!entry || entry.type !== type) {
            problems.add(`La credencial ${type} «${ref?.name}» no está en ${variant.configFile}.`);
            return [type, ref];
        }
        if (!entry.id) {
            problems.add(`Falta el id de ${variant.label} de la credencial ${type} «${entry.name}» en ${variant.configFile}.`);
            return [type, ref];
        }
        if (stats) stats.credenciales = (stats.credenciales ?? 0) + 1;
        return [type, { id: entry.id, name: entry.name }];
    }));

    const result = mapWorkflow(source, {
        mapString,
        mapCredentials,
        dropped: new Set(variant.dropNodes[key] ?? []),
        keepPinData: false,
    });
    if (problems.size) fail(`No se puede armar «${key}» de ${variant.label}:`, problems);
    if (variant.nameSuffix) result.name = `${result.name}${variant.nameSuffix}`;
    return result;
};

/**
 * La inversa: el flujo `key` del entorno, con la forma de producción. No recupera pinData ni los nodos
 * que la variante quita. Lanza si lo vivo trae algo de producción o una credencial que no está en el mapa.
 */
export const fromEnvironment = (workflow, variant, key) => {
    if (variant.identity) return clone(workflow);
    const leftovers = productionLeftovers(workflow, variant);
    if (leftovers.length) fail(`«${key}» de ${variant.label} trae cosas de producción:`, leftovers);

    const problems = new Set();
    const mapString = (text) => {
        let result = text;
        for (const pair of variant.pairs) {
            if (pair.toPattern && matches(pair.toPattern, result)) result = result.replace(pair.toPattern, () => pair.from);
        }
        return result;
    };
    const mapCredentials = (credentials) => Object.fromEntries(Object.entries(credentials).map(([type, ref]) => {
        const entry = variant.credentialsById.get(ref?.id);
        const original = entry ? variant.credentialRefs.get(entry.productionId) : null;
        if (!entry || entry.type !== type || !original) {
            problems.add(`La credencial ${type} «${ref?.name}» (${ref?.id}) no está en ${variant.configFile}.`);
            return [type, ref];
        }
        return [type, { id: original.id, name: original.name }];
    }));
    const result = mapWorkflow(workflow, { mapString, mapCredentials, keepPinData: true });
    if (variant.nameSuffix && typeof result.name === "string") {
        if (result.name.endsWith(variant.nameSuffix)) result.name = result.name.slice(0, -variant.nameSuffix.length);
        else problems.add(`el nombre «${result.name}» no lleva «${variant.nameSuffix.trim()}»: ¿es un flujo de producción?`);
    }
    if (problems.size) fail(`No se puede leer «${key}» de ${variant.label} con la forma de producción:`, problems);
    return result;
};

/**
 * Lo que un flujo de un entorno que no es producción trae de producción, fuera de las sticky notes:
 * direcciones (salvo imágenes /brand/), ids de flujos y credenciales. En producción, nada.
 */
export const productionLeftovers = (workflow, variant) => {
    if (variant.identity) return [];
    const found = new Set();
    const productionIds = Object.values(variant.productionIds).filter(Boolean).map(tokenPattern);
    const productionPaths = (variant.productionWebhookPaths ?? []).map(tokenPattern);
    forEachContent(workflow, (text, where) => {
        variant.productionPattern.lastIndex = 0;
        for (const match of text.matchAll(variant.productionPattern)) {
            const rest = text.slice(match.index + match[0].length);
            if (rest.startsWith(SHARED_ASSET_PREFIX)) continue;
            if (variant.sharedN8nHost && match[0].toLowerCase() === variant.sharedN8nHost) continue;
            found.add(`${where}: ${match[0]}`);
        }
        if (productionIds.some((pattern) => matches(pattern, text))) found.add(`${where}: id de un flujo de producción`);
        if (productionPaths.some((pattern) => matches(pattern, text))) found.add(`${where}: ruta de webhook de producción`);
    }, (type, ref, where) => {
        if (variant.credentialRefs.has(ref?.id) && !variant.sharedCredentialIds?.has(ref?.id)) {
            found.add(`${where}: credencial ${type} de producción «${ref?.name}»`);
        }
    });
    if (variant.nameSuffix && typeof workflow.name === "string" && !workflow.name.endsWith(variant.nameSuffix)) {
        found.add(`nombre «${workflow.name}» sin «${variant.nameSuffix.trim()}»`);
    }
    return [...found].sort();
};

// --- crear los flujos en un n8n vacío ---------------------------------------------------------------

/** Lo que acepta la API pública al crear o reemplazar: un PUT con binaryMode/availableInMCP da 400. */
export const writablePayload = (workflow) => {
    const settings = { ...(workflow.settings ?? {}) };
    delete settings.binaryMode;
    delete settings.availableInMCP;
    return { name: workflow.name, nodes: workflow.nodes, connections: workflow.connections, settings };
};

/**
 * Crea en el n8n del entorno los flujos que su mapa todavía no tiene, en CREATION_ORDER y desactivados.
 * Anota cada id apenas se crea (`saveConfig`), así una falla a mitad no deja flujos sin anotar.
 * `api(method, route, body)` habla con la API pública de ese n8n.
 */
export const createMissingWorkflows = async ({ api, environment, production, config, versioned, root = REPO_ROOT, saveConfig, log = console.log }) => {
    if (environment.isProduction) throw new N8nVariantError("--crear es solo para pruebas: producción ya tiene sus flujos.");
    let current = clone(config);
    // El n8n compartido tiene los flujos de otros productos: se leen todas las páginas, no solo la primera.
    const existing = [];
    let cursor = "";
    do {
        const page = await api("GET", `/workflows?limit=250${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
        existing.push(...(page?.data ?? []));
        cursor = page?.nextCursor ?? "";
    } while (cursor);
    const created = [];
    for (const key of CREATION_ORDER) {
        if (current.workflows?.[key]) {
            log(`${key}: ya está anotado (${current.workflows[key]}), no se toca.`);
            continue;
        }
        const variant = buildVariant({ environment, production, config: current, versioned, root });
        const workflow = toEnvironment(versioned[key], variant, key);
        const leftovers = productionLeftovers(workflow, variant);
        if (leftovers.length) fail(`«${key}» de ${variant.label} quedaría con cosas de producción:`, leftovers);
        const sameName = existing.find((item) => item.name === workflow.name);
        if (sameName) {
            throw new N8nVariantError(
                `Ya hay un flujo «${workflow.name}» (${sameName.id}) en ${environment.label}: anota su id en ${variant.configFile} o bórralo.`,
            );
        }
        const response = await api("POST", "/workflows", writablePayload(workflow));
        if (!response?.id) throw new N8nVariantError(`n8n no devolvió el id de «${key}».`);
        current = { ...current, workflows: { ...current.workflows, [key]: response.id } };
        saveConfig(current);
        created.push({ key, id: response.id });
        log(`${key}: creado ${response.id} (desactivado).`);
    }
    return { created, config: current };
};

/** `--adoptar=citas:<id>,reuniones:<id>` → [{ key, copyId }]. Una clave repetida o sin id se rechaza. */
export const parseAdoptions = (argv) => {
    const values = argv.filter((arg) => arg.startsWith("--adoptar=")).flatMap((arg) => arg.slice("--adoptar=".length).split(","));
    const adoptions = values.map((value) => value.trim()).filter(Boolean).map((value) => {
        const [key, copyId, ...rest] = value.split(":");
        if (!key || !copyId || rest.length) throw new N8nVariantError(`--adoptar espera clave:id, no «${value}».`);
        return { key: key.trim(), copyId: copyId.trim() };
    });
    const keys = adoptions.map((item) => item.key);
    if (new Set(keys).size !== keys.length) throw new N8nVariantError("--adoptar: cada flujo una sola vez.");
    return adoptions;
};

/**
 * Pone la variante de `key` sobre una copia hecha con «Duplicate» en la interfaz de n8n y la deja en lugar del
 * flujo de pruebas anterior.
 *
 * Existe porque la API pública descarta settings.binaryMode al crear (POST), y un PUT lo conserva: la copia de un
 * flujo de producción ya trae su binaryMode, y el PUT solo cambia nombre, nodos, conexiones y el resto de settings.
 *
 * Orden, para que la ruta de pruebas nunca tenga dos flujos activos (n8n no lo permite) y no quede sin ninguno si
 * algo falla: comprobar la copia → apagar el anterior → PUT → comprobar → prender la copia (si el anterior estaba
 * prendido) → anotar el id → borrar el anterior. Si algo falla antes de anotar, vuelve a prender el anterior.
 */
export const adoptWorkflowCopy = async ({
    api, environment, production, config, versioned, key, copyId, root = REPO_ROOT, saveConfig, log = console.log,
}) => {
    if (environment.isProduction) throw new N8nVariantError("--adoptar es solo para pruebas: producción usa sus propios flujos.");
    if (!WORKFLOW_KEYS.includes(key)) throw new N8nVariantError(`Flujo desconocido «${key}»: usa ${WORKFLOW_KEYS.join(", ")}.`);
    if (!copyId) throw new N8nVariantError(`Falta el id de la copia de «${key}».`);
    const productionIds = new Set(WORKFLOW_KEYS.map((item) => versioned[item]?.id).filter(Boolean));
    if (productionIds.has(copyId)) throw new N8nVariantError(`${copyId} es un flujo de producción: --adoptar solo reemplaza una copia.`);
    const previousId = config.workflows?.[key] ?? null;
    if (previousId === copyId) throw new N8nVariantError(`«${key}» ya es ${copyId}: nada que adoptar.`);

    const copy = await api("GET", `/workflows/${copyId}`);
    if (!copy?.id) throw new N8nVariantError(`No existe el flujo ${copyId}.`);
    if (copy.active) throw new N8nVariantError(`La copia ${copyId} está activa: tiene que estar apagada.`);
    if (copy.isArchived) throw new N8nVariantError(`La copia ${copyId} está archivada.`);
    const expectedMode = versioned[key].settings?.binaryMode ?? null;
    const copyMode = copy.settings?.binaryMode ?? null;
    if (copyMode !== expectedMode) {
        throw new N8nVariantError(
            `La copia ${copyId} tiene binaryMode «${copyMode ?? "ninguno"}» y «${key}» necesita «${expectedMode ?? "ninguno"}»: duplica en n8n el flujo de producción.`,
        );
    }

    const variant = buildVariant({ environment, production, config, versioned, root });
    const workflow = toEnvironment(versioned[key], variant, key);
    const leftovers = productionLeftovers(workflow, variant);
    if (leftovers.length) fail(`«${key}» de ${variant.label} quedaría con cosas de producción:`, leftovers);

    const previous = previousId ? await api("GET", `/workflows/${previousId}`) : null;
    const wasActive = Boolean(previous?.active);
    if (wasActive) {
        await api("POST", `/workflows/${previousId}/deactivate`);
        log(`${key}: apagado el anterior ${previousId}.`);
    }
    try {
        await api("PUT", `/workflows/${copyId}`, writablePayload(workflow));
        const after = await api("GET", `/workflows/${copyId}`);
        const problems = [];
        if (after?.name !== workflow.name) problems.push(`nombre «${after?.name}»`);
        if ((after?.settings?.binaryMode ?? null) !== expectedMode) problems.push(`binaryMode «${after?.settings?.binaryMode ?? "ninguno"}»`);
        if ((after?.nodes?.length ?? 0) !== workflow.nodes.length) problems.push(`${after?.nodes?.length ?? 0} nodos en vez de ${workflow.nodes.length}`);
        if (problems.length) fail(`La copia ${copyId} no quedó como «${key}» de ${variant.label}:`, problems);
        if (wasActive) await api("POST", `/workflows/${copyId}/activate`);
    } catch (error) {
        if (wasActive) {
            await api("POST", `/workflows/${previousId}/activate`)
                .then(() => log(`${key}: vuelto a prender el anterior ${previousId}.`))
                .catch((reactivateError) => log(`${key}: NO se pudo volver a prender ${previousId}: ${reactivateError.message}`));
        }
        throw error;
    }
    const next = { ...config, workflows: { ...config.workflows, [key]: copyId } };
    saveConfig(next);
    log(`${key}: ${copyId} adoptado${wasActive ? " y activo" : ""}, binaryMode «${expectedMode ?? "ninguno"}».`);

    let previousDeleted = false;
    if (previousId) {
        try {
            await api("DELETE", `/workflows/${previousId}`);
            previousDeleted = true;
            log(`${key}: borrado el anterior ${previousId}.`);
        } catch (error) {
            log(`${key}: no se pudo borrar el anterior ${previousId} (${error.message}): queda apagado, bórralo en n8n.`);
        }
    }
    return { key, copyId, previousId, activated: wasActive, previousDeleted, config: next };
};

// --- uso por consola --------------------------------------------------------------------------------

const main = async () => {
    const argv = process.argv.slice(2);
    const create = argv.includes("--crear");
    const adoptions = parseAdoptions(argv);
    if (create && adoptions.length) throw new N8nVariantError("--crear y --adoptar van por separado.");
    const environment = resolveScriptEnvironment({ argv, writes: create || adoptions.length > 0 });
    if (environment.isProduction) {
        console.log("Producción es la forma versionada: no hay variante que armar.");
        return;
    }
    const versioned = readVersionedWorkflows();
    const config = readEnvironmentConfig(environment.name);
    const production = loadEnvironment(PRODUCTION);

    if (!create && !adoptions.length) {
        let pending = 0;
        for (const key of WORKFLOW_KEYS) {
            const variant = buildVariant({ environment, production, config, versioned });
            const stats = {};
            try {
                const workflow = toEnvironment(versioned[key], variant, key, { stats });
                const leftovers = productionLeftovers(workflow, variant);
                const dropped = variant.dropNodes[key] ?? [];
                console.log(`${key}: listo. Cambios: ${JSON.stringify(stats)}${dropped.length ? `; sin ${dropped.join(", ")}` : ""}.`);
                if (leftovers.length) {
                    pending += 1;
                    console.log(`  queda de producción:\n    ${leftovers.join("\n    ")}`);
                }
            } catch (error) {
                pending += 1;
                console.log(`${key}: ${error.message}`);
            }
        }
        console.log(pending ? `\n${pending} flujo(s) todavía no se pueden armar.` : "\nLos 4 flujos se pueden armar.");
        return;
    }

    const api = async (method, route, body) => {
        const response = await fetch(`${environment.n8nBaseUrl}/api/v1${route}`, {
            method,
            headers: { "X-N8N-API-KEY": environment.n8nApiKey(), ...(body ? { "Content-Type": "application/json" } : {}) },
            ...(body ? { body: JSON.stringify(body) } : {}),
        });
        const text = await response.text();
        if (!response.ok) throw new Error(`${method} ${route}: HTTP ${response.status} ${text.slice(0, 300)}`);
        return text ? JSON.parse(text) : null;
    };
    if (adoptions.length) {
        let current = config;
        for (const { key, copyId } of adoptions) {
            const result = await adoptWorkflowCopy({
                api,
                environment,
                production,
                config: current,
                versioned,
                key,
                copyId,
                saveConfig: (next) => writeEnvironmentConfig(environment.name, next),
            });
            current = result.config;
        }
        console.log(`\nAnotados en ${environmentConfigFile(environment.name)}: commitea ese archivo. Comprueba con npm run verify:n8n -- --env=pruebas y node scripts/n8n_export_workflows.mjs --env=pruebas --check.`);
        return;
    }
    const { created } = await createMissingWorkflows({
        api,
        environment,
        production,
        config,
        versioned,
        saveConfig: (next) => writeEnvironmentConfig(environment.name, next),
    });
    console.log(created.length
        ? `\nAnotados en ${environmentConfigFile(environment.name)}: commitea ese archivo. En n8n, comprueba que quedaron en la carpeta «${config.folder?.name ?? "de pruebas"}» y, si no, muévelos ahí (la API pública de n8n no garantiza la carpeta al crear). Activa citas y reuniones a mano; campañas queda apagada hasta verificarla. La API pública descarta settings.binaryMode al crear: citas y reuniones quedan sin «separate» (verify:n8n lo marca). Duplica en n8n cada flujo de producción y pon encima la variante con --adoptar=citas:<id>,reuniones:<id> (ENTORNO_DE_PRUEBAS.md §14.2).`
        : "\nNada que crear.");
};

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(REPO_ROOT, "scripts/n8n/environment-variant.mjs")) {
    main().catch((error) => {
        console.error(error.message);
        process.exit(1);
    });
}
