/**
 * Las lecturas de PostgREST vuelven completas y en un orden que no cambia entre páginas (2026-12-28).
 *
 * PostgREST devuelve como máximo 1000 filas por petición y no avisa de que recortó. Y con un orden con empates (solo
 * una fecha), una fila del borde de dos páginas sale dos veces o ninguna. Así se perdían en silencio la tendencia
 * histórica y el historial de etiquetas del dashboard, los mensajes de una conversación larga y las supresiones de
 * campañas; y se repetían o saltaban filas entre páginas en los destinatarios y candidatos de una campaña, la
 * bitácora, el historial de conversaciones y los reportes. Las reglas, leídas con el parser de TypeScript
 * (scripts/lib/postgrest-reads.mjs):
 *   1. Todo `.range(` —en src/ y en supabase/functions/— termina su orden en una llave única de lo que lee (UNIQUE_KEYS).
 *   2. En src/, ningún `.range(` dentro de un bucle: las lecturas completas van por readAllPages.
 *   3. En src/, toda lectura sin límite —de una tabla, o de una función SQL que devuelve filas— es de algo que no
 *      crece (BOUNDED_BY_NATURE), con su motivo.
 *   4. supabase/functions/_shared/read-all-pages.ts es copia exacta de src/infrastructure/supabase/readAllPages.ts.
 * En las funciones del servidor hay bucles de paginación a propósito (el archivo procesa y escribe página por página;
 * Meta corta en un número de páginas): ahí vale la regla 1. Sus lecturas sin límite siguen pendientes de revisar
 * (PROJECT_STATUS.md, «Pendiente y planeado»).
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { postgrestQueries, setReturningFunctions } from "../../scripts/lib/postgrest-reads.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

/**
 * Con qué columna puede terminar el orden de una consulta paginada, por destino de `.from`/`.rpc` tal como está
 * escrito, o `archivo#destino` si el destino es una variable. Antes de agregar uno, comprueba en su migración que esa
 * columna es única dentro de lo que filtra la consulta.
 */
const UNIQUE_KEYS = Object.freeze({
    "CW_DATA_PLANE.conversations": ["chatwoot_conversation_id"], // llave (organization_id, chatwoot_conversation_id)
    'tenantTableName("conversations_current")': ["chatwoot_conversation_id"],
    "CW_DATA_PLANE.messages": ["chatwoot_message_id"], // llave (organization_id, chatwoot_message_id)
    messages_v2: ["chatwoot_message_id"],
    "CW_DATA_PLANE.labelEvents": ["id"], // llave (organization_id, id)
    lead_assignments: ["conversation_id"], // unique (organization_id, conversation_id), y la consulta filtra por negocio
    lead_ad_attribution_list: ["conversation_id"], // una fila por conversación: la llave de lead_ad_attributions
    campaign_conversation_candidates: ["chatwoot_conversation_id"], // una fila por conversación
    campaign_email_candidates: ["chatwoot_conversation_id"],
    campaign_recipients: ["id"],
    campaign_suppressions: ["id"],
    organization_action_log: ["id"],
    audit_events: ["id"],
    lead_approval_requests: ["id"],
    mkt_contacts: ["id"],
    whatsapp_pricing_countries: ["country_code"], // llave primaria
    whatsapp_message_prices: ["id"],
    // Las cuatro tablas que archiva (SOURCE_TABLES) tienen llave `id`.
    "supabase/functions/archive-onboarding-live-data/index.ts#table": ["id"],
});

/**
 * Lo que el navegador lee sin límite a propósito: no crece con el uso, o el SQL ya corta. Cualquier otra lectura sin
 * `.range`/`.limit`/`.single`/`.maybeSingle` falla aquí: lo que crece se lee con readAllPages o por páginas.
 */
