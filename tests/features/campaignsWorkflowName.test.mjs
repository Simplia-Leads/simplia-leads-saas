/**
 * El generador de «Follow-up Campaigns SaaS» tiene que encontrar el flujo que ya existe, no crear otro.
 *
 * QUÉ PASÓ (2026-12-14, en pruebas)
 * --------------------------------
 * El flujo se renombró a mano en n8n el 2026-09-29 («Follow-up Campaigns» → «Follow-up Campaigns SaaS»,
 * commit fad9b479, que sí actualizó n8n/workflows/campanas.json). La constante WORKFLOW_NAME del
 * generador se quedó con el nombre viejo, y como el despliegue buscaba el flujo POR NOMBRE, no lo
 * encontró: creó uno nuevo al lado. En pruebas quedaron dos; en producción habría quedado el flujo real
 * intacto, con la lógica vieja, y un duplicado desactivado que nadie mira — el seguimiento automático
 * habría seguido escribiendo a leads que ya tomó una persona.
 *
 * LA GUARDA
 * ---------
 * 1. El nombre del generador es el del archivo versionado, que es el del flujo vivo.
 * 2. El despliegue busca por ID (environmentWorkflowId), que no depende del nombre.
 * 3. El generador nunca crea un flujo: un id que no existe lo detiene y manda a --crear.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { WORKFLOW_NAME, buildWorkflow } from "../../scripts/n8n_followup_campaigns_workflow.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const GENERATOR = path.join(REPO_ROOT, "scripts/n8n_followup_campaigns_workflow.mjs");
const VERSIONED = path.join(REPO_ROOT, "n8n/workflows/campanas.json");

test("el nombre del generador es el del flujo versionado", () => {
    const versioned = JSON.parse(readFileSync(VERSIONED, "utf8"));
    assert.equal(
        WORKFLOW_NAME,
        versioned.name,
        "WORKFLOW_NAME y n8n/workflows/campanas.json se cambian juntos: si no, el despliegue no reconoce el flujo vivo.",
    );
    assert.equal(buildWorkflow().name, versioned.name);
});

test("el despliegue busca el flujo por id, nunca por nombre", () => {
    const source = readFileSync(GENERATOR, "utf8");
    assert.match(source, /environmentWorkflowId\(variant, "campanas"\)/);
    assert.doesNotMatch(
        source,
        /item\.name === workflow\.name/,
        "buscar por nombre fue la causa del duplicado del 2026-12-14",
    );
});

test("el generador nunca crea un flujo nuevo", () => {
    const source = readFileSync(GENERATOR, "utf8");
    assert.doesNotMatch(
        source,
        /api\("\/workflows",\s*\{\s*method:\s*"POST"/,
        "crear es de environment-variant.mjs --crear, que además anota el id",
    );
});
