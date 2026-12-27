// Lo común de los flujos de n8n que arma un generador en vez de un parche (soporte técnico y campañas de
// seguimiento): qué cuenta como comportamiento, de dónde sale la identidad de cada nodo, qué cambia, cuándo se
// puede escribir y la comprobación después de escribir.
//
// Reglas (las mismas que scripts/n8n_guarded_deploy.mjs para citas y reuniones):
//   - no se escribe sobre algo que no se conoce: lo vivo tiene que ser lo versionado, una versión anterior de ese
//     archivo en git, o ya lo que arma el generador. Cualquier otra cosa es un cambio a mano;
//   - las sticky notes vivas se conservan tal cual, nunca se editan;
//   - la identidad de cada nodo (`id`, `webhookId`) sale de lo versionado, después de lo vivo y, en un nodo nuevo,
//     de su nombre, así producción y pruebas terminan iguales nodo por nodo;
//   - respaldo antes de escribir y relectura después.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";

import { STICKY_TYPE, writablePayload } from "./environment-variant.mjs";

// Solo el comportamiento: posiciones, ids, orden de claves y metadatos de n8n no cuentan.
export const BEHAVIOR_FIELDS = Object.freeze([
    "type", "typeVersion", "parameters", "credentials", "onError", "alwaysOutputData",
    "retryOnFail", "maxTries", "waitBetweenTries", "executeOnce", "disabled",
]);

// `id` y `webhookId` son la identidad del nodo en n8n, no su comportamiento: n8n los pone al azar (el `webhookId`,
// al guardar un nodo de correo o WhatsApp que no lo trae). Con identidades distintas, `export --check` de pruebas
// daba DRIFT aunque el flujo hiciera lo mismo (2026-12-27).
export const IDENTITY_FIELDS = Object.freeze(["id", "webhookId"]);

export const sorted = (value) => Array.isArray(value) ? value.map(sorted)
    : value && typeof value === "object"
        ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]))
        : value;
const pickBehavior = (node) => Object.fromEntries(
    BEHAVIOR_FIELDS.filter((field) => node[field] !== undefined).map((field) => [field, node[field]]),
);
const byName = (a, b) => a.name.localeCompare(b.name);
const isSticky = (node) => node.type === STICKY_TYPE;

export const behavior = (workflow) => JSON.stringify(sorted({
    nodes: workflow.nodes
        .filter((node) => !isSticky(node))
        .map((node) => ({ name: node.name, ...pickBehavior(node) }))
        .sort(byName),
    connections: workflow.connections,
}));

export const stickies = (workflow) => JSON.stringify(sorted(workflow.nodes.filter(isSticky).sort(byName)));

/** El id de un nodo que no existe en ninguna parte: sale del archivo y del nombre, igual en los dos entornos. */
export const stableNodeId = (file, name) => {
    const hex = createHash("sha256").update(`${file}#${name}`).digest("hex");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};

/**
 * Lo que el generador deja vivo: `live` con los nodos y conexiones de `built`. Las sticky notes son las vivas
 * (las de `built` se ignoran) y la identidad de cada nodo sale de `reference`, después de `live` y, si el nodo es
 * nuevo, de `newId(nombre)`.
 */
export const desiredFrom = ({ live, built, reference = null, newId }) => {
    const liveByName = new Map(live.nodes.map((node) => [node.name, node]));
    const referenceByName = new Map((reference?.nodes ?? []).map((node) => [node.name, node]));
    const identity = (name) => {
        const known = [referenceByName.get(name), liveByName.get(name)];
        const webhookId = known.find((node) => node?.webhookId !== undefined)?.webhookId;
        return {
            id: known.find((node) => node?.id !== undefined)?.id ?? newId(name),
            ...(webhookId === undefined ? {} : { webhookId }),
        };
    };
    return {
        ...live,
        nodes: [
            ...live.nodes.filter(isSticky),
            ...built.nodes.filter((node) => !isSticky(node)).map((node) => ({ ...node, ...identity(node.name) })),
        ],
        connections: built.connections,
    };
};

