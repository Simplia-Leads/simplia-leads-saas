// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-11-05). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Lo que encontró la prueba final por el chat real del mapa de la conversación (citas y reuniones).
//
//   BOT_DELIVERY_CLAIM + BOT_DELIVERY_FIRST_TIME (nuevos)
//       La cola durable da 15 s a n8n para aceptar un evento. Bajo carga, n8n lo recibe y tarda más en contestar: la cola
//       lo reintenta y el mismo mensaje corre dos veces. Aquí la primera ejecución de una entrega la marca y las demás
//       terminan sin responder. Si la marca falla, el mensaje pasa: un duplicado es mejor que un cliente sin respuesta.
//       Van antes de Variables porque Variables no lee su entrada; después no se puede: Agent? lee `body` de Incoming Message?.
//   BOT_BUILD_REQUEST
//       Con los datos completos, el modelo igual usaba PLANTILLA_DATOS_INCOMPLETOS y decía «aún necesito» datos opcionales.
//   BOT_PARSE_RESPONSE
//       Tras listar los horarios, la red de seguridad preguntaba «¿Desea que revisemos los horarios disponibles?».
//
// Uso: node scripts/n8n_qa_chat_fixes_2026-11-05.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_qa_chat_fixes_2026-11-05.mjs --apply
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

export const MARKER = "QA_CHAT_FIXES_2026_11_05";

const QUALIFIED_OLD = "No uses PLANTILLA_BIENVENIDA_CON_DATOS ni anuncies preguntas: pasa directo a coordinar la fecha y la hora.'";
const QUALIFIED_NEW = "No uses PLANTILLA_BIENVENIDA_CON_DATOS ni anuncies preguntas: pasa directo a coordinar la fecha y la hora. No uses PLANTILLA_DATOS_INCOMPLETOS ni PLANTILLA_DATOS_REUNION_INCOMPLETOS ni pidas más datos: lo que el cliente no dio es opcional.'";

const CONTINUATION_OLD = "    output += runtime.action === 'ready_to_book'\n      ? '\\n\\n¿Desea que revisemos los horarios disponibles para coordinar una ' + noun + '?'\n";
const CONTINUATION_NEW = `    // ${MARKER}: si la respuesta ya lista los horarios, lo que sigue es elegir uno.\n    const listsSlots = (output.match(/\\b\\d{1,2}:\\d{2}\\b/g) || []).length >= 2;\n    output += runtime.action === 'ready_to_book'\n      ? (listsSlots ? '\\n\\n¿Cuál horario prefiere para su ' + noun + '?' : '\\n\\n¿Desea que revisemos los horarios disponibles para coordinar una ' + noun + '?')\n`;

const replaceOnce = (node, oldText, newText) => {
    assert.equal(node.parameters.jsCode.split(oldText).length, 2, `${node.name}: el ancla no aparece exactamente una vez: ${oldText.slice(0, 70)}`);
    node.parameters.jsCode = node.parameters.jsCode.replace(oldText, () => newText);
};

export const patchWorkflow = (workflow) => {
    const find = (name) => {
        const node = workflow.nodes.find((item) => item.name === name);
        assert(node, `${name} no encontrado`);
        return node;
    };
    const parse = find("BOT_PARSE_RESPONSE");
    if (parse.parameters.jsCode.includes(MARKER)) return workflow;
    replaceOnce(parse, CONTINUATION_OLD, CONTINUATION_NEW);
    replaceOnce(find("BOT_BUILD_REQUEST"), QUALIFIED_OLD, QUALIFIED_NEW);

    const durable = find("DURABLE_DELIVERY_SOURCE");
    const resolve = find("Resolve Business");
    const [x, y] = durable.position;
    workflow.nodes.push(
        {
            parameters: {
                operation: "executeQuery",
                query: "select public.claim_bot_event_execution($1::text) as first_time",
                options: { queryReplacement: "={{ [ $('Webhook').first().json.headers?.['x-simplia-delivery-id'] ?? '' ] }}" },
            },
            id: "b0c1f002-0000-4000-8000-000000000001",
            name: "BOT_DELIVERY_CLAIM",
            type: "n8n-nodes-base.postgres",
            typeVersion: resolve.typeVersion,
            position: [x, y + 200],
            credentials: resolve.credentials,
            onError: "continueRegularOutput",
            notes: "Marca la entrega para que un reintento de la cola no la procese dos veces. Si esta consulta falla, el mensaje pasa: un duplicado es mejor que un cliente sin respuesta.",
        },
        {
            parameters: {
                conditions: {
                    combinator: "and",
                    conditions: [{
                        id: "bot-delivery-first-time",
                        leftValue: "={{ $json.first_time !== false }}",
                        operator: { operation: "true", singleValue: true, type: "boolean" },
                        rightValue: "",
                    }],
                    options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 2 },
                },
                options: {},
            },
            id: "b0c1f002-0000-4000-8000-000000000002",
            name: "BOT_DELIVERY_FIRST_TIME",
            type: "n8n-nodes-base.if",
            typeVersion: durable.typeVersion,
            position: [x + 160, y + 200],
        },
    );
    const source = workflow.connections.DURABLE_DELIVERY_SOURCE.main;
    assert.equal(source[0]?.[0]?.node, "Variables", "DURABLE_DELIVERY_SOURCE ya no va a Variables");
    assert.equal(source[0].length, 1);
    source[0] = [{ node: "BOT_DELIVERY_CLAIM", type: "main", index: 0 }];
    workflow.connections.BOT_DELIVERY_CLAIM = { main: [[{ node: "BOT_DELIVERY_FIRST_TIME", type: "main", index: 0 }]] };
    workflow.connections.BOT_DELIVERY_FIRST_TIME = { main: [[{ node: "Variables", type: "main", index: 0 }], []] };
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_qa_chat_fixes_2026-11-05.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado (${workflow.nodes.length} nodos)`);
    }
}
