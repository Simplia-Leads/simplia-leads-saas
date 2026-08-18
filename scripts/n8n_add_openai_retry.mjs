/**
 * Reintento en la llamada al modelo, en los dos workflows.
 *
 *   node scripts/n8n_add_openai_retry.mjs --dry-run
 *   node scripts/n8n_add_openai_retry.mjs --apply
 *
 * POR QUE
 * `BOT_OPENAI_CHAT` no tenia reintento. Cuando OpenAI devuelve un 5xx con una
 * pagina HTML en vez de JSON, el nodo muere con "Response body is not valid
 * JSON. Change Response Format to Text", el cliente se queda SIN respuesta y
 * salta una alerta de soporte. Ocurrio en produccion el 2026-08-17 (ejecucion
 * 11382 de citas).
 *
 * Es la unica llamada del flujo cuyo fallo nota el cliente de inmediato: todo
 * lo demas (CAPI, correos, atributos) puede degradar sin que se entere.
 *
 * POR QUE **NO** `onError: continueRegularOutput`
 * Porque dejaria pasar un item vacio y el bot contestaria con la nada, que es
 * peor que no contestar: el cliente ve un mensaje en blanco y cree que le han
 * respondido. Mismo criterio que se aplico al rechazarlo en `CAPI meta` (§20).
 * Aqui lo que hace falta es volver a intentarlo, no seguir adelante.
 *
 * 3 intentos con 2 s de espera: cubre el hipo tipico sin acercarse al timeout
 * de 120 s que ya tiene configurado el nodo.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOST = process.env.N8N_HOST || "https://primary-production-407f7.up.railway.app";
const KEY = process.env.N8N_API_KEY;
const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backupDir = path.join(root, "scripts", ".n8n_backups");

const api = async (m, e, b) => {
    const r = await fetch(`${HOST}/api/v1${e}`, {
        method: m,
        headers: { "X-N8N-API-KEY": KEY, "Content-Type": "application/json" },
        body: b ? JSON.stringify(b) : undefined,
    });
    if (!r.ok) throw new Error(`${m} ${e} -> ${r.status}: ${(await r.text()).slice(0, 400)}`);
    return r.json();
};

const NODO = "BOT_OPENAI_CHAT";
const INTENTOS = 3;
const ESPERA_MS = 2000;

const run = async () => {
    if (!KEY) { console.error("Falta N8N_API_KEY"); process.exit(2); }
    const apply = process.argv.includes("--apply");
    mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);

    for (const [objetivo, id] of Object.entries(WORKFLOWS)) {
        console.log(`\n=== ${objetivo} ===`);
        const wf = await api("GET", `/workflows/${id}`);
        writeFileSync(path.join(backupDir, `${objetivo}_pre_openai_retry_${stamp}Z.json`), JSON.stringify(wf, null, 2), "utf8");

        const n = wf.nodes.find((x) => x.name === NODO);
        if (!n) { console.error(`  ABORTA: no existe ${NODO}`); process.exit(1); }
        if (n.onError && n.onError !== "stopWorkflow") {
            console.error(`  ABORTA: ${NODO} tiene onError=${n.onError}; alguien decidio otra cosa y no la piso`);
            process.exit(1);
        }

        n.retryOnFail = true;
        n.maxTries = INTENTOS;
        n.waitBetweenTries = ESPERA_MS;
        console.log(`  · retryOnFail=true maxTries=${INTENTOS} waitBetweenTries=${ESPERA_MS}ms`);

        if (!apply) { console.log("  (dry-run)"); continue; }

        await api("PUT", `/workflows/${id}`, {
            name: wf.name, nodes: wf.nodes, connections: wf.connections,
            settings: { executionOrder: "v1" },
        });
        const after = await api("GET", `/workflows/${id}`);
        const a = after.nodes.find((x) => x.name === NODO);
        const checks = [
            [after.nodes.length === wf.nodes.length, `nodos ${after.nodes.length}`],
            [after.active === true, "sigue activo"],
            [after.settings?.binaryMode === "separate", "binaryMode preservado"],
            [after.settings?.errorWorkflow === "lwvhKbhFCKEPXJth", "errorWorkflow preservado"],
            [a?.retryOnFail === true, "retryOnFail"],
            [Number(a?.maxTries) === INTENTOS, `maxTries=${a?.maxTries}`],
            // El timeout del nodo no puede haberse perdido por el camino.
            [Number(a?.parameters?.options?.timeout) > 0, `timeout preservado (${a?.parameters?.options?.timeout})`],
        ];
        let ok = true;
        for (const [p, d] of checks) { console.log(`  ${p ? "OK " : "MAL"} ${d}`); if (!p) ok = false; }
        if (!ok) { console.error("  verificacion FALLO. Restaura desde el respaldo."); process.exit(1); }
    }
    console.log(apply ? "\naplicado y verificado en los dos." : "\n(dry-run)");
};

run().catch((e) => { console.error(e.message); process.exit(1); });
