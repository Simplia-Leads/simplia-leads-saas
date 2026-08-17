/**
 * ARREGLO: el flujo de REUNIONES ignora por completo el cupo del onboarding.
 *
 *   node scripts/n8n_fix_reuniones_capacity.mjs --dry-run
 *   node scripts/n8n_fix_reuniones_capacity.mjs --apply
 *
 * El nodo "Does that appointment already exist?" de reuniones es un EXISTS pelado:
 *
 *     SELECT EXISTS (SELECT 1 FROM public.scheduled_appointments sa
 *       WHERE sa.bre_project_id = ... AND sa.status = 'scheduled'
 *         AND sa.appointment_date = ... AND sa.appointment_time = ...) AS exists;
 *
 * No mira `capacity_per_slot`, asi que **se comporta siempre como cupo 1**: en
 * cuanto hay UNA reunion en el bloque, rechaza a cualquier otro solicitante.
 *
 * Citas si lo hace bien — cuenta la ocupacion y compara contra el cupo:
 *
 *     select (capacity > 0 and booked >= capacity) as exists
 *
 * CASO REAL: Muebles Valencia tiene `capacity_per_slot = 3` y rechaza al segundo
 * solicitante de un bloque teniendo dos huecos libres. Ciudaris no lo nota
 * porque su cupo es 1, que es justo lo que este nodo asume — por eso nunca salio
 * en las pruebas manuales.
 *
 * Son TRES ediciones, porque reuniones ni siquiera trae el dato:
 *
 *   1. `Resolve Business`  ->  selecciona `capacity_per_slot` (ya hace el join a
 *      bre.agenda_configs, solo faltaba pedir la columna).
 *   2. `Variables`         ->  lo propaga, igual que hace citas.
 *   3. `Does that appointment already exist?` -> pasa a contar.
 *
 * Diferencias con la consulta de citas, deliberadas:
 *   - SIN `agency`: en reuniones no hay sedes fisicas.
 *   - `EXTRACT_CONFIRMATION_TEMPLATE` emite ANIDADO bajo `.output` en reuniones y
 *     PLANO en citas (N8N_WORKFLOW.md 268), asi que la expresion NO se puede
 *     copiar tal cual entre flujos.
 *
 * (De paso: N8N_WORKFLOW.md afirma que `Resolve Business` y `Variables` son
 * "identicos byte a byte" entre los dos workflows. Ya no lo son.)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOST = process.env.N8N_HOST || "https://primary-production-407f7.up.railway.app";
const KEY = process.env.N8N_API_KEY;
if (!KEY) { console.error("Falta N8N_API_KEY."); process.exit(2); }

const ID = "wPpki2jnvFZNInw3";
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

const abortar = (msg) => { console.error(`ABORTA: ${msg}`); process.exit(1); };

// Ancla estable en el SELECT: el comentario largo sobre la zona horaria real.
const ANCLA_SQL = "  coalesce(ac.timezone, sh.timezone, 'America/Guayaquil') as business_timezone,";
const NUEVO_SQL = "  -- Cupos por bloque configurados en el onboarding. Sin esta columna el nodo\n"
    + "  -- \"Does that appointment already exist?\" no puede contar y se comporta como\n"
    + "  -- si el cupo fuera 1 siempre, rechazando solicitantes con huecos libres.\n"
    + "  coalesce(ac.capacity_per_slot, 1) as capacity_per_slot,\n"
    + ANCLA_SQL;

const CONSULTA_CUPO = `with slot_capacity as (
  select greatest(coalesce(nullif('{{ $('Variables').first().json.capacity_per_slot }}', '')::int, 1), 0) as capacity
),
slot_count as (
  select count(*) as booked
  from public.scheduled_appointments sa
  where sa.bre_project_id = '{{ $('Variables').first().json.project_id }}'::uuid
    and sa.status = 'scheduled'
    and sa.appointment_date = nullif('{{ $('EXTRACT_CONFIRMATION_TEMPLATE').item.json.output.appointment_date }}', '')::date
    and sa.appointment_time = nullif('{{ $('EXTRACT_CONFIRMATION_TEMPLATE').item.json.output.appointment_time }}', '')::time
)
select (slot_capacity.capacity > 0 and slot_count.booked >= slot_capacity.capacity) as exists
from slot_capacity, slot_count;`;

const aplicar = process.argv.includes("--apply");
mkdirSync(backupDir, { recursive: true });

const wf = await api("GET", `/workflows/${ID}`);
const nodo = (nombre) => wf.nodes.find((n) => n.name === nombre) || abortar(`no existe el nodo "${nombre}"`);

const resolve = nodo("Resolve Business");
const variables = nodo("Variables");
const gate = nodo("Does that appointment already exist?");

// --- Asserts ANTES de tocar nada -------------------------------------------
const yaArreglado = /capacity_per_slot/.test(resolve.parameters.query || "")
    && /capacity_per_slot/.test(JSON.stringify(variables.parameters || {}))
    && /slot_capacity/.test(gate.parameters.query || "");
if (yaArreglado) { console.log("reuniones: ya arreglado"); process.exit(0); }

if ((resolve.parameters.query || "").split(ANCLA_SQL).length - 1 !== 1) {
    abortar(`se esperaba exactamente 1 ancla en Resolve Business y hay ${(resolve.parameters.query || "").split(ANCLA_SQL).length - 1}`);
}
if (!/left join bre\.agenda_configs/.test(resolve.parameters.query || "")) {
    abortar("Resolve Business ya no hace join a bre.agenda_configs; la columna no existiria");
}
if (!/SELECT EXISTS/i.test(gate.parameters.query || "")) {
    abortar(`el gate no tiene la forma esperada: ${String(gate.parameters.query).slice(0, 120)}`);
}
// La forma anidada es lo que distingue reuniones de citas. Si dejara de serlo,
// esta consulta leeria undefined y el cupo volveria a no aplicarse, en silencio.
if (!/\.output\.appointment_date/.test(gate.parameters.query || "")) {
    abortar("el gate de reuniones ya no lee EXTRACT_CONFIRMATION_TEMPLATE anidado bajo .output; revisar antes de seguir");
}

const asignaciones = variables.parameters?.assignments?.assignments;
if (!Array.isArray(asignaciones)) abortar("no se pueden leer las asignaciones del nodo Variables");
const projectId = asignaciones.find((a) => a.name === "project_id") || abortar("Variables no define project_id");

writeFileSync(path.join(backupDir, `reuniones_pre_capacity_${Date.now()}.json`), JSON.stringify(wf, null, 2), "utf8");

// --- Las tres ediciones ------------------------------------------------------
resolve.parameters.query = resolve.parameters.query.replace(ANCLA_SQL, NUEVO_SQL);
asignaciones.splice(asignaciones.indexOf(projectId) + 1, 0, {
    id: "capacity-per-slot-reuniones",
    name: "capacity_per_slot",
    value: '={{ $("Resolve Business").first().json.capacity_per_slot }}',
    type: "string",
});
gate.parameters.query = CONSULTA_CUPO;

console.log("reuniones: Resolve Business selecciona capacity_per_slot");
console.log("reuniones: Variables lo propaga");
console.log("reuniones: el gate pasa a CONTAR la ocupacion contra el cupo");

if (!aplicar) { console.log("  (dry-run: no se envia nada)"); process.exit(0); }

await api("PUT", `/workflows/${ID}`, {
    name: wf.name, nodes: wf.nodes, connections: wf.connections,
    settings: { executionOrder: "v1" },
});

// --- Verificacion posterior --------------------------------------------------
const after = await api("GET", `/workflows/${ID}`);
const q = after.nodes.find((n) => n.name === "Does that appointment already exist?")?.parameters?.query || "";
const rb = after.nodes.find((n) => n.name === "Resolve Business")?.parameters?.query || "";
const vs = JSON.stringify(after.nodes.find((n) => n.name === "Variables")?.parameters || {});

const ok = /slot_capacity/.test(q)
    && /\.output\.appointment_date/.test(q)
    && !/sa\.agency/.test(q)                       // reuniones no tiene sedes
    && /capacity_per_slot/.test(rb)
    && /capacity_per_slot/.test(vs)
    && after.active === true
    && after.settings?.binaryMode === "separate"
    && after.nodes.length === wf.nodes.length;     // no se creo ni perdio ningun nodo

console.log(`  ${ok ? "OK  aplicado y verificado" : "MAL verificacion posterior"}`);
if (!ok) process.exit(1);
