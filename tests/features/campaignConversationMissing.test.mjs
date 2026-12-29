import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Importar el generador es seguro: su guard de arranque exige que
// `process.argv[1]` sea el propio generador, y aquí es este test. Si alguien
// relaja ese guard, correr los tests haría un PUT contra el n8n de producción.
import { buildWorkflow } from "../../scripts/n8n_followup_campaigns_workflow.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const migrationsDir = path.join(root, "supabase", "migrations");

/**
 * La última migración que declara algo. Se busca por contenido y no por nombre
 * de archivo a propósito: si alguien vuelve a crear `claim_due_followups` en una
 * migración posterior sin el anti-join, este test tiene que fallar.
 */
const lastMigrationDeclaring = (pattern, label) => {
    const declaring = readdirSync(migrationsDir)
        .filter((file) => file.endsWith(".sql"))
        .sort()
        .map((file) => ({ file, sql: readFileSync(path.join(migrationsDir, file), "utf8") }))
        .filter(({ sql }) => pattern.test(sql));

    assert.ok(declaring.length > 0, `Ninguna migración declara ${label}.`);
    return declaring[declaring.length - 1];
};

const readClaimMigration = () => lastMigrationDeclaring(
    /create\s+or\s+replace\s+function\s+public\.claim_due_followups/i,
    "public.claim_due_followups",
);

/**
 * Quita los comentarios de línea antes de buscar antipatrones.
 *
 * La migración EXPLICA en un comentario por qué no se castea a bigint, y ese
 * comentario contiene literalmente `conversation_id::bigint`. Sin esto, el test
 * se dispara contra su propia documentación y la única forma de calmarlo sería
 * borrar la explicación, que es justo lo que hay que conservar.
 */
const stripSqlComments = (sql) => sql.replace(/--[^\n]*/g, "");

const nodo = (workflow, nombre) => {
    const found = workflow.nodes.find((n) => n.name === nombre);
    assert.ok(found, `falta el nodo "${nombre}" en el workflow generado`);
    return found;
};

