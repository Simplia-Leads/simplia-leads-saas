/**
 * Añade la consulta RAG del catálogo a los dos workflows del bot.
 *
 *   node scripts/n8n_add_rag_nodes.mjs --dry-run
 *   node scripts/n8n_add_rag_nodes.mjs --apply citas
 *   node scripts/n8n_add_rag_nodes.mjs --apply reuniones
 *
 * Qué inserta, entre BOT_LOAD_MEMORY y BOT_BUILD_REQUEST:
 *   RAG_GATE        (IF)      ¿este negocio tiene catálogo indexado?
 *   RAG_EMBED_QUERY (HTTP)    embebe el turno del usuario con la clave DEL NEGOCIO
 *   RAG_SEARCH      (Postgres) public.bre_search_catalog, filtrado por proyecto
 * y parchea BOT_BUILD_REQUEST para anteponer un bloque CATALOGO_RELEVANTE.
 *
 * Degradación por tres caminos, a propósito:
 *   - sin catálogo  -> el gate va por la rama falsa: coste cero, ni una llamada
 *   - fallo de embedding -> `continueErrorOutput` lleva directo a BOT_BUILD_REQUEST
 *   - cero resultados -> `alwaysOutputData` deja un agregado nulo y el try/catch
 *     del Code lo trata como "sin catálogo"
 * En los tres el bot responde igual. Se RECHAZA `continueRegularOutput`: es el
 * antipatrón ya vetado para CAPI meta, porque enmascara una clave rota.
 *
 * Reglas de esta casa (N8N_WORKFLOW.md §0):
 *   - el PUT solo admite {name, nodes, connections, settings} y `settings` solo
 *     `executionOrder`; incluir binaryMode/availableInMCP da 400, pero OMITIRLOS
 *     los preserva.
 *   - el predecesor se localiza recorriendo `connections`, NUNCA por nombre:
 *     varios nodos llevan U+200B invisible.
 *   - los nodos nuevos se clonan de nodos vivos (credenciales, typeVersion) en
 *     lugar de inventar JSON.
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

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backupDir = path.join(root, "scripts", ".n8n_backups");

const WORKFLOWS = {
    citas: "AxLLw9gXslVlv4Mn",
    reuniones: "wPpki2jnvFZNInw3",
};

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

/** Nodos que alimentan a `target`, recorriendo connections. Nunca por nombre. */
const feedersOf = (workflow, target) => {
    const feeders = [];
    for (const [source, outputs] of Object.entries(workflow.connections || {})) {
        for (const branch of outputs.main || []) {
            for (const link of branch || []) {
                if (link.node === target) feeders.push(source);
            }
        }
    }
    return feeders;
};

const CATALOG_INJECTION = `
// ---- CATALOGO_RELEVANTE (RAG) ----------------------------------------
// Fragmentos del catálogo del negocio que aplican a la consulta actual.
// Si RAG_SEARCH no corrió (sin catálogo, fallo de embedding o cero
// coincidencias) esto queda vacío y el bot responde exactamente igual que
// antes: la ausencia de catálogo NUNCA puede dejarlo mudo.
let catalogoRelevante = '';
try {
  catalogoRelevante = String(nodeJson('RAG_SEARCH').catalogo_relevante || '').trim();
} catch (e) {
  catalogoRelevante = '';
}
const systemContent = catalogoRelevante
  ? String(compiledPrompt) + '\\n\\nCATALOGO_RELEVANTE\\n' +
    'Fragmentos del catálogo de este negocio que aplican a lo que el usuario acaba de preguntar. ' +
    'Úsalos como fuente de verdad para precios, requisitos y condiciones. ' +
    'Si algo no está aquí ni en el índice del catálogo, no lo inventes: dilo y ofrece agendar.\\n\\n' +
    catalogoRelevante
  : String(compiledPrompt);
`;

