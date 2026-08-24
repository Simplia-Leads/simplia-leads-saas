/**
 * Quita el vínculo `catalog_item_id` de la consulta `producto_valores` en los
 * dos workflows, antes de dropear la columna en la base.
 *
 *   node scripts/n8n_drop_qualifying_catalog_link.mjs --dry-run
 *   node scripts/n8n_drop_qualifying_catalog_link.mjs --apply
 *
 * ## Por qué se quita
 *
 * `bre.qualifying_options.catalog_item_id` existe desde la migración
 * `20260813130000`, el backend lo lee y lo escribe, y el dominio lo valida —
 * pero **ninguna UI lo pone nunca**: el editor sólo ofrece un campo de texto
 * libre con un `<datalist>` que sugiere nombres del catálogo como autocompletar,
 * nunca un vínculo real por id. Verificado en producción: 0 de 11 filas lo
 * tienen, en los 6 negocios de prueba que existen. El CHECK que lo "necesita"
 * (`capture_value is not null or catalog_item_id is not null`) nunca ha tomado
 * la rama del id.
 *
 * Es exactamente la clase de landmine que este repo ya documentó pisar varias
 * veces (`autoTagGroups` vs arrays activos, `weekday_enabled` legacy): un campo
 * que PARECE vivo porque tiene lectura/escritura completa, pero que nadie llena
 * nunca. El fallback de la normalización ya es seguro (cae al literal, no
 * corrompe ni tira error), así que no había urgencia de terminarlo — mejor
 * quitarlo que dejarlo a medias.
 *
 * ## Por qué este cambio es seguro (behavior-preserving)
 *
 * `catalog_item_id` siempre es NULL en las filas reales, así que
 * `coalesce(nullif(trim(capture_value), ''), ci.name)` SIEMPRE resuelve por
 * `capture_value` — `ci.name` nunca se alcanza hoy. Quitar el `left join` y el
 * `coalesce` no cambia el resultado de `producto_valores` para NINGÚN negocio
 * existente; sólo quita una rama muerta de la consulta.
 *
 * ## Orden crítico
 *
 * Este script va ANTES de dropear la columna en Supabase. Si se dropea primero,
 * `Resolve Business` referenciaría una columna que ya no existe y fallaría en
 * CADA mensaje, en los DOS workflows — el nodo más caliente de todo el sistema.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOST = process.env.N8N_HOST || "https://primary-production-407f7.up.railway.app";
const KEY = process.env.N8N_API_KEY;
if (!KEY) {
    console.error("Falta N8N_API_KEY en el entorno.");
    process.exit(2);
}

const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };
const TECHNICAL_SUPPORT_ID = "lwvhKbhFCKEPXJth";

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

// Texto exacto tal como quedó en producción tras n8n_persist_qualifying_captures.mjs
// (confirmado byte a byte igual en los dos workflows antes de escribir este script).
const CON_JOIN = `  coalesce((
    select json_agg(distinct coalesce(nullif(trim(qo.capture_value), ''), ci.name))::text
      from bre.qualifying_options qo
      left join bre.catalog_items ci on ci.id = qo.catalog_item_id
     where qo.project_id = p.id
       and qo.capture_variable = 'producto_interes'
       and coalesce(nullif(trim(qo.capture_value), ''), ci.name) is not null
  ), '[]') as producto_valores,`;

const SIN_JOIN = `  coalesce((
    select json_agg(distinct trim(qo.capture_value))::text
      from bre.qualifying_options qo
     where qo.project_id = p.id
       and qo.capture_variable = 'producto_interes'
       and nullif(trim(qo.capture_value), '') is not null
  ), '[]') as producto_valores,`;

const procesar = async (nombre, id, apply) => {
    const workflow = await api("GET", `/workflows/${id}`);
    console.log(`\n=== ${nombre}: ${workflow.nodes.length} nodos, active=${workflow.active} ===`);

    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);
    const backupPath = path.join(backupDir, `${nombre}_pre_drop_catalog_link_${stamp}Z.json`);
    writeFileSync(backupPath, JSON.stringify(workflow, null, 2), "utf8");
    console.log(`backup: ${path.relative(root, backupPath)}`);

    const resolve = workflow.nodes.find((node) => node.name === "Resolve Business");
    assert(resolve, "no existe Resolve Business");
    const query = resolve.parameters.query || "";
    assert(query.includes(CON_JOIN), "no se encontró el texto exacto con el join a catalog_items (¿ya aplicado, o el texto divergió?)");
    assert(!query.includes(SIN_JOIN), "el destino ya está presente (¿script ya aplicado?)");

    resolve.parameters.query = query.replace(CON_JOIN, SIN_JOIN);
    console.log("  - Resolve Business: producto_valores ya no hace join a bre.catalog_items");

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
    const afterResolve = after.nodes.find((n) => n.name === "Resolve Business").parameters.query || "";

    const checks = [
        [after.nodes.length === workflow.nodes.length, `conteo de nodos ${after.nodes.length}`],
        [after.active === true, "sigue activo"],
        [after.settings?.binaryMode === "separate", "binaryMode preservado"],
        [after.settings?.errorWorkflow === TECHNICAL_SUPPORT_ID, "errorWorkflow preservado"],
        [afterResolve.includes("producto_valores"), "producto_valores sigue expuesto"],
        [!afterResolve.includes("catalog_item_id"), "ya no referencia catalog_item_id"],
        [!afterResolve.includes("bre.catalog_items"), "ya no hace join a catalog_items"],
    ];

    let ok = true;
    for (const [passed, description] of checks) {
        console.log(`  ${passed ? "OK " : "MAL"} ${description}`);
        if (!passed) ok = false;
    }
    if (!ok) console.error(`\n  ${nombre}: la verificación posterior FALLÓ. Restaura desde ${path.relative(root, backupPath)}.`);
    return ok;
};

const run = async () => {
    const apply = process.argv.includes("--apply");
    mkdirSync(backupDir, { recursive: true });

    let ok = true;
    for (const [nombre, id] of Object.entries(WORKFLOWS)) {
        if (!(await procesar(nombre, id, apply))) ok = false;
    }
    if (!ok) process.exit(1);
    console.log(apply
        ? "\nAplicado y verificado en los dos workflows. Ahora sí se puede dropear la columna en Supabase."
        : "\nDry-run completo: nada enviado.");
};

run().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
