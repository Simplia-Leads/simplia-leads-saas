/**
 * appointment_status = 'cancelled' en la auditoría de agendamiento —
 * DEFINICION_OPERATIVA_SQL_v1.0.md §5. Cierra el pendiente que
 * `scripts/n8n_add_sql_audit_log.mjs` dejó explícitamente fuera (no se había
 * identificado el nodo de cancelación con certeza).
 *
 *   node scripts/n8n_add_appointment_cancelled_log.mjs --dry-run
 *   node scripts/n8n_add_appointment_cancelled_log.mjs --apply
 *
 * ## Qué agrega
 *
 * Un nodo nuevo por workflow, `log appointment status cancelled` (Postgres
 * INSERT en `public.lead_appointment_status_events`, status `'cancelled'`),
 * alimentado en paralelo desde `delete quote` — el nodo real que cancela la
 * cita (`UPDATE public.scheduled_appointments SET status = 'cancelled' WHERE
 * id = ...`), verificado en vivo (GET-only, mismo nombre y misma query en
 * citas y reuniones) el 2026-08-25.
 *
 * ## Por qué es seguro (mismo patrón que los dos scripts anteriores)
 *
 * `delete quote` ya tiene una conexión de salida (`Message successfully
 * deleted quote`), así que esto es una salida MÁS desde el mismo nodo origen,
 * en paralelo — no se toca esa conexión existente ni el nodo `delete quote`.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const HOST = process.env.N8N_HOST || "https://primary-production-407f7.up.railway.app";
const KEY = process.env.N8N_API_KEY;
if (!KEY) {
    console.error("Falta N8N_API_KEY en el entorno.");
    process.exit(2);
}

const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };
const TECHNICAL_SUPPORT_ID = "lwvhKbhFCKEPXJth";
const POSTGRES_CREDENTIAL = { id: "0bbeSrwCut57D5Gb", name: "Simplia Leads SaaS Production" };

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

const EXPECTED_DELETE_QUOTE_QUERY_START = "update public.scheduled_appointments\nset status = 'cancelled'";

const buildCancelledLogNode = (position) => ({
    parameters: {
        operation: "executeQuery",
        query: [
            "INSERT INTO public.lead_appointment_status_events",
            "  (bre_project_id, conversation_id, appointment_status)",
            "VALUES ($1::uuid, $2, 'cancelled');",
        ].join("\n"),
        options: {
            // Un solo {{ }} envolviendo un array literal real — no uno por
            // elemento incrustado en texto. Ver N8N_WORKFLOW.md §45.
            queryReplacement: [
                "={{ [",
                "  $('Variables').first().json.project_id,",
                "  $('Variables').first().json.conversation_id",
                "] }}",
            ].join("\n"),
        },
    },
    type: "n8n-nodes-base.postgres",
    typeVersion: 2.6,
    position,
    id: randomUUID(),
    name: "log appointment status cancelled",
    retryOnFail: true,
    credentials: { postgres: POSTGRES_CREDENTIAL },
});

const addFanOutTarget = (connections, sourceName, outputIndex, targetName) => {
    assert(connections[sourceName], `no existen conexiones de salida para '${sourceName}'`);
    const outputs = connections[sourceName].main;
    assert(outputs && outputs[outputIndex], `'${sourceName}' no tiene una salida en el índice ${outputIndex}`);
    const alreadyThere = outputs[outputIndex].some((edge) => edge.node === targetName);
    assert(!alreadyThere, `'${sourceName}' ya conecta con '${targetName}' (¿ya se aplicó este script?)`);
    outputs[outputIndex].push({ node: targetName, type: "main", index: 0 });
};

const procesar = async (nombre, id, apply) => {
    const workflow = await api("GET", `/workflows/${id}`);
    console.log(`\n=== ${nombre}: ${workflow.nodes.length} nodos, active=${workflow.active} ===`);

    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);
    const backupPath = path.join(backupDir, `${nombre}_pre_appointment_cancelled_log_${stamp}Z.json`);
    writeFileSync(backupPath, JSON.stringify(workflow, null, 2), "utf8");
    console.log(`backup: ${path.relative(root, backupPath)}`);

    const deleteQuote = workflow.nodes.find((n) => n.name === "delete quote");
    assert(deleteQuote, "no existe 'delete quote'");
    const currentQuery = String(deleteQuote.parameters?.query || "");
    assert(
        currentQuery.startsWith(EXPECTED_DELETE_QUOTE_QUERY_START),
        "'delete quote' no tiene la query esperada (¿cambió el nodo?)",
    );
    assert(
        !workflow.nodes.some((n) => n.name === "log appointment status cancelled"),
        "'log appointment status cancelled' ya existe (¿script ya aplicado?)",
    );

    const cancelledNode = buildCancelledLogNode([deleteQuote.position[0] + 288, deleteQuote.position[1] + 208]);
    workflow.nodes.push(cancelledNode);

    addFanOutTarget(workflow.connections, "delete quote", 0, "log appointment status cancelled");
    workflow.connections["log appointment status cancelled"] = { main: [[]] };

    console.log("  - log appointment status cancelled: INSERT 'cancelled' en public.lead_appointment_status_events (desde delete quote)");

    if (!apply) {
        console.log("  (dry-run: no se envía nada)");
        return true;
    }

    await api("PUT", `/workflows/${id}`, {
        name: workflow.name,
        nodes: workflow.nodes,
        connections: workflow.connections,
        settings: { executionOrder: "v1" },
    });

    const after = await api("GET", `/workflows/${id}`);
    const afterNode = after.nodes.find((n) => n.name === "log appointment status cancelled");

    const checks = [
        [after.nodes.length === workflow.nodes.length, `conteo de nodos +1 (${after.nodes.length})`],
        [after.active === workflow.active, "active sin cambio"],
        [after.settings?.binaryMode === "separate", "binaryMode preservado"],
        [after.settings?.errorWorkflow === TECHNICAL_SUPPORT_ID, "errorWorkflow preservado"],
        [Boolean(afterNode) && /lead_appointment_status_events/.test(afterNode?.parameters.query ?? ""), "log appointment status cancelled inserta en lead_appointment_status_events"],
        [Boolean(afterNode) && /'cancelled'/.test(afterNode?.parameters.query ?? ""), "el status insertado es 'cancelled'"],
        [(after.connections["delete quote"]?.main?.[0] ?? []).some((e) => e.node === "log appointment status cancelled"), "delete quote también alimenta log appointment status cancelled"],
        [(after.connections["delete quote"]?.main?.[0] ?? []).some((e) => e.node === "Message successfully deleted quote"), "delete quote sigue alimentando Message successfully deleted quote (no se perdió)"],
    ];

    let ok = true;
    for (const [passed, description] of checks) {
        console.log(`  ${passed ? "OK " : "MAL"} ${description}`);
        if (!passed) ok = false;
    }
    if (!ok) console.error(`\n  ${nombre}: verificación FALLÓ. Restaura desde ${path.relative(root, backupPath)}.`);
    return ok;
};

const run = async () => {
    const apply = process.argv.includes("--apply");
    mkdirSync(backupDir, { recursive: true });

    let ok = true;
    for (const [nombre, id] of Object.entries(WORKFLOWS)) {
        if (!(await procesar(nombre, id, apply))) {
            ok = false;
            if (apply) {
                console.error(`\n${nombre} falló la verificación — no se continúa con el siguiente workflow.`);
                break;
            }
        }
    }
    if (!ok) process.exit(1);
    console.log(apply ? "\nAplicado y verificado en los dos workflows." : "\nDry-run completo: nada enviado.");
};

run().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