const buildRagNodes = (workflow, position) => {
    // Se clonan de nodos vivos para heredar credenciales y typeVersion en vez de
    // inventarlas: si n8n cambia de versión, esto sigue siendo válido.
    const loadMemory = workflow.nodes.find((node) => node.name === "BOT_LOAD_MEMORY");
    const openAiChat = workflow.nodes.find((node) => node.name === "BOT_OPENAI_CHAT");
    const anyIf = workflow.nodes.find((node) => node.type === "n8n-nodes-base.if");
    assert(loadMemory && openAiChat && anyIf, "faltan nodos de referencia para clonar (BOT_LOAD_MEMORY / BOT_OPENAI_CHAT / algún IF)");

    const gate = {
        parameters: {
            conditions: {
                options: { caseSensitive: true, leftValue: "", typeValidation: "loose", version: 2 },
                conditions: [{
                    id: "rag-gate-has-catalog",
                    leftValue: "={{ $('Variables').first().json.has_catalog }}",
                    rightValue: true,
                    operator: { type: "boolean", operation: "true", singleValue: true },
                }],
                combinator: "and",
            },
            looseTypeValidation: true,
            options: {},
        },
        type: "n8n-nodes-base.if",
        typeVersion: anyIf.typeVersion,
        position: [position[0], position[1]],
        id: crypto.randomUUID(),
        name: "RAG_GATE",
    };

    const embed = {
        parameters: {
            method: "POST",
            url: "https://api.openai.com/v1/embeddings",
            sendHeaders: true,
            headerParameters: {
                parameters: [
                    { name: "Authorization", value: "=Bearer {{ $('Variables').first().json.openai_api_key_bot }}" },
                    { name: "Content-Type", value: "application/json" },
                ],
            },
            sendBody: true,
            specifyBody: "json",
            jsonBody: "={{ JSON.stringify({ model: 'text-embedding-3-small', input: String($('Message & Date').first().json.message || '').slice(0, 2000) }) }}",
            options: { timeout: 8000 },
        },
        type: "n8n-nodes-base.httpRequest",
        typeVersion: openAiChat.typeVersion,
        position: [position[0] + 200, position[1] - 100],
        id: crypto.randomUUID(),
        name: "RAG_EMBED_QUERY",
        // La rama de error va a BOT_BUILD_REQUEST: si el embedding falla, el bot
        // contesta sin catálogo en vez de quedarse mudo.
        onError: "continueErrorOutput",
        retryOnFail: true,
        maxTries: 2,
        waitBetweenTries: 500,
    };

    const search = {
        parameters: {
            operation: "executeQuery",
            query: `select string_agg(format('[%s] %s', coalesce(source_label, 'Catálogo'), content), E'\\n\\n' order by similarity desc) as catalogo_relevante,
       count(*) as chunk_count
from public.bre_search_catalog($1::uuid, $2::text, 6, 0.25);`,
            options: {
                // Forma de ARRAY, no una lista separada por comas: n8n parte
                // `queryReplacement` por comas, y un embedding de 1536
                // dimensiones ES una lista de comas — se interpretaría como 1536
                // parámetros. Es la misma forma que ya usa "Bring BRE bot version".
                queryReplacement: "={{ [ $('Variables').first().json.project_id, JSON.stringify($json.data[0].embedding) ] }}",
            },
        },
        type: "n8n-nodes-base.postgres",
        typeVersion: loadMemory.typeVersion,
        position: [position[0] + 400, position[1] - 100],
        id: crypto.randomUUID(),
        name: "RAG_SEARCH",
        credentials: loadMemory.credentials,
        // Lección de BOT_LOAD_MEMORY: sin esto, cero filas corta el flujo.
        alwaysOutputData: true,
    };

    return { gate, embed, search };
};

