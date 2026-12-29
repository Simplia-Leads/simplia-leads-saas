/**
 * Define el workflow n8n "Follow-up Campaigns SaaS" (módulo Campañas → seguimiento
 * automático) y lo actualiza por la API pública, buscándolo por su ID.
 *
 * Por qué el workflow se genera desde el repo y no se dibuja a mano: los
 * workflows viven fuera del control de versiones y una edición manual ya rompió
 * el bot una vez sin que nadie se enterara (N8N_WORKFLOW.md §9.1). Teniendo la
 * definición aquí, `npm run verify:n8n` puede comprobar que lo desplegado sigue
 * siendo esto.
 *
 * La lógica de negocio NO está aquí: vive entera en
 * `public.claim_due_followups()` (migración 20260805120000). Este workflow solo
 * recorre lo que esa función devuelve, comprueba en Chatwoot que el lead siga
 * siendo elegible, envía y cierra el reclamo.
 *
 * Entornos (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): lo que se genera tiene la forma de producción;
 * en pruebas se arma con scripts/n8n/environment-variant.mjs (credencial y flujo de errores de pruebas).
 *
 * Uso (la llave: N8N_API_KEY o N8N_API_TOKEN del proceso, o N8N_API_KEY de .env.qa; en pruebas, de
 * .env.pruebas.local):
 *   node scripts/n8n_followup_campaigns_workflow.mjs [--env=pruebas]   compara con lo vivo, no escribe («al día» o el plan)
 *   node scripts/n8n_followup_campaigns_workflow.mjs --env=pruebas --apply
 *   node scripts/n8n_followup_campaigns_workflow.mjs --env=produccion --confirmar-produccion --apply
 *   node scripts/n8n_followup_campaigns_workflow.mjs --restore=scripts/.n8n_backups/<archivo>.json --env=<entorno> [...] --apply
 *
 * NUNCA crea un flujo: si el id no existe, se detiene. Activarlo o desactivarlo es una decisión aparte
 * y manual, y este generador respeta el estado que tenga. Conserva las sticky notes vivas, guarda un
 * respaldo antes de escribir y relee lo escrito (scripts/n8n/generated-workflow.mjs).
 */

import { readFileSync } from "node:fs";

import { resolveScriptEnvironment } from "./lib/environment.mjs";
import {
    environmentWorkflowId,
    fromEnvironment,
    loadVariant,
    productionLeftovers,
    readVersionedWorkflow,
    toEnvironment,
} from "./n8n/environment-variant.mjs";
import {
    behavior,
    desiredFrom as sharedDesiredFrom,
    hasChanges,
    makeN8nClient,
    matchingVersion,
    planChanges,
    saveBackup,
    stableNodeId as sharedStableNodeId,
    verifyWritten,
    versionedHistory as sharedVersionedHistory,
} from "./n8n/generated-workflow.mjs";

/**
 * El nombre vivo del flujo, que tiene que ser el mismo de `n8n/workflows/campanas.json`
 * (lo comprueba `tests/features/campaignsWorkflowName.test.mjs`).
 *
 * TRAMPA, 2026-12-13: el flujo se renombró a mano en n8n el 2026-09-29 («Follow-up Campaigns» →
 * «Follow-up Campaigns SaaS», commit fad9b479) y esta constante se quedó con el nombre viejo. Como el
 * despliegue buscaba el flujo POR NOMBRE, no lo encontraba y creaba otro al lado: pasó en pruebas el
 * 2026-12-13, y en producción habría dejado el flujo real intacto con la lógica vieja más un duplicado
 * silencioso. Ahora se busca POR ID (`environmentWorkflowId`), que no depende del nombre.
 */
export const WORKFLOW_NAME = "Follow-up Campaigns SaaS";

/** Credencial Postgres compartida por los dos workflows del bot: mismo proyecto Supabase. */
const POSTGRES_CREDENTIAL = { id: "0bbeSrwCut57D5Gb", name: "Simplia Leads SaaS Production" };

/** Workflow de errores común (ver scripts/n8n_technical_support_workflow.mjs). */
export const TECHNICAL_SUPPORT_WORKFLOW_ID = "lwvhKbhFCKEPXJth";

