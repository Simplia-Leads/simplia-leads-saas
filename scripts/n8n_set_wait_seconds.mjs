/**
 * Ajusta los nodos Wait de los dos workflows del bot.
 *
 *   node scripts/n8n_set_wait_seconds.mjs --perfil-rapido                       ensayo: qué cambiaría (producción)
 *   node scripts/n8n_set_wait_seconds.mjs --perfil-rapido --env=pruebas --apply buffer 1s, trozos 1s, en pruebas
 *   node scripts/n8n_set_wait_seconds.mjs --perfil-normal --env=pruebas --apply valores normales, en pruebas
 *   node scripts/n8n_set_wait_seconds.mjs --perfil-normal --env=produccion --confirmar-produccion --apply
 *
 * Sin --apply es un ensayo y no escribe. Escribir exige --env (docs/operacion/ENTORNO_DE_PRUEBAS.md §14).
 * Los nombres viejos del perfil (--pruebas = rápido, --produccion = normal) siguen funcionando con un aviso:
 * se cambiaron porque se confundían con el entorno.
 *
 * ⚠️ El perfil rápido NO debe quedarse puesto con clientes reales: al terminar de probar, vuelve al normal.
 *
 * `Wait_0s` (90 s por defecto en el perfil normal, configurable por negocio) es el buffer que AGRUPA los
 * mensajes seguidos del usuario: cuando alguien escribe en tres mensajes cortos, el bot espera y
 * responde UNA vez a todo junto en lugar de tres veces. Bajarlo a 1 s hace que
 * conteste casi al instante — util para probar — pero rompe esa agrupacion: cada
 * linea suelta se convierte en una respuesta distinta.
 *
 * Los otros cuatro (`Wait 7/8/9/1`, ~2 s) son las pausas entre las partes en que
 * se trocea una respuesta larga, para que lleguen como mensajes seguidos y no
 * como un ladrillo.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { resolveScriptEnvironment } from "./lib/environment.mjs";
import { environmentWorkflowId, loadVariant, writablePayload } from "./n8n/environment-variant.mjs";

/** Valores por nodo. El buffer y los trozos tienen proposito distinto. */
export const PERFILES = {
    rapido: { "Wait_0s": 1, "Wait 7": 1, "Wait 8": 1, "Wait 9": 1, "Wait 1": 1 },
    normal: { "Wait_0s": "={{ Math.max(10, Math.min(180, Number($('Resolve Business').first().json.response_wait_seconds) || 90)) }}", "Wait 7": 2.00, "Wait 8": 2.05, "Wait 9": 2.10, "Wait 1": 2.15 },
};

const FLAGS = { "--perfil-rapido": "rapido", "--perfil-normal": "normal" };
const OLD_FLAGS = { "--pruebas": ["rapido", "--perfil-rapido"], "--produccion": ["normal", "--perfil-normal"] };

/** El perfil pedido. Los nombres viejos valen, con un aviso; dos perfiles distintos a la vez, no. */
export const perfilDesdeArgumentos = (argv, warn = (message) => console.error(message)) => {
    const pedidos = new Set();
    for (const item of argv) {
        if (FLAGS[item]) pedidos.add(FLAGS[item]);
        if (OLD_FLAGS[item]) {
            const [perfil, nuevo] = OLD_FLAGS[item];
            warn(`Aviso: ${item} ahora se escribe ${nuevo} (el entorno se elige con --env).`);
            pedidos.add(perfil);
        }
    }
    if (pedidos.size !== 1) throw new Error("Indica un perfil: --perfil-rapido o --perfil-normal.");
    return [...pedidos][0];
};

const sinIgual = (value) => String(value).replace(/^=/, "");

const main = async () => {
    const argv = process.argv.slice(2);
    const perfil = perfilDesdeArgumentos(argv);
    const aplicar = argv.includes("--apply");
    const environment = resolveScriptEnvironment({ argv, writes: aplicar });
    const variant = loadVariant(environment);
    const key = environment.n8nApiKey();
    const workflows = { citas: environmentWorkflowId(variant, "citas"), reuniones: environmentWorkflowId(variant, "reuniones") };
    const valores = PERFILES[perfil];

    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const backupDir = path.join(root, "scripts", ".n8n_backups");
    const backupPrefix = environment.isProduction ? "" : `${environment.name}_`;

    const api = async (method, endpoint, body) => {
        const r = await fetch(`${environment.n8nBaseUrl}/api/v1${endpoint}`, {
            method, headers: { "X-N8N-API-KEY": key, "Content-Type": "application/json" },
            body: body ? JSON.stringify(body) : undefined,
        });
        if (!r.ok) throw new Error(`${method} ${endpoint} -> HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
        return r.json();
    };

    for (const [label, id] of Object.entries(workflows)) {
        const wf = await api("GET", `/workflows/${id}`);
        const cambios = [];

        for (const nodo of wf.nodes) {
            if (nodo.type !== "n8n-nodes-base.wait") continue;
            const objetivo = valores[nodo.name];
            if (objetivo === undefined) { console.log(`${label}: Wait sin perfil definido: "${nodo.name}"`); continue; }
            const antes = nodo.parameters?.amount;
            // Ambos lados sin el «=» inicial: el valor normal de Wait_0s es una expresión («={{ … }}»)
            // y comparar solo uno lo hacía parecer siempre distinto (2026-10-28: repetía el PUT y salía con error).
            if (sinIgual(antes) === sinIgual(objetivo)) continue;
            nodo.parameters = { ...nodo.parameters, amount: objetivo };
            cambios.push(`${nodo.name}: ${antes} -> ${objetivo}`);
        }

        console.log(`\n${label} (perfil ${perfil}, ${environment.label}): ${cambios.length ? cambios.join(", ") : "sin cambios"}`);
        if (!cambios.length) continue;
        if (!aplicar) { console.log("  (ensayo: con --apply se aplica)"); continue; }

        mkdirSync(backupDir, { recursive: true });
        writeFileSync(path.join(backupDir, `${label}_${backupPrefix}pre_waits_${Date.now()}.json`), JSON.stringify(wf, null, 2), "utf8");
        // Los settings vivos completos (salvo binaryMode/availableInMCP, que dan 400): mandar solo
        // executionOrder arriesgaba perder settings.errorWorkflow.
        await api("PUT", `/workflows/${id}`, writablePayload(wf));
        const after = await api("GET", `/workflows/${id}`);
        const ok = after.active === true
            && after.settings?.binaryMode === wf.settings?.binaryMode
            && after.settings?.errorWorkflow === wf.settings?.errorWorkflow
            && after.nodes.filter((n) => n.type === "n8n-nodes-base.wait")
                .every((n) => sinIgual(n.parameters?.amount) === sinIgual(valores[n.name]));
        console.log(`  ${ok ? "OK  aplicado y verificado" : "MAL verificacion posterior"}`);
        if (!ok) process.exit(1);
    }
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch((error) => {
        console.error(error.message);
        process.exit(2);
    });
}