const patchWorkflow = (workflow, label) => {
    const changes = [];

    // --- 0. Comprobaciones que abortan ANTES de tocar nada ------------------
    const buildRequest = workflow.nodes.find((node) => node.name === "BOT_BUILD_REQUEST");
    assert(buildRequest, "no existe BOT_BUILD_REQUEST");
    const code = buildRequest.parameters.jsCode || "";
    assert(!code.includes("RAG_SEARCH"), "BOT_BUILD_REQUEST ya tiene la inyección de catálogo (¿script ya aplicado?)");

    const SYSTEM_LINE = "const messages = [{ role: 'system', content: String(compiledPrompt) }];";
    assert(code.includes(SYSTEM_LINE), `no se encontró la línea del mensaje de sistema en BOT_BUILD_REQUEST:\n  ${SYSTEM_LINE}`);

    const feeders = feedersOf(workflow, "BOT_BUILD_REQUEST");
    assert(feeders.length === 1, `BOT_BUILD_REQUEST debería tener exactamente 1 alimentador y tiene ${feeders.length}: ${feeders.join(", ")}`);
    const predecessor = feeders[0];
    assert(predecessor === "BOT_LOAD_MEMORY", `el alimentador esperado es BOT_LOAD_MEMORY y es "${predecessor}"`);

    const resolveBusiness = workflow.nodes.find((node) => node.name === "Resolve Business");
    assert(resolveBusiness, "no existe Resolve Business");
    const sql = resolveBusiness.parameters.query || "";
    assert(!sql.includes("has_catalog"), "Resolve Business ya expone has_catalog (¿script ya aplicado?)");
    const SQL_ANCHOR = "  sh.sunday_end as service_hours_sunday_end\nfrom public.organization_chatwoot_accounts oca";
    assert(sql.includes(SQL_ANCHOR), "no se encontró el final de la lista de select en Resolve Business");

    const variables = workflow.nodes.find((node) => node.name === "Variables");
    assert(variables, "no existe Variables");
    const assignments = variables.parameters.assignments?.assignments || [];
    assert(assignments.some((item) => item.name === "openai_api_key_bot"), "Variables no propaga openai_api_key_bot");
    assert(!assignments.some((item) => item.name === "has_catalog"), "Variables ya propaga has_catalog");

    // --- 1. Resolve Business expone si el negocio tiene catálogo ------------
    // `exists` cortocircuita; un count(*) por mensaje entrante no.
    resolveBusiness.parameters.query = sql.replace(
        SQL_ANCHOR,
        "  sh.sunday_end as service_hours_sunday_end,\n"
        + "  exists (select 1 from bre.catalog_chunks cc where cc.project_id = p.id) as has_catalog\n"
        + "from public.organization_chatwoot_accounts oca",
    );
    changes.push("Resolve Business: + has_catalog");

    // --- 2. Variables lo propaga -------------------------------------------
    assignments.push({
        id: crypto.randomUUID(),
        name: "has_catalog",
        value: "={{ $('Resolve Business').first().json.has_catalog }}",
        type: "boolean",
    });
    changes.push("Variables: + has_catalog");

    // --- 3. Los tres nodos nuevos ------------------------------------------
    const anchor = workflow.nodes.find((node) => node.name === "BOT_LOAD_MEMORY");
    const { gate, embed, search } = buildRagNodes(workflow, [anchor.position[0] + 200, anchor.position[1]]);
    workflow.nodes.push(gate, embed, search);
    changes.push("+ RAG_GATE, RAG_EMBED_QUERY, RAG_SEARCH");

    // --- 4. Recableado ------------------------------------------------------
    workflow.connections[predecessor] = { main: [[{ node: "RAG_GATE", type: "main", index: 0 }]] };
    workflow.connections.RAG_GATE = {
        main: [
            [{ node: "RAG_EMBED_QUERY", type: "main", index: 0 }],
            [{ node: "BOT_BUILD_REQUEST", type: "main", index: 0 }],
        ],
    };
    workflow.connections.RAG_EMBED_QUERY = {
        main: [
            [{ node: "RAG_SEARCH", type: "main", index: 0 }],
            [{ node: "BOT_BUILD_REQUEST", type: "main", index: 0 }],
        ],
    };
    workflow.connections.RAG_SEARCH = { main: [[{ node: "BOT_BUILD_REQUEST", type: "main", index: 0 }]] };
    changes.push("recableado BOT_LOAD_MEMORY -> RAG_GATE -> (embed -> search) -> BOT_BUILD_REQUEST");

    // --- 5. BOT_BUILD_REQUEST antepone el catálogo -------------------------
    buildRequest.parameters.jsCode = code.replace(
        SYSTEM_LINE,
        `${CATALOG_INJECTION}\nconst messages = [{ role: 'system', content: systemContent }];`,
    );
    changes.push("BOT_BUILD_REQUEST: + bloque CATALOGO_RELEVANTE");

    return changes;
};

