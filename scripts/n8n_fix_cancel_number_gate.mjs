/**
 * ARREGLO: cancelar una cita nunca llegaba a la base de datos.
 *
 *   node scripts/n8n_fix_cancel_number_gate.mjs --dry-run
 *   node scripts/n8n_fix_cancel_number_gate.mjs --apply
 *
 * El nodo "Does it contain only one number?" decidía con
 * `{{ $json.containsOnlyNumber }}`, pero NADIE produce ese campo: el nodo que lo
 * alimenta (EXTRACT_TEMPLATE_LIST_OF_MEETINGS_TO_CANCEL) devuelve
 * `transcript`, `has_confirmation_block`, `confirmation_block_anchor`,
 * `detected_template`, `listed_appointments_count` y
 * `has_no_appointments_message` — y nada mas.
 *
 * Al evaluar `undefined` como booleano, la condicion daba SIEMPRE falso y el
 * flujo se iba por la rama de "no es un numero". Consecuencia: la rama que
 * ejecuta `delete quote` NUNCA corria, asi que el bot respondia al cliente "La
 * cita seleccionada quedó marcada para cancelación" mientras la fila seguia en
 * `status = 'scheduled'`.
 *
 * Comprobado en la ejecucion 3689 del 2026-08-15: el extractor detecto la lista
 * (`has_confirmation_block = true`), el usuario respondio exactamente "1", y aun
 * asi el IF mando el item por la rama falsa.
 *
 * El arreglo evalua el MENSAJE DEL USUARIO, que es lo que la pregunta del nodo
 * dice mirar: un numero de 1 o 2 digitos, con espacios alrededor tolerados.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOST = process.env.N8N_HOST || "https://primary-production-407f7.up.railway.app";
const KEY = process.env.N8N_API_KEY;
if (!KEY) { console.error("Falta N8N_API_KEY."); process.exit(2); }

const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };
const NODO = "Does it contain only one number?";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backupDir = path.join(root, "scripts", ".n8n_backups");

const api = async (method, endpoint, body) => {
    const r = await fetch(`${HOST}/api/v1${endpoint}`, {
        method, headers: { "X-N8N-API-KEY": KEY, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
    });
    if (!r.ok) throw new Error(`${method} ${endpoint} -> HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
    return r.json();
};

const aplicar = process.argv.includes("--apply");
mkdirSync(backupDir, { recursive: true });

for (const [label, id] of Object.entries(WORKFLOWS)) {
    const wf = await api("GET", `/workflows/${id}`);
    const nodo = wf.nodes.find((n) => n.name === NODO);
    if (!nodo) { console.log(`${label}: no existe "${NODO}"`); continue; }

    const cond = nodo.parameters?.conditions?.conditions?.[0];
    if (!cond) { console.error(`${label}: ABORTA, el nodo no tiene condiciones legibles.`); process.exit(1); }

    if (/Message & Date/.test(JSON.stringify(cond))) { console.log(`${label}: ya arreglado`); continue; }
    if (!/containsOnlyNumber/.test(String(cond.leftValue || ""))) {
        console.error(`${label}: ABORTA, la condicion no es la esperada: ${JSON.stringify(cond).slice(0, 200)}`);
        process.exit(1);
    }

    writeFileSync(path.join(backupDir, `${label}_pre_cancel_gate_${Date.now()}.json`), JSON.stringify(wf, null, 2), "utf8");

    // Se mira el mensaje del usuario, que es justo lo que pregunta el nodo.
    cond.leftValue = "={{ String($('Message & Date').first().json.message || '').trim() }}";
    cond.rightValue = "^\\d{1,2}$";
    cond.operator = { type: "string", operation: "regex" };
    // `strict` rechazaria comparar contra un undefined; con el string ya no aplica,
    // pero se deja laxo para que un mensaje ausente no reviente la ejecucion.
    if (nodo.parameters.conditions.options) nodo.parameters.conditions.options.typeValidation = "loose";

    console.log(`${label}: la condicion pasa a evaluar el mensaje del usuario`);
    if (!aplicar) { console.log("  (dry-run: no se envia nada)"); continue; }

    await api("PUT", `/workflows/${id}`, {
        name: wf.name, nodes: wf.nodes, connections: wf.connections,
        settings: { executionOrder: "v1" },
    });

    const after = await api("GET", `/workflows/${id}`);
    const nuevo = after.nodes.find((n) => n.name === NODO)?.parameters?.conditions?.conditions?.[0];
    const ok = /Message & Date/.test(JSON.stringify(nuevo))
        && !/containsOnlyNumber/.test(JSON.stringify(nuevo))
        && after.active === true
        && after.settings?.binaryMode === "separate";
    console.log(`  ${ok ? "OK  aplicado y verificado" : "MAL verificacion posterior"}`);
    if (!ok) process.exit(1);
}