const BOUNDED_BY_NATURE = Object.freeze({
    "CW_DATA_PLANE.inboxes": "las bandejas de la cuenta de Chatwoot: decenas",
    "CW_DATA_PLANE.labels": "el catálogo de etiquetas de la cuenta: decenas",
    "CW_DATA_PLANE.attributeDefinitions": "los atributos definidos en Chatwoot: decenas",
    automated_reports: "los reportes programados del negocio: pocos",
    whatsapp_templates: "las plantillas de WhatsApp del negocio: decenas",
    email_templates: "las plantillas de correo del negocio: decenas",
    campaign_imports: "los Excel cargados a una campaña",
    lead_sql_classifications: "la historia de un solo lead",
    lead_appointment_status_events: "la historia de un solo lead",
    lead_qualifying_answers: "las respuestas de un solo lead",
    n8n_alert_recipients: "los destinatarios de las alertas de Simplia: pocos",
    subscription_plans: "los planes de Simplia: pocos",
    // Funciones SQL que devuelven filas (PostgREST también las corta en 1000).
    campaign_stats: "una fila por campaña (la lista lee 500 como máximo)",
    get_my_mfa_status: "los factores MFA de la persona",
    list_internal_staff_mfa_status: "el personal interno de Simplia",
    list_my_sessions: "las sesiones de la persona",
    lead_ad_campaign_outcomes: "una fila por campaña de Meta",
    lead_assignment_advisors: "una fila por asesor del negocio",
    lead_history: "el SQL corta en p_limit (500 por defecto)",
    leads_to_attend: "el SQL corta en p_limit (200 por defecto)",
    lead_previous_lead: "el SQL devuelve una fila (limit 1)",
    organization_catalog_products: "el catálogo, con su tope de billing_settings.bre_catalog_limits",
    organization_member_identity_history: "los cambios de nombre o correo del equipo",
    organization_member_names: "una fila por miembro del equipo",
    qualification_question_dropoff: "una fila por pregunta del árbol",
    qualification_question_dropoff_leads: "el SQL corta en p_limit (200 por defecto)",
    qualified_leads_evidence: "los SQL de un período de facturación: cientos como máximo",
    search_human_appointments: "el SQL corta en 20",
    team_lead_performance: "una fila por miembro del equipo y el total",
});

const codeFiles = (dir) => {
    const found = [];
    const walk = (current) => {
        for (const name of readdirSync(current)) {
            const path = join(current, name);
            if (statSync(path).isDirectory()) {
                if (name !== "node_modules") walk(path);
            } else if (/\.tsx?$/.test(name) && !name.endsWith(".d.ts") && name !== "database.types.ts") {
                found.push(path);
            }
        }
    };
    walk(join(ROOT, dir));
    return found;
};

const queriesIn = (dir) => codeFiles(dir).flatMap((path) => {
    const file = relative(ROOT, path).replace(/\\/g, "/");
    return postgrestQueries(readFileSync(path, "utf8"), file).map((query) => ({ ...query, file }));
});

const SRC = queriesIn("src");
const FUNCTIONS = queriesIn("supabase/functions");
const SET_RETURNING = setReturningFunctions(readdirSync(join(ROOT, "supabase", "migrations"))
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => [name, readFileSync(join(ROOT, "supabase", "migrations", name), "utf8")]));

const uniqueKeysFor = (query) => UNIQUE_KEYS[`${query.file}#${query.target}`] ?? UNIQUE_KEYS[query.target];
const readsRows = (query) => (query.source === "from" ? query.select && !query.write : SET_RETURNING.has(String(query.target).toLowerCase()));
const unboundedReads = SRC.filter((query) => readsRows(query) && !query.bounded);

test("toda consulta paginada termina su orden en una llave única de lo que lee", () => {
    const problems = [];
    for (const query of [...SRC, ...FUNCTIONS].filter((item) => item.range)) {
        const keys = uniqueKeysFor(query);
        const last = query.orders.at(-1);
        if (!keys) {
            problems.push(`${query.file}:${query.line}: ${query.target} no está en UNIQUE_KEYS. Comprueba en su migración qué columnas son únicas y decláralas.`);
        } else if (!keys.includes(last)) {
            problems.push(`${query.file}:${query.line}: ${query.target} pagina ordenando por [${query.orders.join(", ")}]. Agrega al final .order("${keys[0]}"): con empates, una fila del borde de dos páginas sale dos veces o ninguna.`);
        }
    }
    assert.deepEqual(problems, []);
});

test("en src/ ninguna paginación va dentro de un bucle: las lecturas completas usan readAllPages", () => {
    const loops = SRC.filter((query) => query.range && query.inLoop)
        .map((query) => `${query.file}:${query.line}: ${query.target}. Usa readAllPages (src/infrastructure/supabase/readAllPages.ts).`);
    assert.deepEqual(loops, []);
});

test("en src/ toda lectura sin límite es de algo que no crece, con su motivo", () => {
    const problems = unboundedReads.filter((query) => !BOUNDED_BY_NATURE[query.target])
        .map((query) => `${query.file}:${query.line}: lee ${query.target} sin límite y PostgREST corta en 1000 filas sin avisar. Léelo con readAllPages, por páginas de la pantalla o, si no crece, agrégalo a BOUNDED_BY_NATURE con su motivo.`);
    assert.deepEqual(problems, []);
});

