// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-11-05). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Mapa de la conversación, fase 4 (citas y reuniones): lo que falta para que ningún cliente se quede sin respuesta.
//
// El parche anterior cubre el modelo, el audio y el horario. Pero si fallaba el motor de calificación (un 500, un
// «Gateway Timeout»), una consulta a la base o un nodo de código, el cliente seguía sin recibir nada: solo Simplia se
// enteraba. Aquí, todo lo que puede fallar entre «no hay una persona atendiendo» y la primera respuesta lleva su salida
// de error a ASSISTANT_FAILURE_NOTICE, que avisa al cliente, registra y vuelve a lanzar el error.
//
// Dos cosas comprobadas en el n8n real con flujos desechables, que no se deducen de la documentación:
//
//   1. Un nodo con alwaysOutputData activa LAS DOS salidas al fallar, y la normal recibe {}. n8n corre primero la rama
//      de más arriba del lienzo. Con el aviso abajo, el flujo sigue sin memoria y sin prompt, le responde al cliente y
//      DESPUÉS se disculpa. Por eso el aviso va arriba de todo: al lanzar, corta la ejecución antes de la rama normal.
//   2. Cada tipo de nodo trae el error en un sitio distinto: Code en `error` (texto, con « [line N]» al final), Postgres
//      en `message`, HTTP en `error.message`.
//
// Uso: node scripts/n8n_no_customer_left_spine_2026-11-05.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_no_customer_left_spine_2026-11-05.mjs --apply
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { HELPERS, MODEL_NOTICE } from "./n8n_no_customer_left_2026-11-05.mjs";

export const MARKER = "NO_CUSTOMER_LEFT_SPINE_2026_11_05";

// Algunos nombres de n8n llevan espacios de ancho cero: se comparan limpios.
export const cleanNodeName = (name) => name.replace(/[​-‍﻿]/g, "");

export const SPINE = [
    "CHANNEL",
    "retrieve values from custom attributes4",
    "asigned agent null",
    "get agent names",
    "asigned agent",
    "Detect if it is only emojis",
    "Prepare Text1",
    "Save",
    "Get_Messages",
    "Delete storage",
    "If message contains link/mention story/message error",
    "Get Chat History3",
    "EXTRACT_TEMPLATE_LIST_OF_MEETINGS_TO_CANCEL",
    "Bring records of all appointments already scheduled from the current date onwards",
    "bring all the client's scheduled appointments",
    "Bring BRE bot version",
    "Which appointment do you want to delete?",
    "RENDER_PROMPT_FROM_DB",
    "BOT_LOAD_MEMORY",
    "delete quote",
    "QUALIFYING_BLOQUEANTE_NODES",
    "QUALIFYING_ENFORCE_GATE",
    "QUALIFICATION_RUNTIME_ADVANCE",
    "QUALIFICATION_DIRECT_REPLY",
    "QUALIFICATION_HANDOFF_EMAIL",
    "QUALIFICATION_OFFER_GATE",
    "RAG_SEARCH",
    "BOT_BUILD_REQUEST",
    "BOT_PARSE_RESPONSE",
    "BOT_SAVE_MEMORY",
    "RESPONSE_CHUNKER_FINAL",
];

const ASSISTANT_FAILURE_CODE = `// ${MARKER}: falló algo entre recibir el mensaje y responder. El cliente recibe una respuesta, queda el
// registro y el error sigue su curso, para que Simplia reciba su alerta.
// ESTE NODO TIENE QUE ESTAR ARRIBA DE TODO EN EL LIENZO. Un nodo con alwaysOutputData activa las dos salidas al fallar, y
// n8n corre primero la rama de más arriba: al lanzar aquí se corta la ejecución antes de seguir con datos vacíos.
${HELPERS}const failed = $input.first().json ?? {};
// Code lo trae en error (texto), Postgres en message y HTTP en error.message.
const reason = String(failed.error?.message || failed.message || (typeof failed.error === 'string' ? failed.error : '') || 'Sin detalle').replace(/ \\[line \\d+\\]$/, '');
let failedNode = 'BOT_OPENAI_CHAT';
try { failedNode = $prevNode.name || failedNode; } catch (error) { /* sin nodo previo */ }
// BOT_PARSE_RESPONSE ya le avisó al cliente antes de lanzar estos dos.
if (/^OpenAI (rechazó la petición|devolvió una respuesta vacía)/.test(reason)) throw new Error(reason);
await postCustomerMessage(${MODEL_NOTICE});
await recordIncident('model_failed', failedNode + ': ' + reason);
throw new Error((failedNode === 'BOT_OPENAI_CHAT' ? 'No se pudo llamar a OpenAI: ' : 'Falló ' + failedNode + ': ') + reason);
`;

export const patchWorkflow = (workflow) => {
    const notice = workflow.nodes.find((node) => node.name === "ASSISTANT_FAILURE_NOTICE");
    assert(notice?.parameters?.jsCode, "ASSISTANT_FAILURE_NOTICE no encontrado: falta el parche anterior");
    if (notice.parameters.jsCode.includes(MARKER)) return workflow;
    notice.parameters.jsCode = ASSISTANT_FAILURE_CODE;

    const top = Math.min(...workflow.nodes.map((node) => node.position?.[1] ?? 0));
    notice.position = [notice.position[0], top - 400];

    for (const clean of SPINE) {
        const node = workflow.nodes.find((item) => cleanNodeName(item.name) === clean);
        assert(node, `${clean} no encontrado`);
        const main = workflow.connections[node.name]?.main;
        assert(main?.[0]?.length, `${clean}: sin salida principal`);
        assert(!main[1]?.length, `${clean}: ya tiene salida de error`);
        node.onError = "continueErrorOutput";
        main[1] = [{ node: notice.name, type: "main", index: 0 }];
    }
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_no_customer_left_spine_2026-11-05.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado (${workflow.nodes.length} nodos)`);
    }
}