test("claim_due_followups excluye las conversaciones con lápida", () => {
    const { file, sql } = readClaimMigration();

    // Guarda anti-vacío: si el cuerpo de la función desapareciera, los asserts
    // de abajo podrían pasar por casualidad contra un comentario.
    assert.match(sql, /with businesses as/i, `${file}: no encuentro el cuerpo de la función; revisa el anclaje de este test.`);

    assert.match(
        sql,
        /from\s+cw\.conversation_source_tombstones/i,
        `${file} no consulta cw.conversation_source_tombstones. Sin ese anti-join, una conversación `
        + "borrada en Chatwoot se reclama cada 5 minutos hasta agotar la ventana de gracia, y otra vez "
        + "con step_2 y con el traspaso.",
    );

    // El anti-join va en `candidates`, no en `eligible`: en `eligible` ya se
    // habrían generado los tres pasos y solo se filtraría el reclamo.
    const candidates = sql.slice(sql.indexOf("candidates as"), sql.indexOf("due as"));
    assert.match(
        candidates,
        /not\s+exists\s*\(\s*select\s+1\s+from\s+cw\.conversation_source_tombstones/i,
        `${file}: el anti-join de lápidas no está dentro del CTE candidates.`,
    );
});

test("el casteo de conversation_id va de bigint a text y nunca al revés", () => {
    const { file, sql } = readClaimMigration();

    assert.match(
        sql,
        /chatwoot_conversation_id::text/i,
        `${file} debe comparar con chatwoot_conversation_id::text.`,
    );

    assert.doesNotMatch(
        stripSqlComments(sql),
        /conversation_id::bigint/i,
        `${file} castea conversation_id a bigint. `
        + "conversation_id es text libre: la primera fila no numérica lanza 22P02 y tumba la campaña de "
        + "TODOS los negocios a la vez. Un guardia `~ '^[0-9]+$'` no protege, porque dentro de un WHERE "
        + "con AND Postgres no garantiza el orden de evaluación.",
    );

    // La función tiene search_path = 'public', así que la tabla de otro esquema
    // debe ir calificada o no resuelve en tiempo de ejecución.
    assert.match(sql, /set\s+search_path\s+to\s+'public'/i, `${file}: cambió el search_path de la función.`);
});

test("release_followup_claim sigue aceptando solo tres estados", () => {
    const { file, sql } = lastMigrationDeclaring(
        /create\s+or\s+replace\s+function\s+public\.release_followup_claim/i,
        "public.release_followup_claim",
    );

    assert.match(
        sql,
        /p_status\s+not\s+in\s*\(\s*'sent'\s*,\s*'skipped'\s*,\s*'failed'\s*\)/i,
        `${file}: cambió la lista de estados permitidos. La conversación borrada se cierra con 'skipped' `
        + "a propósito: añadir un estado nuevo obliga a tocar el CHECK de n8n_followups_sent y cinco "
        + "archivos de frontend (CampaignSettingsClient degrada lo desconocido a 'claimed', que se pinta "
        + "como «En curso» — un borrado quedaría reportado como en progreso para siempre).",
    );
});

test("conversation_missing no está en el vocabulario de etapas elegibles", () => {
    // Esta es la invariante que sostiene todo el diseño: la etapa saca a la
    // conversación de la campaña PORQUE ningún negocio puede seleccionarla.
    // Si alguien la añade al CHECK "para completar el vocabulario", el cierre
    // automático deja de funcionar en silencio.
    const dominio = readFileSync(path.join(root, "src", "domain", "campaigns", "followUpCampaign.ts"), "utf8");
    assert.ok(
        !dominio.includes("conversation_missing"),
        "src/domain/campaigns/followUpCampaign.ts menciona conversation_missing. Si pasa a ser una etapa "
        + "elegible, un negocio podría seleccionarla y las conversaciones borradas volverían a la campaña.",
    );

    const { file, sql } = lastMigrationDeclaring(
        /organization_campaign_settings_eligible_stages/i,
        "el CHECK de eligible_stages",
    );
    const check = sql.slice(sql.indexOf("organization_campaign_settings_eligible_stages"));
    assert.ok(
        !check.slice(0, 600).includes("conversation_missing"),
        `${file}: conversation_missing entró en el vocabulario de eligible_stages.`,
    );
});

test("el workflow distingue un 404 de una caída de Chatwoot", () => {
    const workflow = buildWorkflow();
    const fetch = nodo(workflow, "Fetch Conversation State");
    const response = fetch.parameters?.options?.response?.response ?? {};

    assert.equal(response.fullResponse, true, "sin fullResponse no hay statusCode que mirar");
    assert.equal(response.neverError, true, "sin neverError un 404 hace saltar el nodo y se pierde el código");
    assert.ok(
        response.responseFormat === undefined,
        "responseFormat debe quedar sin fijar: con 'json', un 404 que devuelva text/html revienta al "
        + "parsear, el item llega sin statusCode y se trata como transitorio — justo lo contrario.",
    );

    const condiciones = JSON.stringify(nodo(workflow, "Conversation Deleted?").parameters.conditions);
    assert.match(condiciones, /statusCode/, "el IF de borrado debe mirar el código HTTP");
    assert.match(condiciones, /404/, "404 es el código que significa 'la borraron'");
    assert.doesNotMatch(
        condiciones,
        />=?\s*400/,
        "un rango abierto >= 400 metería los 5xx: durante un apagón de Chatwoot se darían por borradas "
        + "conversaciones VIVAS de todos los negocios a la vez.",
    );
});

test("con fullResponse, los IF leen de $json.body", () => {
    const workflow = buildWorkflow();
    const alcanzable = JSON.stringify(nodo(workflow, "Conversation Reachable?").parameters.conditions);
    const elegible = JSON.stringify(nodo(workflow, "Lead Still Eligible?").parameters.conditions);

    // Leer $json.id con fullResponse activo da "inalcanzable" SIEMPRE, en verde
    // y sin error: la campaña dejaría de escribir a nadie. Mismo patrón de fallo
    // silencioso que costó 8 horas el 2026-08-05.
    assert.match(alcanzable, /\$json\.body\?\.id/, "Conversation Reachable? debe leer $json.body?.id");
    assert.doesNotMatch(alcanzable, /\$json\.id\b/, "Conversation Reachable? sigue leyendo $json.id");
    assert.match(elegible, /\$json\.body\.meta/, "Lead Still Eligible? debe leer $json.body.meta");
    assert.doesNotMatch(elegible, /\$json\.meta/, "Lead Still Eligible? sigue leyendo $json.meta");
    assert.match(elegible, /\$json\.body\.labels/, "Lead Still Eligible? debe leer $json.body.labels");
    assert.doesNotMatch(elegible, /\$json\.labels/, "Lead Still Eligible? sigue leyendo $json.labels");
});

test("la conversación borrada tiene salida terminal, no reintento", () => {
    const workflow = buildWorkflow();

    const trasInalcanzable = workflow.connections["Conversation Reachable?"].main[1];
    assert.ok(
        trasInalcanzable.some((e) => e.node === "Conversation Deleted?"),
        "la salida falsa de Conversation Reachable? debe pasar por Conversation Deleted? antes de decidir",
    );
    assert.ok(
        !trasInalcanzable.some((e) => e.node === "Release Failed Claim"),
        "no se puede liberar como 'failed' a ciegas: 'failed' BORRA el reclamo y el tick siguiente "
        + "reclama lo mismo, en bucle cada 5 minutos.",
    );

    const borrada = workflow.connections["Conversation Deleted?"].main;
    assert.equal(borrada[0][0].node, "Mark Conversation Missing", "404 -> marcar la etapa");
    assert.equal(borrada[1][0].node, "Release Failed Claim", "el resto es transitorio -> reintentar");

    const marcar = nodo(workflow, "Mark Conversation Missing").parameters.query;
    assert.match(marcar, /update\s+public\.n8n_chat_histories/i);
    assert.match(
        marcar,
        /pipeline_stage\s*=\s*'conversation_missing'/,
        "cerrar el reclamo solo detiene ESTE paso; lo que saca la conversación de la campaña para "
        + "siempre es la etapa.",
    );
    assert.equal(
        workflow.connections["Mark Conversation Missing"].main[0][0].node,
        "Close Missing Claim",
        "tras marcar la etapa hay que cerrar el reclamo",
    );

    assert.match(nodo(workflow, "Close Missing Claim").parameters.query, /'skipped'/);
    assert.doesNotMatch(nodo(workflow, "Close Missing Claim").parameters.query, /'failed'/);
    assert.match(nodo(workflow, "Release Failed Claim").parameters.query, /'failed'/);
});

test("el workflow generado no tiene nodos duplicados ni perdidos", () => {
    const workflow = buildWorkflow();
    const nombres = workflow.nodes.map((n) => n.name);

    assert.equal(nombres.length, 16, "el workflow de Campañas son 16 nodos desde 2026-09-02");
    assert.equal(new Set(nombres).size, nombres.length, "hay nodos con el nombre repetido");

    // Todo destino de una conexión tiene que existir: un nombre mal escrito en
    // `connections` no da error al desplegar, simplemente corta la rama.
    for (const [origen, salidas] of Object.entries(workflow.connections)) {
        assert.ok(nombres.includes(origen), `la conexión sale de un nodo inexistente: "${origen}"`);
        for (const salida of salidas.main) {
            for (const destino of salida) {
                assert.ok(nombres.includes(destino.node), `"${origen}" apunta a un nodo inexistente: "${destino.node}"`);
            }
        }
    }
});

test("el reclamo reintenta ante un corte pasajero, igual que el flujo de producción", () => {
    // Producción lo tenía puesto a mano y el generador no lo sabía: cada regeneración lo quitaba sin avisar
    // (N8N_WORKFLOW.md §80). Lo versionado (n8n/workflows/campanas.json) también lo trae.
    const claim = buildWorkflow().nodes.find((node) => node.name === "Claim Due Follow-ups");
    assert.equal(claim.retryOnFail, true);
    const versioned = JSON.parse(readFileSync(new URL("../../n8n/workflows/campanas.json", import.meta.url), "utf8"));
    assert.equal(versioned.nodes.find((node) => node.name === "Claim Due Follow-ups").retryOnFail, true);
});
