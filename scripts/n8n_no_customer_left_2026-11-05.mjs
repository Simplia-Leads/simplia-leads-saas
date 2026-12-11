// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-11-05). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Mapa de la conversación, fase 4 (citas y reuniones): que ningún cliente se quede sin respuesta.
//
//   BOT_PARSE_RESPONSE      si OpenAI rechaza la petición o responde vacío, le avisa al cliente y deja el registro
//                           ANTES de lanzar el error, que sigue su curso: el flujo de soporte técnico avisa a
//                           Simplia como siempre. Antes el cliente no recibía nada.
//   ASSISTANT_FAILURE_NOTICE (nuevo)  lo mismo si la llamada ni siquiera llega a responder (BOT_OPENAI_CHAT).
//   AUDIO_FAILURE_NOTICE     (nuevo)  si no se puede descargar o transcribir un audio, le pide que lo escriba.
//   OUT_OF_HOURS_NOTICE      (nuevo)  fuera de horario, un aviso por conversación con la hora en que le responderán.
//                                     No aplica con el asistente apagado ni con una persona atendiendo.
//
// Todos registran en `assistant_incidents` (qualification-runtime-api → record_assistant_incident): de ahí salen el
// aviso en la app y el motivo en «Leads para atender». No se usa `continueRegularOutput`: enmascararía el fallo.
//
// Uso: node scripts/n8n_no_customer_left_2026-11-05.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_no_customer_left_2026-11-05.mjs --apply
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

export const MARKER = "NO_CUSTOMER_LEFT_2026_11_05";

// Compartido por los nodos: escribir al cliente y registrar. Nada de esto puede tapar el error original.
export const HELPERS = `const noticeVars = (() => { try { return $('Variables').first().json ?? {}; } catch (e) { return {}; } })();
const postCustomerMessage = async (content) => {
  try {
    await this.helpers.httpRequest({ method: 'POST', url: String(noticeVars.url_chatwoot || '') + 'conversations/' + String(noticeVars.conversation_id) + '/messages',
      headers: { api_access_token: noticeVars.chatwoot_api_token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, message_type: 'outgoing', private: false }) });
  } catch (error) { /* si Chatwoot tampoco responde, queda el registro y el aviso a Simplia */ }
};
const recordIncident = async (kind, detail) => {
  try {
    const raw = await this.helpers.httpRequest({ method: 'POST', url: 'https://imfgvtcqisknzuyzhsur.supabase.co/functions/v1/qualification-runtime-api',
      headers: { 'Content-Type': 'application/json', 'x-bot-runtime-secret': String(noticeVars.bot_runtime_secret || '') },
      body: JSON.stringify({ action: 'record_assistant_incident', organizationId: noticeVars.organization_id, projectId: noticeVars.project_id,
        conversationId: String(noticeVars.conversation_id), kind, detail: String(detail || '').slice(0, 300) }) });
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch (error) { return null; }
};
`;

export const MODEL_NOTICE = "'Disculpe, tuve un inconveniente para responderle en este momento. Su mensaje quedó registrado y le responderemos por este mismo chat lo antes posible.'";

const OLD_ERROR = `if (resp.error) {
  const msg = resp.error.message || JSON.stringify(resp.error);
  throw new Error('OpenAI rechazó la petición: ' + msg);
}`;
const NEW_ERROR = `// ${MARKER}: el cliente recibe una respuesta y el negocio se entera. El error sigue: Simplia también recibe el aviso.
${HELPERS}const assistantFailed = async (reason) => {
  await postCustomerMessage(${MODEL_NOTICE});
  await recordIncident('model_failed', reason);
};
if (resp.error) {
  const msg = resp.error.message || JSON.stringify(resp.error);
  await assistantFailed(msg);
  throw new Error('OpenAI rechazó la petición: ' + msg);
}`;
const OLD_EMPTY = `if (!content || !String(content).trim()) {
  throw new Error('OpenAI devolvió una respuesta vacía (finish_reason: ' + (choice.finish_reason || 'desconocido') + ').');
}`;
const NEW_EMPTY = `if (!content || !String(content).trim()) {
  await assistantFailed('Respuesta vacía del modelo (' + (choice.finish_reason || 'desconocido') + ')');
  throw new Error('OpenAI devolvió una respuesta vacía (finish_reason: ' + (choice.finish_reason || 'desconocido') + ').');
}`;

const ASSISTANT_FAILURE_CODE = `// ${MARKER}: la llamada a OpenAI no llegó a responder (red, tiempo de espera). El cliente recibe una respuesta,
// queda el registro y el error sigue su curso para que Simplia también reciba el aviso.
${HELPERS}const failure = $input.first().json?.error;
const reason = String(failure?.message || failure || 'No se pudo llamar al modelo');
await postCustomerMessage(${MODEL_NOTICE});
await recordIncident('model_failed', reason);
throw new Error('No se pudo llamar a OpenAI: ' + reason);
`;

const AUDIO_FAILURE_CODE = `// ${MARKER}: no se pudo descargar o transcribir un audio. Antes el cliente no recibía nada.
${HELPERS}const failure = $input.first().json?.error;
const reason = String(failure?.message || failure || 'No se pudo transcribir el audio');
await postCustomerMessage('Disculpe, no pude escuchar su audio. ¿Me lo puede escribir, por favor?');
await recordIncident('audio_failed', reason);
throw new Error('No se pudo procesar el audio: ' + reason);
`;

