// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-11-18). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// «Ofrecer contacto con un asesor sin agendar» (citas y reuniones, 2026-11-18). Opción de cada negocio:
// el runtime decide si ofrecer y entrega la línea una sola vez por solicitud en `offerContact`
// (qualification-runtime-api → presentLeadStep). n8n solo la agrega en código, nunca la redacta el modelo:
//   - QUALIFICATION_DIRECT_REPLY: al pedir los datos (`ask_field`), debajo de la lista.
//   - BOT_PARSE_RESPONSE: al pasar a los horarios (`ready_to_book`), al final de la respuesta del modelo,
//     salvo en una confirmación.
// Sin la opción, `offerContact` no llega y nada cambia.
// Uso: node scripts/n8n_contact_offer_2026-11-18.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_contact_offer_2026-11-18.mjs --apply
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

export const MARK = "CONTACT_OFFER_2026_11_18";

const ASK_FIELD_OLD = String.raw`r.prompt || r.field?.question || 'Para continuar necesito un dato más.'].filter(Boolean).join('\n\n');`;
const ASK_FIELD_NEW = String.raw`r.prompt || r.field?.question || 'Para continuar necesito un dato más.',
    // ${MARK}: oferta de contacto sin agendar, opción del negocio; la línea la entrega el runtime una vez.
    r.offerContact || ''].filter(Boolean).join('\n\n');`;

const PENDING_OLD = String.raw`output = 'Con gusto le ayudo con eso.\n\n🔒 Para continuar, aún necesito:\n• ' + pendingLabel;`;
const PENDING_NEW = String.raw`output = 'Con gusto le ayudo con eso.\n\n🔒 Para continuar, aún necesito:\n• ' + pendingLabel
    + (r.offerContact ? '\n\n' + r.offerContact : '');`;

const PARSE_RETURN = "return [{ json: { output } }];";
export const PARSE_BLOCK = String.raw`// ${MARK}: «Ofrecer contacto con un asesor sin agendar», opción del negocio. El runtime entrega la
// línea una sola vez por solicitud al pasar a los horarios; se agrega en código y nunca la redacta el
// modelo. En una confirmación ya no tiene sentido.
if (runtime && runtime.stage === 'enforce' && runtime.action === 'ready_to_book'
  && typeof runtime.offerContact === 'string' && runtime.offerContact.trim()
  && !/(?:ha sido registrad[ao]|ha sido agendad[ao]|qued[oó] (?:agendad|registrad|confirmad))/i.test(String(output || ''))
  && !String(output || '').includes(runtime.offerContact.trim())) {
  output = String(output || '').trimEnd() + '\n\n' + runtime.offerContact.trim();
}
`;

const replaceOnce = (code, oldText, newText, label) => {
    assert.equal(code.split(oldText).length, 2, `${label}: texto inesperado`);
    return code.replace(oldText, () => newText);
};

export const patchWorkflow = (workflow) => {
    const reply = workflow.nodes.find((item) => item.name === "QUALIFICATION_DIRECT_REPLY");
    const parse = workflow.nodes.find((item) => item.name === "BOT_PARSE_RESPONSE");
    assert(reply && parse, "QUALIFICATION_DIRECT_REPLY o BOT_PARSE_RESPONSE no encontrados");
    if (reply.parameters.jsCode.includes(MARK) && parse.parameters.jsCode.includes(MARK)) return workflow;

    let replyCode = replaceOnce(reply.parameters.jsCode, ASK_FIELD_OLD, ASK_FIELD_NEW, "ask_field");
    replyCode = replaceOnce(replyCode, PENDING_OLD, PENDING_NEW, "ask_field pendiente");
    reply.parameters.jsCode = replyCode;

    const parseCode = parse.parameters.jsCode;
    assert(parseCode.trimEnd().endsWith(PARSE_RETURN), "BOT_PARSE_RESPONSE: no termina en el return esperado");
    const at = parseCode.lastIndexOf(PARSE_RETURN);
    parse.parameters.jsCode = parseCode.slice(0, at) + PARSE_BLOCK + parseCode.slice(at);
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_contact_offer_2026-11-18.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado`);
    }
}