/**
 * Etiquetas que sacan a un lead de la campaña. Si alguna está puesta en la
 * conversación cuando llega el momento de escribir, no se escribe: o ya
 * convirtió, o ya dijo que no, o ya lo tomó una persona.
 *
 * Se comprueba en Chatwoot y no en Postgres porque un humano puede haber tomado
 * la conversación desde Chatwoot en los segundos que van entre el reclamo y el
 * envío, y eso no se refleja en n8n_chat_histories.
 *
 * Una sola etiqueta (2026-12-08, docs/operacion/BANDEJAS_Y_APROBACIONES.md): el seguimiento automático es solo
 * para el Listado. `tiene_dudas` y `gestion_humana` están en «Leads por atender» de un asesor, `venta_perdida`
 * en el Historial, y el atributo de conversación `en_historial` marca cualquier lead que una persona cerró.
 */
export const TERMINAL_LABELS = [
    "cita_agendada",
    "cita_agendada_humano",
    "venta_exitosa",
    "venta_perdida",
    "desinteresado",
    "seguimiento_humano",
    "tiene_dudas",
    "gestion_humana",
];

const CLAIM_NODE = "Claim Due Follow-ups";

/**
 * Los datos del reclamo, tomados del item emparejado (NO `.first()`, que
 * devolvería siempre el primer lead del lote).
 *
 * Hay DOS formas y no son intercambiables:
 *
 *   claim(f)     -> `$('...').item.json.f`      solo DENTRO de unas `{{ }}`
 *   claimExpr(f) -> `{{ $('...').item.json.f }}` para incrustar en una cadena
 *
 * Confundirlas no da error al desplegar: n8n guarda el valor tal cual y lo trata
 * como TEXTO LITERAL. Fue exactamente el fallo de la primera versión — las URLs
 * salían como `...url_chatwootconversations/...` y el nodo respondía
 * "Invalid URL". `npm run verify:n8n` lo comprueba ahora.
 */
const claim = (field) => `$('${CLAIM_NODE}').item.json.${field}`;
const claimExpr = (field) => `{{ ${claim(field)} }}`;

/**
 * `replacements` se pasa como expresión que devuelve un ARRAY, no como lista
 * separada por comas: n8n parte la cadena por comas, así que cualquier valor
 * que contenga una coma (un motivo de omisión, un mensaje) correría el resto de
 * los parámetros en silencio.
 */
const postgresNode = (name, position, query, replacements) => ({
    parameters: {
        operation: "executeQuery",
        query,
        options: replacements ? { queryReplacement: `={{ [${replacements}] }}` } : {},
    },
    type: "n8n-nodes-base.postgres",
    typeVersion: 2.6,
    position,
    name,
    credentials: { postgres: POSTGRES_CREDENTIAL },
});

