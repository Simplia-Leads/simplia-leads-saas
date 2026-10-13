import fs from 'node:fs';

const edge = (node) => ({ node, type: 'main', index: 0 });

for (const kind of ['citas', 'reuniones']) {
  const path = `n8n/workflows/${kind}.json`;
  const workflow = JSON.parse(fs.readFileSync(path, 'utf8'));
  const connect = (from, ...targets) => {
    if (!workflow.nodes.some((node) => node.name === from)
      || targets.some((target) => !workflow.nodes.some((node) => node.name === target))) {
      throw new Error(`Missing booking node in ${kind}: ${from} -> ${targets.join(', ')}`);
    }
    workflow.connections[from] = { main: [targets.map(edge)] };
  };

  if (kind === 'citas') {
    // A successful insert must be reflected in the request state before the
    // customer email and conversion event are emitted.
    connect('create new appointment', 'QUALIFICATION_CONFIRM_BOOKING');
    connect('QUALIFICATION_CONFIRM_BOOKING', 'META_CAPI_GATE', 'Appointment Email');
  } else {
    // Calendar creation supplies the meeting id/link for the DB row. Keep
    // every customer-facing confirmation behind DB insert and state commit.
    connect('Create an event', 'TRIAL_PERSIST_GATE');
    connect('create new appointment', 'QUALIFICATION_CONFIRM_BOOKING');
    connect('QUALIFICATION_CONFIRM_BOOKING', 'META_CAPI_GATE', 'Meeting Email');
    connect('retrieve values ​​from custom attributes');

    // A calendar event exists before the DB row because its link is stored in
    // that row. Cancel it and tell both customer and team if the insert fails.
    const create = workflow.nodes.find((node) => node.name === 'create new appointment');
    create.onError = 'continueErrorOutput';
    const existingDelete = workflow.nodes.find((node) => node.name === 'Delete an event');
    const rollbackCode = existingDelete.parameters.jsCode
      .replace("$('delete quote').first().json.meeting_id", "$('Create an event').first().json.id");
    if (!workflow.nodes.some((node) => node.name === 'QUALIFICATION_ROLLBACK_EVENT')) {
      workflow.nodes.push({
        parameters: { jsCode: `try {\n${rollbackCode}\n} catch (error) {\n  return [{ json: { deleted: false, error: String(error?.message || error) } }];\n}` },
        id: 'qualification-rollback-event', name: 'QUALIFICATION_ROLLBACK_EVENT',
        type: 'n8n-nodes-base.code', typeVersion: 2,
        position: [create.position[0] + 280, create.position[1] + 260],
      });
      workflow.nodes.push({
        parameters: { jsCode: `const v = $('Variables').first().json;
const rollback = $input.first().json;
const base = String(v.url_chatwoot || '').replace(/\\/+$/, '');
const conversationId = String(v.conversation_id || '').trim();
const token = String(v.chatwoot_api_token || '').trim();
if (!base || !conversationId || !token) throw new Error('Chatwoot booking failure notice is not configured.');
const endpoint = base + '/conversations/' + encodeURIComponent(conversationId) + '/messages';
const headers = { api_access_token: token, 'Content-Type': 'application/json' };
await this.helpers.httpRequest({ method: 'POST', url: endpoint, headers,
  body: JSON.stringify({ content: 'No pude confirmar la reserva por un problema técnico. Un asesor revisará tu solicitud; todavía no tienes una reunión confirmada.', message_type: 'outgoing', private: false }) });
await this.helpers.httpRequest({ method: 'POST', url: endpoint, headers,
  body: JSON.stringify({ content: 'Falló el registro de una reunión. Evento cancelado: ' + Boolean(rollback.deleted) + '. Revisar esta conversación y el calendario.', message_type: 'outgoing', private: true }) });
if (!rollback.deleted) throw new Error('Calendar event could not be canceled after booking insert failure.');
return [{ json: { notified: true, eventCanceled: true } }];` },
        id: 'qualification-booking-insert-failure', name: 'QUALIFICATION_BOOKING_INSERT_FAILURE',
        type: 'n8n-nodes-base.code', typeVersion: 2,
        position: [create.position[0] + 560, create.position[1] + 260],
      });
    }
    workflow.connections['create new appointment'] = { main: [
      [edge('QUALIFICATION_CONFIRM_BOOKING')], [edge('QUALIFICATION_ROLLBACK_EVENT')],
    ] };
    connect('QUALIFICATION_ROLLBACK_EVENT', 'QUALIFICATION_BOOKING_INSERT_FAILURE');
  }

  fs.writeFileSync(path, `${JSON.stringify(workflow, null, 2)}\n`);
}