const OUT_OF_HOURS_CODE = `// ${MARKER}: fuera de horario, un aviso por conversación con la hora en que le responderán. El lead queda en
// «Leads para atender». Sin aviso si el negocio apagó el asistente o si una persona ya lo atiende.
${HELPERS}const schedule = $('activation schedule').first().json?.debug_schedule ?? {};
if (schedule.reason === 'bot_disabled') return [];
let personAttending = false;
try { personAttending = $('Incoming Message?').first().json.body?.sender?.custom_attributes?.agente === true; } catch (e) { personAttending = false; }
if (personAttending) return [];

const DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DAY_NAMES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const hours = schedule.serviceHours ?? {};
const today = Number(schedule.day ?? new Date().getDay());
const minutesNow = Number(schedule.minutes ?? 0);
const toMinutes = (value) => { const [h, m] = String(value || '').split(':').map(Number); return Number.isFinite(h) ? h * 60 + (m || 0) : null; };
const opensAt = () => {
  for (let offset = 0; offset <= 7; offset += 1) {
    const dayIndex = (today + offset) % 7;
    const window = hours[DAY_KEYS[dayIndex]];
    if (!window?.enabled) continue;
    const start = toMinutes(window.start);
    if (start === null || (offset === 0 && start <= minutesNow)) continue;
    const when = String(window.start).slice(0, 5);
    if (offset === 0) return 'hoy a las ' + when;
    if (offset === 1) return 'mañana a las ' + when;
    return 'el ' + DAY_NAMES[dayIndex] + ' a las ' + when;
  }
  return null;
};
const next = opensAt();
const notice = 'Gracias por escribirnos. En este momento estamos fuera de horario. '
  + (next ? 'Le responderemos a partir de ' + next + '.' : 'Le responderemos en cuanto estemos disponibles.');
const recorded = await recordIncident('out_of_hours', next || 'sin horario próximo');
if (recorded?.notify === true) await postCustomerMessage(notice);
return [];
`;

const newNode = (id, name, jsCode, position) => ({
    parameters: { jsCode }, id, name, type: "n8n-nodes-base.code", typeVersion: 2, position,
});

const connectError = (workflow, nodeName, target) => {
    const node = workflow.nodes.find((item) => item.name === nodeName);
    assert(node, `${nodeName} no encontrado`);
    node.onError = "continueErrorOutput";
    const main = workflow.connections[nodeName]?.main;
    assert(main?.[0]?.length, `${nodeName}: sin salida principal`);
    main[1] = [{ node: target, type: "main", index: 0 }];
};

const replaceOnce = (node, oldText, newText) => {
    assert.equal(node.parameters.jsCode.split(oldText).length, 2, `${node.name}: el ancla no aparece exactamente una vez: ${oldText.slice(0, 70)}`);
    node.parameters.jsCode = node.parameters.jsCode.replace(oldText, () => newText);
};

export const patchWorkflow = (workflow) => {
    const parse = workflow.nodes.find((item) => item.name === "BOT_PARSE_RESPONSE");
    assert(parse?.parameters?.jsCode, "BOT_PARSE_RESPONSE no encontrado");
    if (parse.parameters.jsCode.includes(MARKER)) return workflow;
    replaceOnce(parse, OLD_ERROR, NEW_ERROR);
    replaceOnce(parse, OLD_EMPTY, NEW_EMPTY);

    const positionNear = (name, dx, dy) => {
        const [x, y] = workflow.nodes.find((item) => item.name === name).position;
        return [x + dx, y + dy];
    };
    workflow.nodes.push(
        newNode("b0c1f001-0000-4000-8000-000000000001", "ASSISTANT_FAILURE_NOTICE", ASSISTANT_FAILURE_CODE, positionNear("BOT_OPENAI_CHAT", 208, 160)),
        newNode("b0c1f001-0000-4000-8000-000000000002", "AUDIO_FAILURE_NOTICE", AUDIO_FAILURE_CODE, positionNear("BOT_WHISPER_TRANSCRIBE", 208, 160)),
        newNode("b0c1f001-0000-4000-8000-000000000003", "OUT_OF_HOURS_NOTICE", OUT_OF_HOURS_CODE, positionNear("No Operation, do nothing4", 0, 160)),
    );
    connectError(workflow, "BOT_OPENAI_CHAT", "ASSISTANT_FAILURE_NOTICE");
    connectError(workflow, "BOT_WHISPER_TRANSCRIBE", "AUDIO_FAILURE_NOTICE");
    connectError(workflow, "Download Audio1", "AUDIO_FAILURE_NOTICE");
    const schedule = workflow.connections["Does it meet the schedule?"].main;
    assert.equal(schedule[1]?.[0]?.node, "No Operation, do nothing4", "La rama de fuera de horario cambió");
    schedule[1].push({ node: "OUT_OF_HOURS_NOTICE", type: "main", index: 0 });
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_no_customer_left_2026-11-05.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado (${workflow.nodes.length} nodos)`);
    }
}