export const planChanges = (live, desired) => {
    const liveNodes = new Map(live.nodes.map((node) => [node.name, node]));
    const desiredNodes = new Map(desired.nodes.map((node) => [node.name, node]));
    const differs = (name) =>
        JSON.stringify(sorted(pickBehavior(liveNodes.get(name)))) !== JSON.stringify(sorted(pickBehavior(desiredNodes.get(name))));
    const identityDiffers = (name) =>
        IDENTITY_FIELDS.some((field) => liveNodes.get(name)[field] !== desiredNodes.get(name)[field]);
    return {
        added: [...desiredNodes.keys()].filter((name) => !liveNodes.has(name)),
        removed: [...liveNodes.keys()].filter((name) => !desiredNodes.has(name)),
        changed: [...desiredNodes.keys()].filter((name) => liveNodes.has(name) && differs(name)),
        connectionsChanged: JSON.stringify(sorted(live.connections)) !== JSON.stringify(sorted(desired.connections)),
        identityChanged: [...desiredNodes.keys()].filter((name) => liveNodes.has(name) && identityDiffers(name)),
    };
};

export const hasChanges = (plan) => Boolean(
    plan.added.length || plan.removed.length || plan.changed.length || plan.connectionsChanged || plan.identityChanged.length,
);

const gitText = (args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "pipe"] });

/** Cada versión de `file` que estuvo en git, de la más nueva a la más vieja: `{ commit, date, workflow }`. */
export const versionedHistory = (file, git = gitText) =>
    git(["log", "--format=%H %ad", "--date=short", "--", file])
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
            const [commit, date] = line.split(" ");
            return { commit, date, workflow: JSON.parse(git(["show", `${commit}:${file}`])) };
        });

/**
 * La versión versionada que tiene exactamente el comportamiento de lo vivo, o null. `toLive` la arma para el
 * entorno (en pruebas, con la variante); una versión que no se puede armar no es la que está viva.
 */
export const matchingVersion = (live, history, toLive = (workflow) => workflow) => {
    const target = behavior(live);
    for (const version of history) {
        let candidate;
        try {
            candidate = behavior(toLive(version.workflow));
        } catch {
            continue;
        }
        if (candidate === target) return version;
    }
    return null;
};

/** Lo escrito tiene que ser lo esperado, con las mismas notas y el mismo `active` que antes. */
export const verifyWritten = (after, expected, before) => {
    if (behavior(after) !== behavior(expected)) throw new Error("Lo escrito no quedó igual a lo esperado. Revisa y usa --restore.");
    if (stickies(after) !== stickies(before)) throw new Error("Cambió una sticky note. Usa --restore.");
    if (after.active !== before.active) throw new Error("Cambió el estado active. Usa --restore.");
};

export const makeN8nClient = (environment, workflowId) => {
    const token = environment.n8nApiKey();
    const api = async (path, init = {}) => {
        const response = await fetch(`${environment.n8nBaseUrl}/api/v1${path}`, {
            ...init,
            headers: { "X-N8N-API-KEY": token, "Content-Type": "application/json", ...(init.headers || {}) },
        });
        const text = await response.text();
        if (!response.ok) throw new Error(`${init.method || "GET"} ${path} -> ${response.status}: ${text.slice(0, 500)}`);
        return text ? JSON.parse(text) : null;
    };
    // Un PUT que omite binaryMode/availableInMCP los conserva; incluirlos da 400 (writablePayload los quita).
    const put = async (workflow) => {
        await api(`/workflows/${workflowId}`, { method: "PUT", body: JSON.stringify(writablePayload(workflow)) });
        return api(`/workflows/${workflowId}`);
    };
    return { api, put };
};

export const saveBackup = async ({ workflow, prefix, label, environment }) => {
    await mkdir("scripts/.n8n_backups", { recursive: true });
    const environmentPrefix = environment.isProduction ? "" : `${environment.name}_`;
    const file = `scripts/.n8n_backups/${prefix}_${environmentPrefix}pre_${label}_${Date.now()}.json`;
    await writeFile(file, JSON.stringify(workflow, null, 2));
    return file;
};
