// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-11-30). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Que el aviso al equipo llegue SIEMPRE que el asistente prometió una persona (citas y reuniones, 2026-11-30).
// docs/operacion/REPARTO_DE_LEADS_POR_PRODUCTO.md, N8N_WORKFLOW.md.
//
//   - TEAM_HANDOFF_GUARD (nuevo) reemplaza la cadena `link id2 → Send a message2 Fields → Send a message2` y el
//     `No Operation, do nothing2`. Recibe las DOS salidas de `have doubts?`, que se queda igual (lo vigilan
//     verify-n8n y conversationIdentityLabels):
//       · Motor apagado y `tiene_dudas` (asistente sin versión publicada, o después de reservar): aviso
//         `handoff_no_engine` por el despachador (SES, asesor + negocio). Antes salía por el Gmail del negocio,
//         solo a doubts_email, solo con correo conectado y en modo real, y sin mirar notify_doubts: en prueba
//         no llegaba nunca.
//       · Motor encendido y el modelo escribió PLANTILLA_CLIENTE_TIENE_DUDAS sin que el motor derivara: se
//         registra la derivación `model_promised` (no cobra como SQL) y sale el aviso de siempre.
//   - QUALIFICATION_HANDOFF_EMAIL manda `productHint`: el producto que n8n detectó en ESTE turno, para repartir
//     el lead cuando no hay preguntas filtro.
//   - QUALIFICATION_BOOKING_INSERT_FAILURE (solo reuniones): «Un asesor revisará tu solicitud» ahora avisa al
//     asesor y al negocio (`notify_team`, `booking_failed`).
//
// Uso: node scripts/n8n_team_handoff_guard_2026-11-30.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_team_handoff_guard_2026-11-30.mjs --apply
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

export const MARK = "TEAM_HANDOFF_GUARD_2026_11_30";
export const GUARD_NAME = "TEAM_HANDOFF_GUARD";
// Fijo a propósito: el despliegue protegido compara lo vivo + el parche con lo versionado, ids incluidos.
const GUARD_ID = "5d2b8f0e-6a4c-4b7e-9f31-2026113000a1";
const REMOVED = ["link id2", "Send a message2 Fields", "Send a message2", "No Operation, do nothing2"];

export const GUARD_CODE = `// ${MARK}: el asistente prometió que una persona contactará al cliente. El aviso tiene que llegar al asesor y al
// negocio aunque esa promesa no la haya decidido el motor (docs/operacion/REPARTO_DE_LEADS_POR_PRODUCTO.md).
//  - Motor apagado (sin versión publicada, o después de reservar) y tiene_dudas: aviso handoff_no_engine.
//  - Motor encendido y el modelo escribió PLANTILLA_CLIENTE_TIENE_DUDAS sin que el motor derivara: derivación
//    real model_promised, que no cobra como SQL.
// Nunca lanza: corre después de responderle al cliente, y un fallo aquí no puede cortar nada. Si el envío
// inmediato falla, el cron del despachador lo manda en menos de 2 minutos.
const RUNTIME_URL = 'https://imfgvtcqisknzuyzhsur.supabase.co/functions/v1/qualification-runtime-api';
const DISPATCHER_URL = 'https://imfgvtcqisknzuyzhsur.supabase.co/functions/v1/qualification-handoff-dispatcher';
const pass = (guard) => [{ json: { ...($input.first()?.json || {}), team_handoff_guard: guard } }];
const read = (name) => { try { return $(name).first().json || {}; } catch (_) { return {}; } };
try {
  const v = read('Variables');
  const secret = String(v.bot_runtime_secret || '').trim();
  if (!secret) return pass('no_secret');
  const matcher = read('PIPELINE_STAGE_MATCHER');
  const runtime = read('QUALIFICATION_RUNTIME_ADVANCE');
  const engineOn = matcher.runtime_override === true;
  const action = String(runtime.action || '');
  // Lo mismo que evalúa have doubts? en su salida verdadera.
  const promisedWithoutEngine = !engineOn && matcher.pipeline_stage === 'tiene_dudas';
  // matcher_stage = lo que escribió el modelo; con el motor encendido no decide la etapa, pero dice qué prometió.
  const promisedByModel = engineOn && matcher.matcher_stage === 'tiene_dudas'
    && String(runtime.status || '') !== 'handoff'
    && !['handoff', 'handoff_pending', 'offer_handoff', 'handoff_configuration'].includes(action);
  if (!promisedWithoutEngine && !promisedByModel) return pass('nada');

  const webhook = read('Webhook');
  const messageId = String(webhook.body?.conversation?.messages?.[0]?.id || webhook.body?.id || '').trim();
  const early = read('EXTRAER_DATOS_TEMPRANO');
  const productHint = String(early.custom_attributes?.producto
    || webhook.body?.conversation?.meta?.sender?.custom_attributes?.producto
    || webhook.body?.sender?.custom_attributes?.producto || '').trim().slice(0, 200);
  const identity = { organizationId: v.organization_id, projectId: v.project_id, conversationId: String(v.conversation_id) };
  const post = async (url, body) => {
    const raw = await this.helpers.httpRequest({ method: 'POST', url,
      headers: { 'Content-Type': 'application/json', 'x-bot-runtime-secret': secret }, body: JSON.stringify(body) });
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  };
  const registered = await post(RUNTIME_URL, promisedByModel
    ? { action: 'record_promised_handoff', ...identity, messageId, productHint }
    : { action: 'notify_team', kind: 'handoff_no_engine', ...identity, productHint });
  const dispatch = registered?.notifyHuman === true && registered.requestId
    ? { requestId: registered.requestId, productHint }
    : registered?.teamNoticeId ? { teamNoticeId: registered.teamNoticeId, productHint } : null;
  if (dispatch) {
    try { await post(DISPATCHER_URL, dispatch); } catch (_) { console.error('Team handoff: notification queued for retry'); }
  }
  return pass(promisedByModel ? 'model_promised' : 'handoff_no_engine');
} catch (error) {
  console.error('Team handoff guard failed:', error?.message || error);
  return pass('error');
}`;

