// Despliegue con respaldo de un parche de n8n. n8n es un flujo compartido: cada edición llega a todos
// los negocios al instante, así que un parche no se aplica sobre algo que no se conoce.
//
//   1. Lo vivo + el parche tiene que dar exactamente lo versionado en n8n/workflows/. Si no, alguien
//      cambió lo vivo a mano o el repo está viejo: se detiene sin tocar nada.
//   2. Las sticky notes no pueden cambiar.
//   3. Guarda el respaldo, aplica y vuelve a leer para comprobar que quedó igual y activo.
//
// Entornos (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): el parche se escribe siempre contra la forma de
// producción. En pruebas, lo vivo se pasa a esa forma (la inversa de scripts/n8n/environment-variant.mjs),
// se parchea, se vuelve a armar para pruebas y se compara con la variante de lo versionado. Lo que quede
// con algo de producción no se escribe.
//
// Uso:
//   node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_x.mjs                       solo compara (producción)
//   node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_x.mjs --env=pruebas         solo compara (pruebas)
//   node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_x.mjs --env=pruebas --apply aplica en pruebas
//   node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_x.mjs --env=produccion --confirmar-produccion --apply
//   node scripts/n8n_guarded_deploy.mjs --restore=scripts/.n8n_backups/x.json --env=<entorno> [...] --apply
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { resolveScriptEnvironment } from "./lib/environment.mjs";
import {
    environmentWorkflowId,
    fromEnvironment,
    loadVariant,
    productionLeftovers,
    readVersionedWorkflow,
    toEnvironment,
    writablePayload,
} from "./n8n/environment-variant.mjs";

const arg = (name) => process.argv.find((item) => item.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
const apply = process.argv.includes("--apply");
const setup = () => {
    try {
        const environment = resolveScriptEnvironment({ writes: apply });
        const variant = loadVariant(environment);
        return {
            environment,
            variant,
            token: environment.n8nApiKey(),
            targets: ["citas", "reuniones"].map((name) => ({ name, id: environmentWorkflowId(variant, name) })),
        };
    } catch (error) {
        console.error(error.message);
        process.exit(2);
    }
};
const { environment, variant, token, targets: TARGETS } = setup();
const BASE = `${environment.n8nBaseUrl}/api/v1/workflows`;
const backupPrefix = environment.isProduction ? "" : `${environment.name}_`;

const api = async (method, id, payload) => {
    const response = await fetch(`${BASE}/${id}`, {
        method,
        headers: { "X-N8N-API-KEY": token, ...(payload ? { "Content-Type": "application/json" } : {}) },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    const body = await response.text();
    if (!response.ok) throw new Error(`${method} ${id}: HTTP ${response.status} ${body.slice(0, 200)}`);
    return JSON.parse(body);
};

// Solo el comportamiento: el orden de las claves o los metadatos de n8n no cuentan como diferencia.
const sorted = (value) => Array.isArray(value) ? value.map(sorted)
    : value && typeof value === "object"
        ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]))
        : value;
export const shape = (workflow) => JSON.stringify(sorted({
    nodes: [...workflow.nodes].sort((a, b) => a.name.localeCompare(b.name)),
    connections: workflow.connections,
}));
const stickies = (workflow) => JSON.stringify(sorted(workflow.nodes
    .filter((node) => node.type === "n8n-nodes-base.stickyNote")
    .sort((a, b) => a.name.localeCompare(b.name))));

const put = async (target, workflow) => {
    // Un PUT que omite binaryMode/availableInMCP los conserva; incluirlos da 400.
    await api("PUT", target.id, writablePayload(workflow));
    return api("GET", target.id);
};
const backup = async (target, remote, label) => {
    await mkdir("scripts/.n8n_backups", { recursive: true });
    const file = join("scripts/.n8n_backups", `${target.name}_${backupPrefix}pre_${label}_${Date.now()}.json`);
    await writeFile(file, JSON.stringify(remote, null, 2));
    return file;
};
const exportHint = environment.isProduction
    ? "Corre n8n_export_workflows.mjs y commitea el resultado."
    : `Comprueba con node scripts/n8n_export_workflows.mjs --env=${environment.name} --check.`;

const restoreFile = arg("restore");
if (restoreFile) {
    const saved = JSON.parse(await readFile(restoreFile, "utf8"));
    const target = TARGETS.find((item) => item.id === saved.id);
    assert(target, `El respaldo no es de citas ni de reuniones de ${environment.label}`);
    const remote = await api("GET", target.id);
    console.log(`${target.name}: ${shape(remote) === shape(saved) ? "ya está igual al respaldo" : "difiere del respaldo"}`);
    if (apply) {
        console.log(`${target.name}: respaldo de lo actual en ${await backup(target, remote, "restore")}`);
        const verified = await put(target, saved);
        assert.equal(shape(verified), shape(saved), "lo restaurado no quedó igual al respaldo");
        assert(verified.active, "el flujo quedó inactivo");
        console.log(`${target.name}: restaurado y activo. ${exportHint}`);
    }
    process.exit(0);
}

const patchPath = arg("patch");
assert(patchPath, "Indica --patch=<script> o --restore=<respaldo>");
const { patchWorkflow } = await import(pathToFileURL(resolve(patchPath)).href);
assert(typeof patchWorkflow === "function", "El script no exporta patchWorkflow");

for (const target of TARGETS) {
    const remote = await api("GET", target.id);
    assert(remote.active, `${target.name}: el flujo no está activo`);
    // El parche se escribe contra la forma de producción: en producción es lo vivo tal cual.
    const asProduction = fromEnvironment(remote, variant, target.name);
    const patched = toEnvironment(patchWorkflow(JSON.parse(JSON.stringify(asProduction))), variant, target.name);
    const local = toEnvironment(readVersionedWorkflow(target.name), variant, target.name);
    assert.equal(stickies(patched), stickies(remote), `${target.name}: el parche tocaría sticky notes`);
    assert.equal(shape(patched), shape(local),
        `${target.name}: lo vivo + el parche no da lo versionado. Revisa si cambió lo vivo o falta un git pull.`);
    assert.deepEqual(productionLeftovers(patched, variant), [], `${target.name}: quedaría con cosas de producción en ${environment.label}`);
    if (!apply) {
        console.log(`${target.name}: lo vivo + el parche coincide con lo versionado (sin aplicar, ${environment.label})`);
        continue;
    }
    console.log(`${target.name}: respaldo en ${await backup(target, remote, "guarded_deploy")}`);
    const verified = await put(target, patched);
    assert.equal(shape(verified), shape(local), `${target.name}: lo aplicado no quedó igual a lo versionado`);
    assert(verified.active, `${target.name}: el flujo quedó inactivo`);
    console.log(`${target.name}: desplegado y activo en ${environment.label}`);
}
