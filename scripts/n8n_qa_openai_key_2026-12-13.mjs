// Clave de OpenAI de QA por negocio (citas y reuniones, 2026-12-13, pedido del dueño).
//
// EL PROBLEMA. El arnés de QA nunca llama a OpenAI por su cuenta: manda el mensaje por Chatwoot como un cliente
// más, y quien paga ese turno es la clave que el negocio tiene en su vault (`openai_api_key_bot`). Así que una
// corrida de la batería sobre un negocio REAL —Prodeseg, Test 3, Metrovalores— le cobraba al cliente. La regla de
// aprobación (los $46.66 de agosto) limita cuánto se gasta, pero no de quién sale.
//
// LA REGLA NUEVA. Si la conversación está marcada como prueba silenciosa (`simplia_prueba = silenciosa` en el
// contacto, la marca que pone `scripts/qa/widget-multi-business-suite.mjs` con `--bandeja-temporal`) y el negocio
// tiene cargada `openai_api_key_qa` en /admin, el asistente usa esa clave. En cualquier otro caso usa la del
// negocio, igual que siempre. Sin clave de QA cargada no cambia nada para nadie.
//
// POR QUÉ EN `Resolve Business` Y NO EN LA INSTANTÁNEA. `_shared/silent-test-conversation.ts` lee la marca de
// `cw.conversations_current_v2`, que la recibe con el PRIMER webhook: en el turno 1 puede no estar todavía, y ahí
// el turno caería en la clave del negocio, que es justo lo que queremos evitar. El webhook SÍ trae los atributos
// del contacto (`body.conversation.messages[0].sender.custom_attributes`), que es de donde ya los lee el resto del
// flujo, así que la marca viaja como tercer parámetro de la consulta y no depende de ninguna copia.
//
// EL ALIAS NO CAMBIA. La columna se sigue llamando `openai_api_key_bot`: la leen `Variables`, `BOT_BUILD_REQUEST`
// y los nodos de audio y embeddings por ese nombre. Cambiarlo obligaría a tocarlos todos sin ganar nada.
//
// EL TERCER PARÁMETRO SE NORMALIZA A DOS VALORES. `queryReplacement` se parte por comas (N8N_WORKFLOW.md), y el
// atributo lo puede escribir cualquiera desde el widget. Por eso la expresión no manda el texto del visitante:
// manda 'silenciosa' o cadena vacía, nada más.
//
// Uso: node scripts/n8n_qa_openai_key_2026-12-13.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_qa_openai_key_2026-12-13.mjs --env=pruebas [--apply]
//      Producción, solo con «a producción»: --env=produccion --confirmar-produccion --apply (rama main).
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

export const MARK = "QA_OPENAI_KEY_2026_12_13";

/** Lo que hay hoy: una sola lectura, la clave del negocio. */
export const OLD_KEY_LINE =
    "  public.get_organization_secret(oca.organization_id, 'openai_api_key_bot') as openai_api_key_bot,";

/** Lo que queda: la de QA solo en una conversación de prueba, y solo si existe. */
export const NEW_KEY_LINE = `  -- ${MARK}: en una conversación de prueba silenciosa paga la clave de QA del negocio, si la tiene
  -- cargada en /admin. En cualquier otro caso, la del negocio. El alias no cambia: lo leen Variables,
  -- BOT_BUILD_REQUEST y los nodos de audio y embeddings.
  coalesce(
    case when lower(trim(coalesce($3::text, ''))) = 'silenciosa'
         then public.get_organization_secret(oca.organization_id, 'openai_api_key_qa') end,
    public.get_organization_secret(oca.organization_id, 'openai_api_key_bot')
  ) as openai_api_key_bot,`;

export const OLD_REPLACEMENT =
    "={{ [ String($('Webhook').first().json.query?.integration ?? ''), String($('Webhook').first().json.body?.account?.id ?? '') ] }}";

export const NEW_REPLACEMENT =
    "={{ [ String($('Webhook').first().json.query?.integration ?? ''), String($('Webhook').first().json.body?.account?.id ?? ''), "
    + "(String($('Webhook').first().json.body?.conversation?.messages?.[0]?.sender?.custom_attributes?.simplia_prueba ?? '')"
    + ".trim().toLowerCase() === 'silenciosa' ? 'silenciosa' : '') ] }}";

export const patchWorkflow = (workflow) => {
    const resolve = workflow.nodes.find((candidate) => candidate.name === "Resolve Business");
    assert(resolve, "Resolve Business no encontrado");
    assert.equal(resolve.type, "n8n-nodes-base.postgres", "Resolve Business: ya no es un nodo Postgres");

    const query = String(resolve.parameters.query || "");
    // La marca primero: si no, un segundo parche se quejaría de que «la consulta cambió», que despista.
    assert(!query.includes(MARK), "Resolve Business: el parche ya está aplicado");
    assert.equal(
        query.split(OLD_KEY_LINE).length,
        2,
        "Resolve Business: la lectura de openai_api_key_bot cambió; revisa la consulta antes de parchear",
    );
    resolve.parameters.query = query.replace(OLD_KEY_LINE, () => NEW_KEY_LINE);

    const options = resolve.parameters.options || {};
    assert.equal(
        String(options.queryReplacement || ""),
        OLD_REPLACEMENT,
        "Resolve Business: los parámetros de la consulta cambiaron; el tercero iría en el lugar equivocado",
    );
    resolve.parameters.options = { ...options, queryReplacement: NEW_REPLACEMENT };
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_qa_openai_key_2026-12-13.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado`);
    }
}
