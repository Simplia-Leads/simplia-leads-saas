/**
 * Bandejas y aprobaciones, fase 4: lo que no se ve en una prueba de reglas y rompe en producción sin ruido.
 *   1. `lead-workflow-api` admite `x-acting-for-user`, está en las dos listas de view-as y se despliega con el
 *      `verify_jwt` por defecto (es una función de usuario).
 *   2. Cada acción de las reglas tiene su rama en la función y su llamada en el cliente.
 *   3. Las migraciones no abren las tablas nuevas: RLS, `revoke`, sin TRUNCATE, `on conflict` con su predicado.
 *   4. El webhook de Chatwoot regresa al lead del Historial sin bloquear el mensaje, y el navegador nunca lee las
 *      tablas nuevas con `supabase.from`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const { ACTING_FOR_EDGE_FUNCTIONS, ACTING_FOR_HEADER, shouldAttachActingForHeader } = jiti("../../src/lib/adminViewContext.ts");
const { LEAD_WORKFLOW_ACTIONS, APPROVAL_TYPES } = jiti("../../supabase/functions/_shared/lead-workflow-rules.ts");

const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const strip = (sql) => sql.replace(/--[^\n]*/g, "");

const test = (name, fn) => {
    try {
        fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

const FUNCTION = "lead-workflow-api";
const api = read("supabase", "functions", FUNCTION, "index.ts");
const SCHEMA_FILE = "20261216100000_lead_history_and_approvals.sql";
const DATA_FILE = "20261216110000_lead_history_data_migration.sql";
const schema = strip(read("supabase", "migrations", SCHEMA_FILE));
const data = strip(read("supabase", "migrations", DATA_FILE));

test("la función admite el encabezado «a nombre de» y el navegador se lo manda", () => {
    const allow = api.match(/"Access-Control-Allow-Headers":\s*[`"]([^`"]+)[`"]/)?.[1] ?? "";
    assert.ok(allow.includes(ACTING_FOR_HEADER) || allow.includes("${ACTING_FOR_HEADER}"), "falta el encabezado en el CORS");
    assert.ok(ACTING_FOR_EDGE_FUNCTIONS.includes(FUNCTION));
    assert.equal(shouldAttachActingForHeader(`https://x.supabase.co/functions/v1/${FUNCTION}`), true);
    assert.match(api, /decideLeadActorForLead\(/);
});

test("el navegador manda las cabeceras de «Entrar como administrador» a la función", () => {
    const supabase = read("src", "lib", "supabase.ts");
    const list = supabase.match(/ADMIN_VIEW_EDGE_FUNCTIONS[^=]*=\s*\[([\s\S]*?)\]/)?.[1] ?? "";
    assert.match(list, /"lead-workflow-api"|'lead-workflow-api'/);
});

test("es una función de usuario: ninguna lista de cron ni de `--no-verify-jwt` la incluye", () => {
    const plan = read("scripts", "pruebas", "project-setup-plan.mjs");
    const service = plan.match(/SERVICE_CALLER_FUNCTIONS[^=]*=\s*\[([\s\S]*?)\]/)?.[1] ?? "";
    assert.ok(!service.includes(FUNCTION), "no la llama un cron");
    assert.doesNotMatch(api, /verifyServiceCaller/, "no autoriza como servicio: la sesión del usuario manda");
});

test("cada acción de las reglas tiene su rama en la función y su llamada en el cliente", () => {
    const client = read("src", "infrastructure", "supabase", "LeadWorkflowClient.ts");
    // Las 11 acciones de un lead entran por `isLeadWorkflowAction` y por el cliente genérico `performLeadAction`.
    assert.match(api, /isLeadWorkflowAction\(action\)/);
    assert.match(client, /performLeadAction/);
    assert.equal(LEAD_WORKFLOW_ACTIONS.length, 11);
    for (const action of ["list_approvals", "approval_counts", "decide_approval", "sync_history_mirror"]) {
        assert.match(api, new RegExp(`action === "${action}"`), `${action} en la función`);
        assert.match(client, new RegExp(`'${action}'`), `${action} en el cliente`);
    }
    // Todo lo que se ejecuta con auditoría deja su acción en el registro del negocio.
    for (const action of LEAD_WORKFLOW_ACTIONS) {
        assert.match(api, new RegExp(`${action}:\\s*"lead_${action}"`), `${action} no se audita con su nombre`);
        const label = read("src", "domain", "audit", "organizationActionLabels.ts");
        assert.match(label, new RegExp(`lead_${action}\\b`), `falta la etiqueta de actividad de lead_${action}`);
    }
    for (const action of ["lead_approval_decided", "lead_approval_rejected", "lead_sync_history_mirror"]) {
        assert.match(api, new RegExp(action));
        assert.match(read("src", "domain", "audit", "organizationActionLabels.ts"), new RegExp(action));
    }
});

test("los tipos de solicitud de la base y los del código son los mismos", () => {
    const list = schema.match(/create table if not exists public\.lead_approval_requests[\s\S]*?type in \(([\s\S]*?)\)\)/)?.[1] ?? "";
    const inSql = [...list.matchAll(/'([a-z_]+)'/g)].map((match) => match[1]).sort();
    assert.deepEqual(inSql, [...APPROVAL_TYPES].sort());
});

test("las tablas nuevas tienen RLS y nadie de la app las toca: revoke total y sin políticas", () => {
    for (const table of ["lead_history_entries", "lead_approval_requests"]) {
        assert.match(schema, new RegExp(`alter table public\\.${table} enable row level security`), `${table} sin RLS`);
        assert.match(schema, new RegExp(`revoke all on table public\\.${table} from anon, authenticated`), `${table} sin revoke`);
        assert.doesNotMatch(schema, new RegExp(`create policy[^;]*public\\.${table}`, "i"), `${table} con política: se lee por función`);
        assert.doesNotMatch(schema, new RegExp(`grant[^;]*on (table )?public\\.${table}[^;]*to[^;]*(anon|authenticated)`, "i"), `${table} concedida`);
    }
});

test("ninguna migración nueva concede TRUNCATE ni ALL a la app", () => {
    for (const sql of [schema, data]) {
        assert.doesNotMatch(sql, /grant[^;]*\btruncate\b/i);
        assert.doesNotMatch(sql, /grant\s+all[^;]*to[^;]*(anon|authenticated)/i);
    }
});

test("cada función interna es solo de service_role y revoca a public, anon y authenticated", () => {
    const names = [...schema.matchAll(/create or replace function public\.(lead_workflow_[a-z_]+)\(([^)]*)\)/g)];
    assert.ok(names.length >= 6, "se encontraron las funciones internas");
    for (const [, name] of names) {
        assert.match(schema, new RegExp(`revoke all on function public\\.${name}\\([^)]*\\) from public, anon, authenticated`), `${name}: sin revoke`);
        assert.match(schema, new RegExp(`grant execute on function public\\.${name}\\([^)]*\\) to service_role;`), `${name}: sin grant a service_role`);
        assert.doesNotMatch(schema, new RegExp(`grant execute on function public\\.${name}\\([^)]*\\) to[^;]*(authenticated|anon)`), `${name}: abierta a la app`);
    }
    // Las que corren como el dueño lo anuncian y fijan su search_path.
    const secdef = schema.match(/create or replace function public\.lead_workflow_[\s\S]*?\$\$;/g) ?? [];
    for (const body of secdef.filter((fn) => !fn.includes("safe_date"))) {
        assert.match(body, /security definer/);
        assert.match(body, /set search_path = public/);
        assert.match(body, /coalesce\(auth\.role\(\), 'service_role'\) <> 'service_role'/, "el candado acepta a la base directa y rechaza al resto");
    }
});

test("todo `on conflict` sobre un índice parcial lleva su predicado (42P10)", () => {
    // El Historial: una sola entrada abierta por lead.
    assert.match(schema, /on conflict \(organization_id, conversation_id\) where returned_at is null\s+do update/);
    // La asignación tiene llave completa, sin predicado.
    assert.match(schema, /on conflict \(organization_id, conversation_id\) do update/);
    // Y la migración de datos usa `on conflict do nothing` (sin objetivo): cubre las dos llaves únicas parciales.
    assert.match(data, /on conflict do nothing/);
    assert.doesNotMatch(data, /on conflict \(organization_id, conversation_id\) do/);
});

test("la migración de datos no toca Chatwoot ni manda correos, y se puede repetir", () => {
    assert.doesNotMatch(data, /net\.http_post|pg_net|http_post/i);
    assert.doesNotMatch(data, /enqueue_lead_team_notice|handoff_email|send_email|ses_email/i);
    assert.match(data, /on conflict do nothing/);
    assert.doesNotMatch(data, /\bdelete from\b|\btruncate\b|\bdrop table\b/i, "no borra datos");
});

test("el Historial viejo no se rompe: la vieja firma se borra exacta y la RPC sigue admitiendo a la pantalla actual", () => {
    assert.match(schema, /drop function if exists public\.lead_history\(uuid, timestamptz, timestamptz, integer\);/);
    assert.match(schema, /create or replace function public\.leads_to_attend\(p_organization_id uuid, p_days integer default 30, p_limit integer default 200\)/);
    assert.match(schema, /grant execute on function public\.leads_to_attend\(uuid, integer, integer\) to authenticated, service_role/);
    assert.match(schema, /grant execute on function public\.lead_history\(uuid, timestamptz, timestamptz, integer\) to authenticated, service_role/);
});

test("el webhook regresa al lead del Historial en un mensaje entrante, sin bloquear la entrega", () => {
    const webhook = read("supabase", "functions", "chatwoot-label-webhook", "index.ts");
    const at = webhook.indexOf("returnHistoryLeadOnCustomerMessage(");
    assert.ok(at > 0);
    const around = webhook.slice(Math.max(0, at - 400), at + 700);
    assert.match(around, /try\s*\{/);
    assert.match(around, /catch \(returnError\)/);
    const incoming = webhook.indexOf("if (isIncomingMessage)");
    assert.ok(incoming > 0 && incoming < at, "solo con mensajes entrantes");
    // Antes de la entrega duradera: un fallo aquí no puede quitarle el mensaje al asistente.
    assert.ok(at < webhook.indexOf("bot_event_deliveries", at), "va antes de encolar la entrega");
});

test("el navegador no lee las tablas nuevas: pasa por la función, por `lead_history` o por `lead_previous_lead`", () => {
    const offenders = [];
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (/\.(ts|tsx)$/.test(entry.name) && /\.from\(\s*["'`]lead_(history_entries|approval_requests)["'`]/.test(fs.readFileSync(full, "utf8"))) {
                offenders.push(path.relative(root, full));
            }
        }
    };
    walk(path.join(root, "src"));
    assert.deepEqual(offenders, []);
});

test("el puerto y el cliente no dependen de la pantalla ni del navegador salvo por Supabase", () => {
    const ports = read("src", "application", "lead-workflow", "ports.ts");
    assert.doesNotMatch(ports, /from "@\/(features|infrastructure|components|shared|lib)/);
    assert.doesNotMatch(ports, /from ["']react/);
    const client = read("src", "infrastructure", "supabase", "LeadWorkflowClient.ts");
    assert.doesNotMatch(client, /from ['"]@\/features/);
    assert.doesNotMatch(client, /\.from\(/, "ningún supabase.from en el cliente");
});

test("Aprobaciones: Simplia decide a nombre del administrador que eligió y la fila guarda quién pulsó (2026-12-27)", () => {
    const branch = api.slice(api.indexOf("const decider = await decideActor(null);"));
    assert.ok(branch.length < api.length, "decide_approval resuelve a nombre de quién decide");
    assert.match(branch, /if \(!decider\.ok\) \{\s*return fail\(decider\.status, decider\.error, \{ code: decider\.status === 409 \? "acting_for_required" : "acting_for_invalid" \}\);/);
    assert.match(branch, /const decidedBy = decider\.creditedUserId;\s*const decidedActorUserId = decider\.onBehalfOfUserId \? caller\.userId : null;/);
    assert.match(branch, /decided_by: decidedBy,\s*decided_actor_user_id: decidedActorUserId,/);
    // Al deshacer (la ejecución falló) se limpian las dos.
    assert.equal((api.match(/decided_by: null, decided_actor_user_id: null/g) ?? []).length, 2);
    // Actividad: «Simplia, en nombre de X» en aprobar y en rechazar.
    assert.ok((branch.match(/\(\) => asDecider\(async \(\) => \{/g) ?? []).length >= 2, "las dos decisiones se registran a nombre del administrador");
    const migration = read("supabase", "migrations", "20261227120000_simplia_como_administrador.sql");
    assert.match(migration, /add column if not exists decided_actor_user_id uuid references auth\.users\(id\) on delete set null/);
    assert.match(migration, /m\.role in \('company_owner', 'company_admin', 'project_admin'\)/);
});
