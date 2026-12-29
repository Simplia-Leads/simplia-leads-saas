#!/usr/bin/env node
/**
 * Primer trabajo de la «Verificación» (.github/workflows/verificacion.yml): ¿GitHub ya verificó exactamente este árbol?
 *
 * Si sí, los demás trabajos se saltan y la «Verificación» pasa en segundos: es el PR de `staging` a `main` de cada
 * «a producción», que trae el mismo código que el último PR a `staging`. La regla es la de scripts/lib/ci-verified.mjs,
 * contra la API de GitHub porque aquí no hay historia (el trabajo clona un solo commit). Ante cualquier duda,
 * `verificado=false` y se verifica completo; este script nunca falla por eso.
 *
 * Variables de GitHub: GITHUB_REPOSITORY, GITHUB_SHA (en un PR, el merge que se prueba), GITHUB_OUTPUT y GH_TOKEN.
 */
import { appendFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findHeadVerification, ghRunner, githubCoverageFunctions } from "../lib/ci-verified.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const repo = process.env.GITHUB_REPOSITORY;
const head = process.env.GITHUB_SHA;

let result;
if (process.argv.includes("--verificar")) {
    result = { reason: "se pidió --verificar" };
} else if (!repo || !head) {
    result = { reason: "faltan GITHUB_REPOSITORY o GITHUB_SHA (¿fuera de GitHub?)" };
} else {
    const runGh = ghRunner(root);
    result = findHeadVerification({ head, functions: githubCoverageFunctions({ repo, runGh }), runGh });
}

const verified = Boolean(result.runId);
const message = verified
    ? `Este mismo árbol ya pasó la «Verificación» (${result.sha.slice(0, 8)}, ejecución ${result.runId}): no se repite.`
    : `Se verifica completo: ${result.reason}.`;
console.log(message);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `verificado=${verified}\n`);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${message}\n`);
