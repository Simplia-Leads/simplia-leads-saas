// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-12-02). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// La cuenta de OpenAI del negocio sin saldo o con la clave inválida ya no alerta a Simplia (citas y reuniones,
// 2026-12-02). docs/qualification/MAPA_DE_LA_CONVERSACION.md, N8N_WORKFLOW.md §79.
//
// Origen: Metrovalores Casa de Valores (2026-12-02, ejecuciones 231213 y 231237 de reuniones) guardó una clave de una
// cuenta de OpenAI sin saldo. Cada mensaje terminaba en «You have no credits remaining» y en un WhatsApp + correo a
// Simplia, que no puede arreglar la cuenta de OpenAI de un cliente. El cliente recibía su disculpa y el negocio su
// aviso: lo único que sobraba era la alerta a Simplia.
//
//   - ASSISTANT_FAILURE_NOTICE, BOT_PARSE_RESPONSE y AUDIO_FAILURE_NOTICE mandan `source: 'openai'` cuando la falla
//     viene de OpenAI (BOT_OPENAI_CHAT, la respuesta de error de OpenAI y BOT_WHISPER_TRANSCRIBE), y si
//     qualification-runtime-api responde `alertSimplia: false` (sin saldo o clave inválida Y la clave es del negocio,
//     `organization_openai_bot_key_state.key_source = 'customer'`) terminan sin lanzar. Cualquier otra cosa, o si la
//     función no responde, lanza como siempre.
//   - Devolver [] es seguro porque ninguno de esos tres nodos tiene alwaysOutputData: al fallar solo se activa la
//     salida de error, y no hay una segunda rama que siga con datos vacíos (la trampa por la que el aviso lanza).
//     verify-n8n lo vigila.
//
// Uso: node scripts/n8n_openai_account_failure_2026-12-02.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_openai_account_failure_2026-12-02.mjs --apply
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

export const MARK = "OPENAI_ACCOUNT_FAILURE_2026_12_02";

const WHY = `// ${MARK}: sin saldo o clave inválida en la cuenta de OpenAI DEL NEGOCIO. Lo arregla el negocio (aviso urgente en
// la app y correo con la causa), así que no se lanza: Simplia no recibe una alerta que no puede resolver. Lo decide
// qualification-runtime-api (alertSimplia); si no responde, se lanza como siempre.`;

// La misma línea en los tres nodos: el registro del incidente dice de dónde vino la falla.
const RECORD_OLD = "const recordIncident = async (kind, detail) => {";
const RECORD_NEW = "const recordIncident = async (kind, detail, source) => {";
const BODY_OLD = "conversationId: String(noticeVars.conversation_id), kind, detail: String(detail || '').slice(0, 300) }) });";
const BODY_NEW = "conversationId: String(noticeVars.conversation_id), kind, detail: String(detail || '').slice(0, 300), source: source || 'other' }) });";

const NOTICE_OLD = `await recordIncident('model_failed', failedNode + ': ' + reason);
throw new Error(`;
const NOTICE_NEW = `${WHY}
// [] es seguro: BOT_OPENAI_CHAT no tiene alwaysOutputData, así que su salida normal no corre.
const fromOpenAi = (() => { try { return $prevNode.name === 'BOT_OPENAI_CHAT'; } catch (error) { return false; } })();
const incident = await recordIncident('model_failed', failedNode + ': ' + reason, fromOpenAi ? 'openai' : 'other');
if (fromOpenAi && incident && incident.alertSimplia === false) return [];
throw new Error(`;

const PARSE_HEADER_OLD = "El error sigue: Simplia también recibe el aviso.";
const PARSE_HEADER_NEW = "El error sigue: Simplia también recibe el aviso, salvo si es la cuenta de OpenAI del negocio.";
const PARSE_FAILED_OLD = `const assistantFailed = async (reason) => {
  await postCustomerMessage('Disculpe, tuve un inconveniente para responderle en este momento. Su mensaje quedó registrado y le responderemos por este mismo chat lo antes posible.');
  await recordIncident('model_failed', reason);
};
if (resp.error) {
  const msg = resp.error.message || JSON.stringify(resp.error);
  await assistantFailed(msg);
  throw new Error('OpenAI rechazó la petición: ' + msg);
}`;
const PARSE_FAILED_NEW = `const assistantFailed = async (reason, source) => {
  await postCustomerMessage('Disculpe, tuve un inconveniente para responderle en este momento. Su mensaje quedó registrado y le responderemos por este mismo chat lo antes posible.');
  return recordIncident('model_failed', reason, source);
};
if (resp.error) {
  const msg = resp.error.message || JSON.stringify(resp.error);
  const incident = await assistantFailed(msg, 'openai');
${WHY.replace(/^/gm, "  ")}
  // [] es seguro: este nodo no tiene alwaysOutputData, así que nada sigue después.
  if (incident && incident.alertSimplia === false) return [];
  throw new Error('OpenAI rechazó la petición: ' + msg);
}`;

const AUDIO_OLD = `await recordIncident('audio_failed', reason);
throw new Error(`;
const AUDIO_NEW = `${WHY}
// [] es seguro: BOT_WHISPER_TRANSCRIBE no tiene alwaysOutputData, así que su salida normal no corre.
const fromOpenAi = (() => { try { return $prevNode.name === 'BOT_WHISPER_TRANSCRIBE'; } catch (error) { return false; } })();
const incident = await recordIncident('audio_failed', reason, fromOpenAi ? 'openai' : 'other');
if (fromOpenAi && incident && incident.alertSimplia === false) return [];
throw new Error(`;

const replaceOnce = (code, oldText, newText, label) => {
    assert.equal(code.split(oldText).length, 2, `${label}: texto inesperado`);
    return code.replace(oldText, () => newText);
};

const withSource = (code, label) => replaceOnce(replaceOnce(code, RECORD_OLD, RECORD_NEW, `${label} firma`), BODY_OLD, BODY_NEW, `${label} cuerpo`);

export const patchWorkflow = (workflow) => {
    const node = (name) => workflow.nodes.find((item) => item.name === name);
    const notice = node("ASSISTANT_FAILURE_NOTICE");
    const parse = node("BOT_PARSE_RESPONSE");
    const audio = node("AUDIO_FAILURE_NOTICE");
    assert(notice && parse && audio, "ASSISTANT_FAILURE_NOTICE, BOT_PARSE_RESPONSE o AUDIO_FAILURE_NOTICE no encontrados");
    if (notice.parameters.jsCode.includes(MARK)) return workflow;
    // Devolver [] solo es seguro si el nodo que falló no activa también su salida normal.
    for (const name of ["BOT_OPENAI_CHAT", "BOT_PARSE_RESPONSE", "BOT_WHISPER_TRANSCRIBE"]) {
        assert(!node(name)?.alwaysOutputData, `${name} tiene alwaysOutputData: no se puede terminar sin lanzar`);
    }

    notice.parameters.jsCode = replaceOnce(withSource(notice.parameters.jsCode, "aviso"), NOTICE_OLD, NOTICE_NEW, "aviso");
    parse.parameters.jsCode = replaceOnce(
        replaceOnce(withSource(parse.parameters.jsCode, "parse"), PARSE_HEADER_OLD, PARSE_HEADER_NEW, "parse encabezado"),
        PARSE_FAILED_OLD, PARSE_FAILED_NEW, "parse error",
    );
    audio.parameters.jsCode = replaceOnce(withSource(audio.parameters.jsCode, "audio"), AUDIO_OLD, AUDIO_NEW, "audio");
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_openai_account_failure_2026-12-02.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado`);
    }
}