const HINT_OLD = "body: JSON.stringify({ requestId: reply.qualification_request_id }) });";
const HINT_NEW = `body: JSON.stringify({ requestId: reply.qualification_request_id,
      // ${MARK}: el producto que n8n detectó en este turno, para repartir el lead cuando no hay preguntas filtro.
      productHint: (() => { try {
        const early = $('EXTRAER_DATOS_TEMPRANO').first().json || {};
        const hook = $('Webhook').first().json || {};
        return String(early.custom_attributes?.producto || hook.body?.conversation?.meta?.sender?.custom_attributes?.producto
          || hook.body?.sender?.custom_attributes?.producto || '').trim().slice(0, 200);
      } catch (_) { return ''; } })() }) });`;

const BOOKING_OLD = "if (!rollback.deleted) throw new Error('Calendar event could not be canceled after booking insert failure.');";
const BOOKING_NEW = `// ${MARK}: «Un asesor revisará tu solicitud» tiene que llegarle a alguien: aviso al asesor y al negocio.
try {
  await this.helpers.httpRequest({ method: 'POST', url: 'https://imfgvtcqisknzuyzhsur.supabase.co/functions/v1/qualification-runtime-api',
    headers: { 'Content-Type': 'application/json', 'x-bot-runtime-secret': String(v.bot_runtime_secret || '') },
    body: JSON.stringify({ action: 'notify_team', kind: 'booking_failed', organizationId: v.organization_id,
      projectId: v.project_id, conversationId, detail: 'Evento cancelado: ' + Boolean(rollback.deleted) }) });
} catch (_) { /* la nota privada y el aviso en la app siguen en pie */ }
${BOOKING_OLD}`;

const replaceOnce = (code, oldText, newText, label) => {
    assert.equal(code.split(oldText).length, 2, `${label}: texto inesperado`);
    return code.replace(oldText, () => newText);
};

export const patchWorkflow = (workflow) => {
    const node = (name) => workflow.nodes.find((item) => item.name === name);
    if (node(GUARD_NAME)) return workflow;

    const doubts = node("have doubts?");
    const anchor = node("link id2");
    const email = node("QUALIFICATION_HANDOFF_EMAIL");
    assert(doubts && anchor && email, "have doubts?, link id2 o QUALIFICATION_HANDOFF_EMAIL no encontrados");
    for (const name of REMOVED) assert(node(name), `${name} no encontrado`);
    // Lo que se borra no puede alimentar a nada más.
    for (const name of REMOVED) {
        const outgoing = (workflow.connections[name]?.main || []).flat().map((link) => link.node);
        assert(outgoing.every((target) => REMOVED.includes(target)), `${name} alimenta a ${outgoing.join(", ")}`);
    }

    workflow.nodes = workflow.nodes.filter((item) => !REMOVED.includes(item.name));
    for (const name of REMOVED) delete workflow.connections[name];
    workflow.nodes.push({
        parameters: { jsCode: GUARD_CODE },
        id: GUARD_ID,
        name: GUARD_NAME,
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [...anchor.position],
    });
    workflow.connections["have doubts?"] = {
        main: [
            [{ node: GUARD_NAME, type: "main", index: 0 }],
            [{ node: GUARD_NAME, type: "main", index: 0 }],
        ],
    };

    email.parameters.jsCode = replaceOnce(email.parameters.jsCode, HINT_OLD, HINT_NEW, "productHint");

    const booking = node("QUALIFICATION_BOOKING_INSERT_FAILURE");
    if (booking) booking.parameters.jsCode = replaceOnce(booking.parameters.jsCode, BOOKING_OLD, BOOKING_NEW, "reserva fallida");
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_team_handoff_guard_2026-11-30.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado`);
    }
}
