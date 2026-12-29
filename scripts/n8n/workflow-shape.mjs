// Cómo se comparan dos versiones de un flujo de n8n hecho con parches (citas y reuniones): lo que exige
// scripts/n8n_guarded_deploy.mjs antes de escribir y lo que usa scripts/publicar.mjs para saber qué versión de
// git está viva. Cuentan los nodos con todos sus campos y las conexiones; no cuentan el orden de las claves ni el
// de los nodos, ni los metadatos de n8n. Las sticky notes se comparan aparte: un parche nunca puede cambiarlas.
import { STICKY_TYPE } from "./environment-variant.mjs";

export const sorted = (value) => Array.isArray(value) ? value.map(sorted)
    : value && typeof value === "object"
        ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]))
        : value;

const byName = (a, b) => a.name.localeCompare(b.name);

export const workflowShape = (workflow) => JSON.stringify(sorted({
    nodes: [...workflow.nodes].sort(byName),
    connections: workflow.connections,
}));

export const stickyShape = (workflow) => JSON.stringify(sorted(
    (workflow.nodes ?? []).filter((node) => node.type === STICKY_TYPE).sort(byName),
));
