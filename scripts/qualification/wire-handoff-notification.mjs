// Adds one notification step after a newly completed human handoff. Reuses the
// organization's existing Google/Microsoft mail sender used by doubt alerts.
import { readFileSync, writeFileSync } from 'node:fs';

for (const flow of ['citas', 'reuniones']) {
  const file = `n8n/workflows/${flow}.json`;
  const workflow = JSON.parse(readFileSync(file, 'utf8'));
  const find = (name) => workflow.nodes.find((node) => node.name === name);
  const sender = find('Send a message2')?.parameters?.jsCode;
  if (!sender?.includes('const m = $input.first().json;')) throw new Error(`${flow}: mail sender changed`);
  const direct = find('QUALIFICATION_DIRECT_REPLY');
  if (!direct) throw new Error(`${flow}: direct reply missing`);
  direct.parameters.jsCode = direct.parameters.jsCode.replace(
    'qualification_request_id: r.requestId || null }',
    'qualification_request_id: r.requestId || null, notifyHuman: r.notifyHuman === true }',
  );
  if (!direct.parameters.jsCode.includes('notifyHuman: r.notifyHuman === true')) throw new Error(`${flow}: reply output missing flag`);
  const resolve = find('Resolve Business');
  if (!resolve.parameters.query.includes('as handoff_email')) {
    resolve.parameters.query = resolve.parameters.query.replace(
      '  coalesce(ons.doubts_email, ons.bot_events_email,',
      "  coalesce(nullif(ons.doubts_email, ''), nullif(ons.bot_events_email, '')) as handoff_email,\n  coalesce(ons.doubts_email, ons.bot_events_email,",
    );
  }
  const variables = find('Variables').parameters.assignments.assignments;
  if (!variables.some((item) => item.name === 'handoff_email')) variables.push({
    id: 'qualification-handoff-email', name: 'handoff_email', type: 'string',
    value: "={{ $('Resolve Business').first().json.handoff_email }}",
  });
  if (!variables.some((item) => item.name === 'notify_doubts')) variables.push({
    id: 'qualification-notify-doubts', name: 'notify_doubts', type: 'boolean',
    value: "={{ $('Resolve Business').first().json.notify_doubts }}",
  });
  const mail = sender.replace('const m = $input.first().json;', 'const m = message;');
  const code = `const reply = $input.first().json;
const v = $('Variables').first().json;
if (reply.notifyHuman !== true || v.notify_doubts === false) return [{ json: reply }];
const escapeHtml = (value) => String(value || '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const to = String(v.handoff_email || '').trim();
if (!to) { console.error('Qualification handoff: no business notification email configured'); return [{ json: reply }]; }
const accountUrl = String(v.url_chatwoot || '').replace('/api/v1/accounts/', '/app/accounts/');
const link = accountUrl + 'conversations/' + encodeURIComponent(String(v.conversation_id || ''));
const name = escapeHtml(v.full_name || 'Visitante');
const phone = escapeHtml(v.telephone || v.cellphone || 'No registrado');
const message = {
  to,
  subject: '[SimpliaLeads] Un lead necesita seguimiento',
  html: '<p>Un lead necesita atención de tu equipo.</p><p><strong>Contacto:</strong> ' + name + '</p><p><strong>Teléfono:</strong> ' + phone + '</p><p>La agenda automática se pausó. <a href="' + escapeHtml(link) + '">Abrir conversación</a> para revisar el caso y responder.</p>',
};
try {
  const sendHandoffMail = async () => { ${mail} };
  const result = await sendHandoffMail();
  if (result?.[0]?.json?.sent !== true) console.error('Qualification handoff email could not be sent: ' + String(result?.[0]?.json?.reason || 'provider unavailable'));
} catch (error) { console.error('Qualification handoff email failed: ' + String(error?.message || error)); }
return [{ json: reply }];`;
  const existing = find('QUALIFICATION_HANDOFF_EMAIL');
  if (existing) existing.parameters.jsCode = code;
  else workflow.nodes.push({
    id: 'qualification-handoff-email-notification', name: 'QUALIFICATION_HANDOFF_EMAIL',
    type: 'n8n-nodes-base.code', typeVersion: 2,
    position: [direct.position[0] + 230, direct.position[1]],
    parameters: { jsCode: code },
  });
  workflow.connections.QUALIFICATION_DIRECT_REPLY = { main: [[{ node: 'QUALIFICATION_HANDOFF_EMAIL', type: 'main', index: 0 }]] };
  workflow.connections.QUALIFICATION_HANDOFF_EMAIL = { main: [[{ node: 'BOT_SAVE_MEMORY', type: 'main', index: 0 }]] };
  writeFileSync(file, JSON.stringify(workflow, null, 2) + '\n');
  console.log(`${flow}: handoff notification wired`);
}
