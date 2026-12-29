// La clave de QA paga TODA corrida de QA, no solo las silenciosas (citas y reuniones, 2026-12-14, decisión del dueño).
//
// QUÉ FALTABA. El parche anterior (`n8n_qa_openai_key_2026-12-13.mjs`) ató la clave de QA a la marca de prueba
// SILENCIOSA, que el arnés solo pone en las suites de negocios reales. En un negocio de prueba —Prodeseg Test,
// Test 4— la corrida seguía pagándola la clave del negocio. La primera corrida en pruebas lo demostró: 7
// escenarios, cero contactos marcados, y el gasto salió de `openai_api_key_bot`.
//
// LA REGLA DEL DUEÑO: «tanto los negocios de prueba como los de producción, las cosas que sean de QA deben cobrar
// el API key que está seteado en el campo de QA». Así que la marca pasa a tener DOS valores, y cada uno hace una
// cosa distinta:
//
//   simplia_prueba = 'qa'          → paga la clave de QA. Los avisos salen normales.
//   simplia_prueba = 'silenciosa'  → paga la clave de QA Y además no se le avisa nada al negocio.
//
// Silenciar sigue decidiéndolo SOLO 'silenciosa' (`_shared/silent-test-conversation.ts`, que no cambia de regla): en
// un negocio de prueba se quiere ejercitar la derivación, el correo al asesor y la asignación, que es justo lo que
// comprueban los escenarios de «quiero hablar con una persona».
//
// EL RESPALDO SE QUEDA. Si el negocio no tiene `openai_api_key_qa`, el `coalesce` cae en la del negocio y el
// asistente responde igual. Quien exige la clave es el arnés (`scripts/qa/widget-multi-business-suite.mjs`, que
// aborta antes de mandar un solo mensaje): aquí, quitar el respaldo dejaría mudo al asistente ante cualquier
// visitante que escriba la marca a mano.
//
// EL TERCER PARÁMETRO SIGUE SIENDO UNA LISTA CERRADA. `queryReplacement` se parte por comas (N8N_WORKFLOW.md) y el
// atributo lo puede escribir cualquiera desde el widget, así que la expresión nunca manda el texto del visitante:
// manda uno de los dos valores conocidos, o cadena vacía.
//
// Uso: node scripts/n8n_qa_openai_key_toda_qa_2026-12-14.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_qa_openai_key_toda_qa_2026-12-14.mjs --env=pruebas [--apply]
//      Producción, solo con «a producción»: --env=produccion --confirmar-produccion --apply (rama main). Va DESPUÉS
//      del parche del 2026-12-13, que es el que deja la consulta en el estado que este espera.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

export const MARK = "QA_OPENAI_KEY_TODA_QA_2026_12_14";
/** El parche que este continúa: su marca tiene que estar, o la consulta no es la que creemos. */
export const PREVIOUS_MARK = "QA_OPENAI_KEY_2026_12_13";

/** Lo que dejó el parche del 2026-12-13: la clave de QA solo en una conversación silenciosa. */
export const OLD_BLOCK = [
    `  -- ${PREVIOUS_MARK}: en una conversación de prueba silenciosa paga la clave de QA del negocio, si la tiene`,
    "  -- cargada en /admin. En cualquier otro caso, la del negocio. El alias no cambia: lo leen Variables,",
    "  -- BOT_BUILD_REQUEST y los nodos de audio y embeddings.",
    "  coalesce(",
    "    case when lower(trim(coalesce($3::text, ''))) = 'silenciosa'",
].join("\n");

/** Lo que queda: cualquiera de las dos marcas de QA paga la clave de QA. */
export const NEW_BLOCK = [
    `  -- ${PREVIOUS_MARK} + ${MARK}: toda conversación marcada como de QA paga la clave de QA del negocio, si la`,
    "  -- tiene cargada en /admin ('qa' = corrida de QA; 'silenciosa' = corrida de QA que además no le avisa nada al",
    "  -- negocio, que es otra cosa y la decide _shared/silent-test-conversation.ts). Sin clave de QA cargada cae en",
    "  -- la del negocio, para no dejar mudo al asistente. El alias no cambia: lo leen Variables, BOT_BUILD_REQUEST",
    "  -- y los nodos de audio y embeddings.",
    "  coalesce(",
    "    case when nullif(trim(coalesce($3::text, '')), '') is not null",
].join("\n");

/** Cómo lee la expresión el atributo del contacto, tal como viene en el webhook. */
const MARK_READ =
    "String($('Webhook').first().json.body?.conversation?.messages?.[0]?.sender?.custom_attributes?.simplia_prueba ?? '')"
    + ".trim().toLowerCase()";

export const OLD_REPLACEMENT =
    "={{ [ String($('Webhook').first().json.query?.integration ?? ''), String($('Webhook').first().json.body?.account?.id ?? ''), "
    + `(${MARK_READ} === 'silenciosa' ? 'silenciosa' : '') ] }}`;

export const NEW_REPLACEMENT =
    "={{ [ String($('Webhook').first().json.query?.integration ?? ''), String($('Webhook').first().json.body?.account?.id ?? ''), "
    + `(['silenciosa','qa'].includes(${MARK_READ}) ? ${MARK_READ} : '') ] }}`;

export const patchWorkflow = (workflow) => {
    const resolve = workflow.nodes.find((candidate) => candidate.name === "Resolve Business");
    assert(resolve, "Resolve Business no encontrado");
    assert.equal(resolve.type, "n8n-nodes-base.postgres", "Resolve Business: ya no es un nodo Postgres");

    const query = String(resolve.parameters.query || "");
    // La marca propia primero: si no, un segundo parche se quejaría de que «la consulta cambió», que despista.
    assert(!query.includes(MARK), "Resolve Business: el parche ya está aplicado");
    assert(
        query.includes(PREVIOUS_MARK),
        `Resolve Business: falta el parche ${PREVIOUS_MARK}; aplícalo primero`,
    );
    assert.equal(
        query.split(OLD_BLOCK).length,
        2,
        "Resolve Business: la condición de la clave de QA cambió; revisa la consulta antes de parchear",
    );
    resolve.parameters.query = query.replace(OLD_BLOCK, () => NEW_BLOCK);

    const options = resolve.parameters.options || {};
    assert.equal(
        String(options.queryReplacement || ""),
        OLD_REPLACEMENT,
        "Resolve Business: los parámetros de la consulta cambiaron; la marca iría en el lugar equivocado",
    );
    resolve.parameters.options = { ...options, queryReplacement: NEW_REPLACEMENT };
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_qa_openai_key_toda_qa_2026-12-14.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado`);
    }
}
