/**
 * D10 — una viñeta sola no puede salir separada de la frase que la introduce.
 *
 *   node scripts/n8n_fix_vinieta_huerfana.mjs --dry-run
 *   node scripts/n8n_fix_vinieta_huerfana.mjs --apply
 *
 * MEDIDO (2026-08-16, Muebles Valencia). El cliente recibió:
 *
 *   1) "👋 Bienvenido a Muebles Valencia. Para brindarle información detallada
 *       y coordinar una reunión útil, necesitamos estos datos iniciales:"
 *   2) "• Nombre y Apellido"
 *
 * El segundo mensaje, solo, no significa nada.
 *
 * Por qué se escapó al arreglo de §25: aquel unificó el criterio para que una
 * TANDA de viñetas consecutivas viaje junta. Pero Muebles Valencia solo pide un
 * dato, así que la tanda es UNA viñeta y no hay nada que agrupar — el bloque de
 * viñetas queda como parte propia igualmente. Agrupar no era suficiente: hacía
 * falta decidir si el bloque se sostiene solo.
 *
 * Regla: un bloque compuesto ENTERAMENTE de viñetas que es corto se pega al
 * bloque anterior. No se toca cuando es largo — ahí separarlo sí ayuda a leer— ni
 * cuando no hay bloque anterior al que pegarlo.
 *
 * Se aplica a los DOS workflows, que es el criterio que §25 dejó establecido:
 * no volver a tener dos troceadores distintos bajo el mismo nombre de nodo.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOST = process.env.N8N_HOST || "https://primary-production-407f7.up.railway.app";
const KEY = process.env.N8N_API_KEY;

const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backupDir = path.join(root, "scripts", ".n8n_backups");

const api = async (method, endpoint, body) => {
    const response = await fetch(`${HOST}/api/v1${endpoint}`, {
        method,
        headers: { "X-N8N-API-KEY": KEY, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
        throw new Error(`${method} ${endpoint} -> HTTP ${response.status}: ${(await response.text()).slice(0, 600)}`);
    }
    return response.json();
};

const assert = (condition, message) => {
    if (!condition) throw new Error(`ABORTA (no se toca nada): ${message}`);
};

export const PEGADO_JS = `
// === Viñeta huérfana (D10) ===================================================
// Un bloque que es SOLO viñetas y es corto no se sostiene como mensaje: "•
// Nombre y Apellido" a secas no significa nada separado de "necesitamos estos
// datos iniciales:". Se pega al bloque anterior.
const VINIETA_SOLA_MAX = 120;

function esSoloVinietas(texto) {
  const lineas = String(texto == null ? "" : texto)
    .split("\\n")
    .map(function (l) { return l.trim(); })
    .filter(Boolean);
  if (!lineas.length) return false;
  return lineas.every(function (l) { return /^([•*\\-–—]|\\d+[.)])\\s+/.test(l); });
}

function pegarVinietasHuerfanas(partes) {
  const salida = [];
  for (let i = 0; i < partes.length; i += 1) {
    const actual = partes[i];
    const cabe = String(actual == null ? "" : actual).length <= VINIETA_SOLA_MAX;
    if (salida.length && cabe && esSoloVinietas(actual)) {
      salida[salida.length - 1] = salida[salida.length - 1] + "\\n" + actual;
      continue;
    }
    salida.push(actual);
  }
  return salida;
}
`;

const PARCHES = {
    citas: {
        anclaHelpers: "function mergeUntilMax(parts, maxParts) {",
        de: "finalParts = repartirHastaElTope(finalParts, MAX_PARTS, LONGITUD_OBJETIVO);",
        a: "finalParts = repartirHastaElTope(finalParts, MAX_PARTS, LONGITUD_OBJETIVO);\nfinalParts = pegarVinietasHuerfanas(finalParts);",
    },
    reuniones: {
        anclaHelpers: "// =========================\n// 17) Guarantee max 5 parts",
        de: "finalBlocks = repartirHastaElTope(finalBlocks, 5, LONGITUD_OBJETIVO);",
        a: "finalBlocks = repartirHastaElTope(finalBlocks, 5, LONGITUD_OBJETIVO);\nfinalBlocks = pegarVinietasHuerfanas(finalBlocks);",
    },
};

/** Compila los helpers fuera de n8n para poder probarlos. */
export const compilarPegado = () =>
    new Function(`${PEGADO_JS}\nreturn { pegarVinietasHuerfanas, esSoloVinietas, VINIETA_SOLA_MAX };`)();

