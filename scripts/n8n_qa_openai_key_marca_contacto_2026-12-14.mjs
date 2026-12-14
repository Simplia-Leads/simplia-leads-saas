// La marca de QA se lee del CONTACTO de la conversación, no del primer mensaje (citas y reuniones, 2026-12-14).
//
// EL DEFECTO. Los dos parches anteriores leían la marca de
// `body.conversation.messages[0].sender.custom_attributes`. En el PRIMER webhook de una conversación nueva esa
// ruta viene **null**: Chatwoot todavía no la llena, y solo aparece a partir del segundo mensaje. Resultado: el
// primer turno de cada conversación caía en la clave del negocio, también en un negocio real con la marca
// `silenciosa`, que es justo lo que la clave de QA existe para evitar.
//
// CÓMO SE ENCONTRÓ. El guardián nuevo del arnés (`scripts/qa/widget-multi-business-suite.mjs`), que tras el primer
// turno comprueba que la marca viajó, cortó la corrida del 2026-12-14 con «MARCA NO LLEGÓ AL WEBHOOK (null)». La
// entrega guardada en `bot_event_deliveries` lo confirmó: la marca estaba en otras dos rutas del mismo payload.
//
// LA RUTA BUENA. `body.conversation.meta.sender` es el CONTACTO de la conversación, y viene lleno desde el primer
// webhook. Se lee esa primero; después `body.sender` (el remitente del mensaje, que en uno entrante es ese mismo
// contacto) y por último la ruta vieja, por si una versión de Chatwoot solo trajera esa.
//
//   `??` solo cae al siguiente cuando el anterior es null o undefined. Un `{}` NO cae: si el contacto existe y no
//   tiene atributos, la respuesta correcta es «sin marca», no seguir buscando en otro sitio.
//
// Uso: node scripts/n8n_qa_openai_key_marca_contacto_2026-12-14.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_qa_openai_key_marca_contacto_2026-12-14.mjs --env=pruebas [--apply]
//      Producción, solo con «a producción»: va DESPUÉS de los parches del 2026-12-13 y de `toda_qa`.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

export const MARK = "QA_OPENAI_KEY_MARCA_CONTACTO_2026_12_14";
/** El parche que este continúa. */
export const PREVIOUS_MARK = "QA_OPENAI_KEY_TODA_QA_2026_12_14";

const WEBHOOK = "$('Webhook').first().json";

/** Lo que leían los parches anteriores: solo el primer mensaje. */
const OLD_ATTRS = `${WEBHOOK}.body?.conversation?.messages?.[0]?.sender?.custom_attributes`;
/** Lo que queda: el contacto de la conversación primero, y las otras dos rutas como respaldo. */
const NEW_ATTRS = `(${WEBHOOK}.body?.conversation?.meta?.sender?.custom_attributes`
    + ` ?? ${WEBHOOK}.body?.sender?.custom_attributes`
    + ` ?? ${OLD_ATTRS})`;

const markRead = (attrs) => `String(${attrs}?.simplia_prueba ?? '').trim().toLowerCase()`;

const replacement = (read) =>
    `={{ [ String(${WEBHOOK}.query?.integration ?? ''), String(${WEBHOOK}.body?.account?.id ?? ''), `
    + `(['silenciosa','qa'].includes(${read}) ? ${read} : '') ] }}`;

export const OLD_REPLACEMENT = replacement(markRead(OLD_ATTRS));
export const NEW_REPLACEMENT = replacement(markRead(NEW_ATTRS));

/** La línea de comentario de la consulta, para dejar dicho de dónde sale la marca. */
export const OLD_COMMENT = "  -- y los nodos de audio y embeddings.";
export const NEW_COMMENT = `  -- y los nodos de audio y embeddings. ${MARK}: la marca se lee del contacto de la\n`
    + "  -- conversación (conversation.meta.sender), que viene lleno desde el primer webhook; messages[0].sender\n"
    + "  -- llega null en el primer mensaje, y ese turno caía en la clave del negocio.";

export const patchWorkflow = (workflow) => {
    const resolve = workflow.nodes.find((candidate) => candidate.name === "Resolve Business");
    assert(resolve, "Resolve Business no encontrado");
    assert.equal(resolve.type, "n8n-nodes-base.postgres", "Resolve Business: ya no es un nodo Postgres");

    const query = String(resolve.parameters.query || "");
    assert(!query.includes(MARK), "Resolve Business: el parche ya está aplicado");
    assert(query.includes(PREVIOUS_MARK), `Resolve Business: falta el parche ${PREVIOUS_MARK}; aplícalo primero`);
    assert.equal(
        query.split(OLD_COMMENT).length,
        2,
        "Resolve Business: el comentario de la clave de QA cambió; revisa la consulta antes de parchear",
    );
    resolve.parameters.query = query.replace(OLD_COMMENT, () => NEW_COMMENT);

    const options = resolve.parameters.options || {};
    assert.equal(
        String(options.queryReplacement || ""),
        OLD_REPLACEMENT,
        "Resolve Business: los parámetros de la consulta cambiaron; la marca iría en el lugar equivocado",
    );
    resolve.parameters.options = { ...options, queryReplacement: NEW_REPLACEMENT };
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_qa_openai_key_marca_contacto_2026-12-14.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado`);
    }
}
