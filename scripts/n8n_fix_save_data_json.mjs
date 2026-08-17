/**
 * D12 — `save data1` rompe si cualquier valor lleva una comilla.
 *
 *   node scripts/n8n_fix_save_data_json.mjs --dry-run
 *   node scripts/n8n_fix_save_data_json.mjs --apply
 *
 * ERROR REAL registrado en `public.n8n_error_logs` (2026-08-16 00:36, reuniones):
 *
 *   The value in the "JSON Body" field is not valid JSON
 *   Expected ',' or '}' after property value in JSON at position 412
 *
 * Position 412 = línea 12 = el campo `producto`. Los 11 campos del cuerpo se
 * interpolan CRUDOS dentro de una cadena JSON:
 *
 *   "producto": "{{ ...json.output.product }}"
 *
 * así que basta una comilla doble —o un salto de línea— en CUALQUIER valor para
 * romper el JSON entero y tirar el nodo. Y no es un caso raro de laboratorio:
 * `producto` llevaba hasta §23 la descripción en prosa que redacta el modelo, y
 * `nombre_completo` lo escribe el propio cliente (`O"Brien`, comillas al citarse,
 * pegar texto con saltos). Cuando revienta no se escribe NINGÚN atributo en
 * Chatwoot y salta una alerta de soporte.
 *
 * Arreglo: `{{ JSON.stringify(valor ?? '') }}` **sin comillas alrededor**. La
 * expresión ya emite la cadena entrecomillada y escapada, que es justo el
 * trabajo que `JSON.stringify` hace bien y una plantilla de texto no.
 *
 * Se aplica a los DOS workflows: citas usa la forma plana y reuniones la anidada
 * bajo `.output` (§22), así que el script conserva la expresión tal cual y sólo
 * la envuelve.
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

/**
 * `"clave": "{{ expr }}"`  ->  `"clave": {{ JSON.stringify(expr ?? '') }}`
 *
 * Sólo toca campos cuyo valor es EXACTAMENTE una expresión entre comillas. Un
 * valor con texto mezclado ("hola {{ x }}") se deja como está: envolverlo
 * cambiaría el resultado, y no es el patrón que rompe.
 */
export const blindarCuerpo = (cuerpo) => {
    let tocados = 0;
    const salida = cuerpo.replace(
        /("([a-z_]+)":\s*)"\{\{\s*([\s\S]*?)\s*\}\}"/g,
        (todo, prefijo, clave, expresion) => {
            if (expresion.includes("{{") || expresion.includes("}}")) return todo;
            if (/JSON\.stringify/.test(expresion)) return todo;
            tocados += 1;
            return `${prefijo}{{ JSON.stringify(${expresion} ?? '') }}`;
        },
    );
    return { salida, tocados };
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
        const backupPath = path.join(backupDir, `${objetivo}_pre_json_${stamp}Z.json`);
        writeFileSync(backupPath, JSON.stringify(workflow, null, 2), "utf8");
        console.log(`${workflow.nodes.length} nodos · backup: ${path.relative(root, backupPath)}`);

        const nodo = workflow.nodes.find((n) => n.name === "save data1");
        assert(nodo, `${objetivo}: no existe save data1`);
        const antes = nodo.parameters.jsonBody || "";
        const { salida, tocados } = blindarCuerpo(antes);
        assert(tocados > 0, `${objetivo}: no quedaba ningún campo crudo (¿ya aplicado?)`);

        // El cuerpo tiene que seguir siendo JSON válido con las expresiones
        // sustituidas por un valor cualquiera. Si no, no se sube.
        const comoJson = salida.replace(/^=/, "").replace(/\{\{[\s\S]*?\}\}/g, '"x"');
        try {
            JSON.parse(comoJson);
        } catch (error) {
            throw new Error(`ABORTA: ${objetivo} dejaría un cuerpo no parseable: ${error.message}`);
        }

        nodo.parameters.jsonBody = salida;
        console.log(`  · ${tocados} campos blindados con JSON.stringify`);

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
        const cuerpo = after.nodes.find((n) => n.name === "save data1").parameters.jsonBody || "";
        const checks = [
            [after.nodes.length === workflow.nodes.length, `nodos ${after.nodes.length}`],
            [after.active === true, "sigue activo"],
            [after.settings?.binaryMode === "separate", "binaryMode preservado"],
            [after.settings?.errorWorkflow === "lwvhKbhFCKEPXJth", "errorWorkflow preservado"],
            [!/"[a-z_]+":\s*"\{\{/.test(cuerpo), "no queda ningún campo crudo"],
            [(cuerpo.match(/JSON\.stringify/g) || []).length >= tocados, "los campos van escapados"],
            // La forma plana/anidada de cada workflow no se puede haber cruzado.
            [objetivo !== "citas" || !cuerpo.includes(".output."), "citas conserva la forma plana"],
            [objetivo !== "reuniones" || cuerpo.includes(".output."), "reuniones conserva la forma anidada"],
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