export const buildWorkflow = () => ({
    name: WORKFLOW_NAME,
    nodes: [
        {
            parameters: {
                content: [
                    "## Campañas de seguimiento (multi-negocio)",
                    "",
                    "Vuelve a escribirle al lead que dejó de responder y, si sigue sin contestar,",
                    "lo pasa a `seguimiento_humano`.",
                    "",
                    "**Toda la lógica está en Postgres**, en `public.claim_due_followups()`:",
                    "qué negocios tienen campaña activa, si están en horario, si el plan lo",
                    "permite, qué paso vence ahora y con qué texto. Este lienzo solo ejecuta lo",
                    "que esa función ya decidió.",
                    "",
                    "### Por qué no hay bucle",
                    "El flujo antiguo (un solo negocio) recorría los leads con `splitInBatches` de",
                    "1 y leía los datos con `.first()`. Eso obliga a ir de uno en uno: con 500",
                    "clientes no termina nunca dentro de su ventana de 5 minutos. Aquí cada nodo",
                    "procesa todos los items a la vez y los datos del reclamo se leen con",
                    "`.item` (item emparejado), que es lo que permite quitar el bucle.",
                    "",
                    "### Por qué se puede ejecutar en paralelo sin duplicar",
                    "El reclamo es un INSERT con índice único: si dos ejecuciones coinciden, solo",
                    "una gana la fila y la otra no recibe nada. Si algún día un tick no da",
                    "abasto, se escala ejecutando más veces.",
                    "",
                    "Manual completo: `docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md`",
                ].join("\n"),
                height: 560,
                width: 620,
            },
            type: "n8n-nodes-base.stickyNote",
            typeVersion: 1,
            position: [-560, -160],
            name: "Sticky Note",
        },
        {
            parameters: {
                rule: { interval: [{ field: "minutes", minutesInterval: 5 }] },
            },
            type: "n8n-nodes-base.scheduleTrigger",
            typeVersion: 1.2,
            position: [120, 300],
            name: "Every 5 Minutes",
        },
        {
            ...postgresNode(
                CLAIM_NODE,
                [340, 300],
                // El tope de 200 mantiene cada ejecución dentro de su ventana. Lo que
                // sobre lo recoge el tick siguiente: la ventana de gracia de cada
                // negocio lo hace seguro.
                "select * from public.claim_due_followups(200);",
            ),
            // The production flow already has it (set by hand before the generator knew about it): a transient
            // Postgres outage does not leave the tick empty. Without this, regenerating removed it (N8N_WORKFLOW.md §80).
            retryOnFail: true,
        },
        {
            parameters: {
                url: `=${claimExpr("url_chatwoot")}conversations/${claimExpr("conversation_id")}?include_contact=1`,
                sendHeaders: true,
                headerParameters: {
                    // El token sale del item, no de una credencial compartida:
                    // es lo que hace que un mismo workflow sirva a todos los
                    // negocios, cada uno contra su propia instancia de Chatwoot.
                    parameters: [{ name: "api_access_token", value: `=${claimExpr("chatwoot_api_token")}` }],
                },
                // `fullResponse` expone el CÓDIGO HTTP y `neverError` impide que
                // un 404 haga saltar el nodo. Sin el código no se puede
                // distinguir "una persona borró esta conversación" (404,
                // definitivo) de "Chatwoot está caído" (5xx o red, transitorio),
                // y confundirlos significaría dar por borradas conversaciones
                // VIVAS de todos los negocios a la vez durante un apagón.
                //
                // `responseFormat` se deja SIN fijar a propósito: con "json", un
                // 404 que devuelva text/html reventaría al parsear, el item
                // llegaría sin `statusCode` y se trataría como transitorio, que
                // es justo lo contrario de lo que toca.
                //
                // OJO: con `fullResponse` la respuesta pasa a colgar de `body`.
                // Los dos IF de abajo leen `$json.body.*`; leer `$json.id` daría
                // "inalcanzable" SIEMPRE, en verde y sin avisar.
                options: { response: { response: { fullResponse: true, neverError: true } } },
            },
            type: "n8n-nodes-base.httpRequest",
            typeVersion: 4.2,
            position: [560, 300],
            name: "Fetch Conversation State",
            // Con `neverError` el nodo ya no salta por un código HTTP; esto cubre
            // lo que queda: DNS, TLS, timeout. Esos items llegan SIN `statusCode`.
            onError: "continueRegularOutput",
            alwaysOutputData: true,
        },
        {
            parameters: {
                conditions: {
                    options: { caseSensitive: true, leftValue: "", typeValidation: "loose", version: 2 },
                    conditions: [
                        {
                            id: "fetch-ok",
                            // `$json.body.id`, no `$json.id`: el nodo de arriba usa
                            // `fullResponse`, así que la respuesta cuelga de `body`.
                            leftValue: "={{ $json.body?.id != null }}",
                            rightValue: "",
                            operator: { type: "boolean", operation: "true", singleValue: true },
                        },
                    ],
                    combinator: "and",
                },
                looseTypeValidation: true,
                options: {},
            },
            type: "n8n-nodes-base.if",
            typeVersion: 2.2,
            position: [780, 300],
            name: "Conversation Reachable?",
        },
        {
            parameters: {
                conditions: {
                    options: { caseSensitive: true, leftValue: "", typeValidation: "loose", version: 2 },
                    conditions: [
                        {
                            id: "still-eligible",
                            // `agente` es el atributo de contacto que silencia al
                            // bot para ese lead (N8N_WORKFLOW.md §18). Si está
                            // marcado, lo lleva una persona y la campaña no debe
                            // escribir encima.
                            // Se lee de `$json.body.*` porque `Fetch Conversation
                            // State` usa `fullResponse`.
                            // `en_historial` (2026-12-08): una persona ya cerró este lead.
                            // Salvo que el reclamo diga `enrolled` (2026-12-21): una persona lo inscribió en el
                            // seguimiento automático desde el Historial (`claim_due_followups` v2, migración
                            // 20261221180000). Con el reclamo anterior la columna no existe, `=== true` da falso y el
                            // IF se comporta como antes: aplicar el flujo ANTES que la migración no envía nada de más.
                            leftValue: `={{ (($json.body.meta?.sender?.custom_attributes?.agente ?? false) === false) && !(($json.body.labels ?? []).some(label => ${JSON.stringify(TERMINAL_LABELS)}.includes(label))) && (${claim("enrolled")} === true || !(($json.body.custom_attributes?.en_historial ?? false) === true || ($json.body.custom_attributes?.en_historial ?? '') === 'true')) }}`,
                            rightValue: "",
                            operator: { type: "boolean", operation: "true", singleValue: true },
                        },
                    ],
                    combinator: "and",
                },
                looseTypeValidation: true,
                options: {},
            },
            type: "n8n-nodes-base.if",
            typeVersion: 2.2,
            position: [1000, 220],
            name: "Lead Still Eligible?",
        },
        {
            parameters: {
                conditions: {
                    options: { caseSensitive: true, leftValue: "", typeValidation: "loose", version: 2 },
                    conditions: [
                        {
                            id: "deleted-in-chatwoot",
                            // 404 = borrada (o de otra cuenta: para este negocio es
                            // lo mismo). 410 por si Chatwoot lo cambiara algún día.
                            //
                            // Todo lo demás -- 5xx, un 401 por un token rotado, o un
                            // item de `onError` sin `statusCode` -- es TRANSITORIO y
                            // va a `Release Failed Claim`, que borra el reclamo para
                            // que el tick siguiente lo reintente dentro de su ventana
                            // de gracia. Nada de rangos abiertos tipo `>= 400`: eso
                            // metería los 5xx y daría por borradas conversaciones
                            // vivas durante un apagón de Chatwoot.
                            leftValue: "={{ [404, 410].includes($json.statusCode) }}",
                            rightValue: "",
                            operator: { type: "boolean", operation: "true", singleValue: true },
                        },
                    ],
                    combinator: "and",
                },
                looseTypeValidation: true,
                options: {},
            },
            type: "n8n-nodes-base.if",
            typeVersion: 2.2,
            position: [1000, 440],
            name: "Conversation Deleted?",
        },
        {
            parameters: {
                rules: {
                    values: [
                        {
                            conditions: {
                                options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 2 },
                                conditions: [
                                    {
                                        id: "is-message-step",
                                        leftValue: `={{ ${claim("followup_key")} }}`,
                                        rightValue: "handoff",
                                        operator: { type: "string", operation: "notEquals" },
                                    },
                                ],
                                combinator: "and",
                            },
                            renameOutput: true,
                            outputKey: "reminder",
                        },
                        {
                            conditions: {
                                options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 2 },
                                conditions: [
                                    {
                                        id: "is-handoff",
                                        leftValue: `={{ ${claim("followup_key")} }}`,
                                        rightValue: "handoff",
                                        operator: { type: "string", operation: "equals" },
                                    },
                                ],
                                combinator: "and",
                            },
                            renameOutput: true,
                            outputKey: "handoff",
                        },
                    ],
                },
                options: {},
            },
            type: "n8n-nodes-base.switch",
            typeVersion: 3.4,
            position: [1220, 160],
            name: "Route Step",
        },
        {
            parameters: {
                method: "POST",
                url: `=${claimExpr("url_chatwoot")}conversations/${claimExpr("conversation_id")}/messages`,
                sendHeaders: true,
                headerParameters: {
                    parameters: [{ name: "api_access_token", value: `=${claimExpr("chatwoot_api_token")}` }],
                },
                sendBody: true,
                specifyBody: "json",
                // JSON.stringify y no una plantilla literal: el texto lo escribe el
                // negocio y puede llevar comillas, saltos de línea o emojis. El
                // flujo antiguo incrustaba el texto escapado a mano en el JSON,
                // que solo funcionaba porque el mensaje era fijo.
                jsonBody: `={{ JSON.stringify({ content: ${claim("message")}, message_type: 'outgoing', private: false }) }}`,
                options: {},
            },
            type: "n8n-nodes-base.httpRequest",
            typeVersion: 4.2,
            position: [1440, 80],
            name: "Send Follow-up Message",
            onError: "continueRegularOutput",
            alwaysOutputData: true,
        },
        {
            parameters: {
                method: "POST",
                url: `=${claimExpr("url_chatwoot")}conversations/${claimExpr("conversation_id")}/labels`,
                sendHeaders: true,
                headerParameters: {
                    parameters: [{ name: "api_access_token", value: `=${claimExpr("chatwoot_api_token")}` }],
                },
                sendBody: true,
                specifyBody: "json",
                // POST /labels REEMPLAZA todas las etiquetas de la conversación.
                // Es intencional y es lo que ya hace el resto del producto
                // (una etiqueta por conversación, no el multi-etiqueta de Chatwoot).
                jsonBody: '{ "labels": ["seguimiento_humano"] }',
                options: {},
            },
            type: "n8n-nodes-base.httpRequest",
            typeVersion: 4.2,
            position: [1440, 260],
            name: "Apply Human Handover Label",
            onError: "continueRegularOutput",
            alwaysOutputData: true,
        },
        postgresNode(
            "Update Pipeline Stage",
            [1660, 260],
            "update public.n8n_chat_histories\nset pipeline_stage = 'seguimiento_humano'\nwhere bre_project_id = $1::uuid\n  and conversation_id = $2;",
            `${claim("bre_project_id")}, ${claim("conversation_id")}`,
        ),
        postgresNode(
            "Mark Follow-up Sent",
            [1880, 160],
            "select public.release_followup_claim($1::uuid, 'sent');",
            claim("followup_id"),
        ),
        postgresNode(
            "Skip Follow-up",
            [1220, 380],
            "select public.release_followup_claim($1::uuid, 'skipped', $2);",
            `${claim("followup_id")}, 'lead atendido por una persona o conversacion ya cerrada'`,
        ),
        postgresNode(
            "Mark Conversation Missing",
            [1220, 540],
            // ESTO es lo que impide que step_2 y el traspaso vuelvan a intentarlo:
            // `conversation_missing` NO está en el vocabulario de `eligible_stages`
            // (CHECK de organization_campaign_settings), así que ningún negocio
            // puede seleccionarlo y `claim_due_followups` deja de devolver la
            // conversación. Es el mismo cierre automático que ya usa
            // `seguimiento_humano`.
            "update public.n8n_chat_histories\nset pipeline_stage = 'conversation_missing'\nwhere bre_project_id = $1::uuid\n  and conversation_id = $2;",
            `${claim("bre_project_id")}, ${claim("conversation_id")}`,
        ),
        postgresNode(
            "Close Missing Claim",
            [1440, 540],
            // 'skipped' y NO 'failed': 'failed' BORRA la fila y el tick siguiente
            // reclamaría lo mismo otra vez, en bucle cada 5 minutos. 'skipped' la
            // conserva como evidencia y bloquea el reintento de este paso. No hace
            // falta un estado nuevo: el motivo se lee tal cual bajo la insignia
            // "Omitido" en /campanas.
            "select public.release_followup_claim($1::uuid, 'skipped', $2);",
            `${claim("followup_id")}, 'la conversacion fue borrada en Chatwoot'`,
        ),
        postgresNode(
            "Release Failed Claim",
            [1220, 700],
            // Solo fallos TRANSITORIOS (5xx, red, token rotado). 'failed' BORRA el
            // reclamo, así que el siguiente tick lo reintenta mientras siga dentro
            // de su ventana de gracia. Una conversación BORRADA no pasa por aquí:
            // se va por `Conversation Deleted?` a la salida terminal.
            "select public.release_followup_claim($1::uuid, 'failed', $2);",
            `${claim("followup_id")}, 'no se pudo leer la conversacion en Chatwoot'`,
        ),
    ],
    connections: {
        "Every 5 Minutes": { main: [[{ node: CLAIM_NODE, type: "main", index: 0 }]] },
        [CLAIM_NODE]: { main: [[{ node: "Fetch Conversation State", type: "main", index: 0 }]] },
        "Fetch Conversation State": { main: [[{ node: "Conversation Reachable?", type: "main", index: 0 }]] },
        "Conversation Reachable?": {
            main: [
                [{ node: "Lead Still Eligible?", type: "main", index: 0 }],
                // No se libera como 'failed' a ciegas: primero hay que saber si
                // Chatwoot dijo 404 (borrada, definitivo) o falló (transitorio).
                [{ node: "Conversation Deleted?", type: "main", index: 0 }],
            ],
        },
        "Conversation Deleted?": {
            main: [
                [{ node: "Mark Conversation Missing", type: "main", index: 0 }],
                [{ node: "Release Failed Claim", type: "main", index: 0 }],
            ],
        },
        "Mark Conversation Missing": { main: [[{ node: "Close Missing Claim", type: "main", index: 0 }]] },
        "Lead Still Eligible?": {
            main: [
                [{ node: "Route Step", type: "main", index: 0 }],
                [{ node: "Skip Follow-up", type: "main", index: 0 }],
            ],
        },
        "Route Step": {
            main: [
                [{ node: "Send Follow-up Message", type: "main", index: 0 }],
                [{ node: "Apply Human Handover Label", type: "main", index: 0 }],
            ],
        },
        "Send Follow-up Message": { main: [[{ node: "Mark Follow-up Sent", type: "main", index: 0 }]] },
        "Apply Human Handover Label": { main: [[{ node: "Update Pipeline Stage", type: "main", index: 0 }]] },
        "Update Pipeline Stage": { main: [[{ node: "Mark Follow-up Sent", type: "main", index: 0 }]] },
    },
    settings: {
        executionOrder: "v1",
        timezone: "America/Guayaquil",
        errorWorkflow: TECHNICAL_SUPPORT_WORKFLOW_ID,
    },
});