const parchear = (codigo, objetivo) => {
    const p = PARCHES[objetivo];
    assert(!codigo.includes("pegarVinietasHuerfanas"), `${objetivo}: ya aplicado`);
    assert(codigo.includes("repartirHastaElTope"), `${objetivo}: falta el tope de §25; aplica antes n8n_fix_chunker.mjs`);
    assert(codigo.includes(p.anclaHelpers), `${objetivo}: no se encontró el ancla de helpers`);
    assert(codigo.includes(p.de), `${objetivo}: no se encontró la llamada al reparto`);

    const salida = codigo
        .replace(p.anclaHelpers, `${PEGADO_JS}\n${p.anclaHelpers}`)
        .replace(p.de, p.a);

    try {
        new Function(salida);
    } catch (error) {
        throw new Error(`ABORTA: ${objetivo} no compila: ${error.message}`);
    }
    return salida;
};

const run = async () => {
    if (!KEY) {
        console.error("Falta N8N_API_KEY en el entorno.");
        process.exit(2);
    }
    const apply = process.argv.includes("--apply");
    mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);

    for (const [objetivo, id] of Object.entries(WORKFLOWS)) {
        console.log(`\n=== ${objetivo} ===`);
        const workflow = await api("GET", `/workflows/${id}`);
        const backupPath = path.join(backupDir, `${objetivo}_pre_vinieta_${stamp}Z.json`);
        writeFileSync(backupPath, JSON.stringify(workflow, null, 2), "utf8");
        console.log(`${workflow.nodes.length} nodos · backup: ${path.relative(root, backupPath)}`);

        const chunker = workflow.nodes.find((n) => /CHUNKER/i.test(n.name));
        assert(chunker, `${objetivo}: no existe el nodo chunker`);
        chunker.parameters.jsCode = parchear(chunker.parameters.jsCode || "", objetivo);
        console.log("  · pega la viñeta huérfana al bloque anterior");

        if (!apply) {
            console.log("  (dry-run)");
            continue;
        }

        await api("PUT", `/workflows/${id}`, {
            name: workflow.name,
            nodes: workflow.nodes,
            connections: workflow.connections,
            settings: { executionOrder: "v1" },
        });

        const after = await api("GET", `/workflows/${id}`);
        const codigo = after.nodes.find((n) => /CHUNKER/i.test(n.name)).parameters.jsCode || "";
        const checks = [
            [after.nodes.length === workflow.nodes.length, `nodos ${after.nodes.length}`],
            [after.active === true, "sigue activo"],
            [after.settings?.binaryMode === "separate", "binaryMode preservado"],
            [after.settings?.errorWorkflow === "lwvhKbhFCKEPXJth", "errorWorkflow preservado"],
            [codigo.includes("pegarVinietasHuerfanas"), "el pegado está aplicado"],
            [codigo.includes("repartirHastaElTope"), "el tope de §25 sigue"],
        ];
        let ok = true;
        for (const [passed, d] of checks) {
            console.log(`  ${passed ? "OK " : "MAL"} ${d}`);
            if (!passed) ok = false;
        }
        if (!ok) {
            console.error(`\n  ${objetivo}: verificación FALLÓ. Restaura desde el backup.`);
            process.exit(1);
        }
    }
    console.log(apply ? "\naplicado y verificado en los dos." : "\n(dry-run)");
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    run().catch((error) => {
        console.error(error.message);
        process.exit(1);
    });
}