const run = async () => {
    const applyIndex = process.argv.indexOf("--apply");
    const target = applyIndex >= 0 ? process.argv[applyIndex + 1] : null;
    if (target) assert(WORKFLOWS[target], `workflow desconocido: ${target}. Usa citas o reuniones.`);
    const labels = target ? [target] : Object.keys(WORKFLOWS);

    mkdirSync(backupDir, { recursive: true });

    for (const label of labels) {
        const id = WORKFLOWS[label];
        console.log(`\n=== ${label} (${id}) ===`);
        const workflow = await api("GET", `/workflows/${id}`);
        console.log(`  antes: ${workflow.nodes.length} nodos, active=${workflow.active}, binaryMode=${workflow.settings?.binaryMode}`);

        const stamp = new Date().toISOString().replace(/[:.]/g, "").replace("-", "").slice(0, 15);
        const backupPath = path.join(backupDir, `${label}_pre_rag_${stamp}Z.json`);
        writeFileSync(backupPath, JSON.stringify(workflow, null, 2), "utf8");
        console.log(`  backup: ${path.relative(root, backupPath)}`);

        const changes = patchWorkflow(workflow, label);
        for (const change of changes) console.log(`  · ${change}`);

        if (!target) {
            console.log("  (dry-run: no se envía nada)");
            continue;
        }

        await api("PUT", `/workflows/${id}`, {
            name: workflow.name,
            nodes: workflow.nodes,
            connections: workflow.connections,
            // Solo executionOrder: incluir binaryMode/availableInMCP da 400,
            // pero omitirlos los PRESERVA (N8N_WORKFLOW.md §0).
            settings: { executionOrder: "v1" },
        });

        const after = await api("GET", `/workflows/${id}`);
        const checks = [
            [after.nodes.length === workflow.nodes.length, `conteo de nodos ${after.nodes.length}`],
            [after.active === true, "sigue activo"],
            [after.settings?.binaryMode === "separate", `binaryMode preservado (${after.settings?.binaryMode})`],
            [after.settings?.errorWorkflow === "lwvhKbhFCKEPXJth", "errorWorkflow preservado"],
            [Boolean(after.nodes.find((node) => node.name === "RAG_SEARCH")), "RAG_SEARCH presente"],
            [feedersOf(after, "BOT_BUILD_REQUEST").sort().join(",") === "RAG_EMBED_QUERY,RAG_GATE,RAG_SEARCH",
                `alimentadores de BOT_BUILD_REQUEST: ${feedersOf(after, "BOT_BUILD_REQUEST").join(", ")}`],
        ];
        let ok = true;
        for (const [passed, description] of checks) {
            console.log(`  ${passed ? "OK " : "MAL"} ${description}`);
            if (!passed) ok = false;
        }
        if (!ok) {
            console.error("\n  La verificación posterior FALLÓ. Restaura con el backup antes de seguir.");
            process.exit(1);
        }
        console.log(`  ${label}: aplicado y verificado.`);
    }
};

run().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