// --- despliegue -------------------------------------------------------------

// --- despliegue -------------------------------------------------------------
//
// Mismas reglas que el generador de soporte técnico (scripts/n8n/generated-workflow.mjs): se escribe solo sobre
// algo conocido (lo versionado, una versión anterior suya o ya lo que arma este generador), las sticky notes vivas
// no se tocan, la identidad de cada nodo sale de lo versionado y se relee lo escrito. Hasta el 2026-12-27 escribía
// el flujo entero sin mirar lo vivo: los 16 nodos nacían con ids al azar y pruebas nunca quedaba igual a producción.

export const VERSIONED_FILE = "n8n/workflows/campanas.json";
export const stableNodeId = (name) => sharedStableNodeId(VERSIONED_FILE, name);

/** Lo que el generador deja vivo: sus nodos y conexiones sobre `live`, con las notas vivas y la identidad de `reference`. */
export const desiredFrom = (live, reference = null) =>
    sharedDesiredFrom({ live, built: buildWorkflow(), reference, newId: stableNodeId });

const main = async () => {
    const apply = process.argv.includes("--apply");
    const restoreFile = process.argv.find((item) => item.startsWith("--restore="))?.slice("--restore=".length);
    const environment = resolveScriptEnvironment({ writes: apply });
    const variant = loadVariant(environment);
    const toLive = (workflow) => toEnvironment(workflow, variant, "campanas");
    const versionedRaw = readVersionedWorkflow("campanas");
    const versioned = toLive(structuredClone(versionedRaw));
    // Se arma con la forma de producción y se pasa al entorno (en pruebas, credencial y flujo de errores propios).
    const desiredIn = (live) => toLive(desiredFrom(fromEnvironment(live, variant, "campanas"), structuredClone(versionedRaw)));

    if (!environment.hasN8nApiKey()) {
        if (apply) environment.n8nApiKey(); // lanza diciendo qué llave falta
        console.log(`[plan, sin llave] contra ${VERSIONED_FILE} (${environment.label}):`);
        console.log(JSON.stringify(planChanges(versioned, desiredIn(versioned)), null, 2));
        return;
    }

    // Por ID, nunca por nombre: ver la trampa de WORKFLOW_NAME. En producción el id sale de
    // n8n/workflows/campanas.json; en pruebas, de n8n/environments/pruebas.json.
    const workflowId = environmentWorkflowId(variant, "campanas");
    const { api, put } = makeN8nClient(environment, workflowId);
    const live = await api(`/workflows/${workflowId}`).catch((error) => {
        if (!/-> 404/.test(error.message)) throw error;
        throw new Error(
            `El flujo ${workflowId} no existe en ${environment.label}. Este generador nunca crea uno nuevo: `
            + `en pruebas se crea con node scripts/n8n/environment-variant.mjs --env=pruebas --crear, que anota su id; `
            + `en producción revisa el id de n8n/workflows/campanas.json.`,
        );
    });
    const expectedName = toLive(buildWorkflow()).name;
    if (live.name !== expectedName) {
        throw new Error(
            `El flujo ${workflowId} de ${environment.label} se llama "${live.name}" y el generador escribiría `
            + `"${expectedName}". Alguien lo renombró: actualiza WORKFLOW_NAME y n8n/workflows/campanas.json juntos.`,
        );
    }

    if (restoreFile) {
        const saved = JSON.parse(readFileSync(restoreFile, "utf8"));
        if (saved.id !== workflowId) throw new Error(`El respaldo no es del flujo de campañas de ${environment.label}.`);
        console.log(behavior(live) === behavior(saved) ? "Ya está igual al respaldo." : "Difiere del respaldo.");
        if (!apply) return;
        console.log(`Respaldo de lo actual en ${await backup(live, "restore", environment)}`);
        verifyWritten(await put(saved), saved, live);
        console.log("Restaurado y verificado.");
        return;
    }

    const desired = desiredIn(live);
    if (behavior(live) !== behavior(versioned) && behavior(live) !== behavior(desired)) {
        const previous = matchingVersion(live, sharedVersionedHistory(VERSIONED_FILE), toLive);
        if (!previous) {
            throw new Error(
                `Lo vivo de ${environment.label} no es ${VERSIONED_FILE}, ni una versión anterior suya, ni lo que arma `
                + "este generador: alguien lo cambió a mano o el repo está viejo. "
                + `Compara con node scripts/n8n_export_workflows.mjs --env=${environment.name} --check y vuelve a intentar.`,
            );
        }
        console.log(`Lo vivo de ${environment.label} es la versión de ${VERSIONED_FILE} del ${previous.date} (${previous.commit.slice(0, 8)}).`);
    }
    const leftovers = productionLeftovers(desired, variant);
    if (leftovers.length) throw new Error(`Quedaría con cosas de producción en ${environment.label}:\n  ${leftovers.join("\n  ")}`);
    const plan = planChanges(live, desired);
    console.log(JSON.stringify(plan, null, 2));
    if (plan.removed.length) throw new Error(`El generador quitaría nodos: ${plan.removed.join(", ")}.`);
    if (!hasChanges(plan)) {
        console.log("Ya está al día: nada que aplicar.");
        return;
    }
    if (!apply) {
        console.log("[dry-run] No se escribió nada. Con --apply se aplica.");
        return;
    }
    console.log(`Respaldo en ${await backup(live, "deploy", environment)} (${live.nodes.length} nodos, active=${live.active}).`);
    verifyWritten(await put(desired), desired, live);
    console.log(environment.isProduction
        ? `Aplicado y verificado. Corre node scripts/n8n_export_workflows.mjs y commitea ${VERSIONED_FILE}.`
        : `Aplicado y verificado. Comprueba con node scripts/n8n_followup_campaigns_workflow.mjs --env=${environment.name}.`);
};

const backup = (workflow, label, environment) => saveBackup({ workflow, prefix: "follow_up_campaigns", label, environment });

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("n8n_followup_campaigns_workflow.mjs")) {
    main().catch((error) => {
        console.error(error.message);
        // Sin process.exit(): en Windows, Node 24 puede abortar al salir con conexiones de fetch cerrándose.
        process.exitCode = 1;
    });
}