test("las listas de esta prueba no tienen entradas muertas", () => {
    const usedKeys = new Set([...SRC, ...FUNCTIONS].filter((query) => query.range)
        .flatMap((query) => [`${query.file}#${query.target}`, query.target]));
    const usedBounded = new Set(unboundedReads.map((query) => query.target));
    const dead = [
        ...Object.keys(UNIQUE_KEYS).filter((key) => !usedKeys.has(key)).map((key) => `UNIQUE_KEYS: ${key}`),
        ...Object.keys(BOUNDED_BY_NATURE).filter((key) => !usedBounded.has(key)).map((key) => `BOUNDED_BY_NATURE: ${key}`),
    ];
    assert.deepEqual(dead, [], "ya nadie lee eso así: bórralo de la lista");
});

test("la copia de Deno de readAllPages es exacta", () => {
    const read = (...parts) => readFileSync(join(ROOT, ...parts), "utf8").replace(/\r\n/g, "\n");
    assert.equal(
        read("supabase", "functions", "_shared", "read-all-pages.ts"),
        read("src", "infrastructure", "supabase", "readAllPages.ts"),
    );
});

// El analizador, con el código de antes del arreglo: las reglas lo habrían atrapado.
test("el analizador ve las lecturas de antes del arreglo", () => {
    const oldLabelEvents = `
        const { data, error } = await supabase.schema("cw").from(CW_DATA_PLANE.labelEvents).select("*").order("occurred_at", { ascending: true });`;
    assert.deepEqual(postgrestQueries(oldLabelEvents).map(({ target, bounded }) => ({ target, bounded })),
        [{ target: "CW_DATA_PLANE.labelEvents", bounded: false }]);

    const oldDashboardLoop = `
        async function load() {
            while (true) {
                let query = supabase.schema("cw").from(CW_DATA_PLANE.conversations).select("*", { count: "exact" });
                if (params.sinceIso) query = query.gte("created_at_chatwoot", params.sinceIso);
                const { data, error, count } = await query.order("created_at_chatwoot", { ascending: false }).range(from, to);
                if (rows.length < pageSize) break;
            }
        }`;
    assert.deepEqual(postgrestQueries(oldDashboardLoop).map(({ target, range, inLoop, orders, bounded }) => ({ target, range, inLoop, orders, bounded })),
        [{ target: "CW_DATA_PLANE.conversations", range: true, inLoop: true, orders: ["created_at_chatwoot"], bounded: true }]);
});

test("el analizador lee la consulta entera y nada más", () => {
    // Una consulta armada en varias sentencias es una sola, con los órdenes de la base y de la continuación.
    const built = `
        const page = async () => {
            let query = supabase.from("t").select("*").order("created_at");
            if (x) query = query.eq("a", 1);
            return await query.order("id").range(0, 9);
        };`;
    assert.deepEqual(postgrestQueries(built).map(({ target, range, bounded, orders }) => ({ target, range, bounded, orders })),
        [{ target: "t", range: true, bounded: true, orders: ["created_at", "id"] }]);

    // Dentro de un comentario o de un texto no hay consulta.
    assert.deepEqual(postgrestQueries(`// supabase.from("x").select("*")\nconst s = 'supabase.from("y").select("*")';`), []);

    // Solo el conteo (`head: true`) no trae filas, ni por tabla ni por función SQL.
    const counts = `
        await supabase.from("t").select("*", { count: "exact", head: true });
        await supabase.rpc("f", { a: 1 }, { count: "exact", head: true });`;
    assert.deepEqual(postgrestQueries(counts).map(({ target, bounded }) => ({ target, bounded })),
        [{ target: "t", bounded: true }, { target: "f", bounded: true }]);

    // La página que pide readAllPages vive en un callback: aunque readAllPages se llame dentro de un bucle, no es un
    // bucle de paginación escrito a mano.
    const callback = `
        for (const id of ids) {
            await readAllPages((from, to) => supabase.from("t").select("*").eq("id", id).order("id").range(from, to));
        }`;
    assert.deepEqual(postgrestQueries(callback).map(({ range, inLoop }) => ({ range, inLoop })), [{ range: true, inLoop: false }]);

    // Un destino escrito con `as` se lee sin el `as`.
    assert.equal(postgrestQueries(`supabase.from(tenantTableName("conversations_current") as never).select("*").limit(1);`)[0].target,
        'tenantTableName("conversations_current")');
});

test("una función SQL devuelve filas según su última definición", () => {
    const sets = setReturningFunctions([
        ["1.sql", "create or replace function public.a(p int) returns table (x int) language sql as $$ select 1 $$;"],
        ["2.sql", "create function b(p_filters jsonb default '{}'::jsonb) returns setof public.t language sql as $$ select * from t $$;"],
        ["3.sql", "create or replace function public.c() returns jsonb language sql as $$ select '{}'::jsonb $$;"],
        ["4.sql", "create or replace function public.a(p int) returns jsonb language sql as $$ select '{}'::jsonb $$;"],
    ]);
    assert.deepEqual([...sets].sort(), ["b"]);
});
