// One-business test reset. Does not touch billing, appointments, credentials,
// users, integrations or configuration. See docs/operacion/REINICIO_CONVERSACIONES_POR_NEGOCIO.md.
const organizationId = 'c4db1264-cb2a-4abe-ad25-df2381ba3dd4';
const expectedBase = 'https://chatwoot-test3.simpliaconsulting.com';
const expectedAccount = 1;
const base = process.env.VITE_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE;
if (!base || !key) throw new Error('Supabase credentials missing');
const apply = process.argv.includes('--apply');
// --with-contacts also deletes every Chatwoot contact of this test account (the
// web widget creates one per visitor) and its snapshot rows.
const withContacts = process.argv.includes('--with-contacts');
const rest = async (schema, resource, method = 'GET', body) => {
  const response = await fetch(`${base}/rest/v1/${resource}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${key}`,
      [method === 'GET' ? 'Accept-Profile' : 'Content-Profile']: schema,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(method === 'DELETE' ? { Prefer: 'return=representation' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${schema}.${resource}: HTTP ${response.status} ${text.slice(0, 250)}`);
  return text ? JSON.parse(text) : null;
};
const mappings = await rest('public', `organization_chatwoot_accounts?select=chatwoot_base_url,chatwoot_account_id&organization_id=eq.${organizationId}`);
if (mappings.length !== 1 || mappings[0].chatwoot_base_url?.replace(/\/$/, '') !== expectedBase
  || Number(mappings[0].chatwoot_account_id) !== expectedAccount) {
  throw new Error('Organization does not match the expected Chatwoot instance/account');
}
const secret = await rest('public', 'rpc/get_organization_secret', 'POST',
  { p_organization_id: organizationId, p_secret_key: 'chatwoot_api_token' });
if (typeof secret !== 'string' || !secret) throw new Error('Chatwoot token unavailable');
const chatwoot = async (route, method = 'GET') => {
  const response = await fetch(`${expectedBase}/api/v1/accounts/${expectedAccount}/${route}`, {
    method, headers: { api_access_token: secret },
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Chatwoot ${method} ${route}: HTTP ${response.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
};
const listConversations = async () => {
  const rows = [];
  for (let page = 1; page <= 100; page++) {
    const result = await chatwoot(`conversations?status=all&page=${page}`);
    const batch = result?.data?.payload || [];
    rows.push(...batch);
    if (batch.length === 0) return rows;
  }
  throw new Error('Chatwoot pagination exceeded 100 pages');
};
const conversations = await listConversations();
const contacts = [...new Set(conversations.map((conversation) =>
  conversation.contact_id || conversation.meta?.sender?.id))];
if (contacts.some((id) => !Number.isSafeInteger(Number(id)) || Number(id) <= 0)) {
  throw new Error('Conversation without a valid contact ID');
}
console.log(`Chatwoot account ${expectedAccount}: ${conversations.length} conversations, ${contacts.length} contacts linked to those conversations`);
const targets = [
  ['public', 'qualification_requests'], ['public', 'qualification_runtime_alerts'],
  ['public', 'lead_qualifying_answers'], ['public', 'lead_assignments'],
  ['public', 'n8n_followups_sent'], ['public', 'n8n_chat_histories'],
  ['public', 'n8n_error_logs', '&conversation_id=not.is.null'],
  ['cw', 'reporting_events_v2'], ['cw', 'conversations_current_v2'],
  ['cw', 'raw_ingest_v2'], ['cw', 'conversation_inventory_state'],
  ['cw', 'conversation_source_tombstones'], ['cw', 'qa_conversation_fixtures'],
  ['cw', 'n8n_followups_sent'], ['cw', 'n8n_chat_histories'],
  ['cw', 'n8n_error_logs', '&conversation_id=not.is.null'],
  // 2026-10-13: the rest of the per-conversation trail, so a retest starts clean.
  ['public', 'lead_sql_classifications'], ['public', 'lead_appointment_status_events'],
  ['public', 'qualification_handoff_offers'],
  ['cw', 'messages_v2'], ['cw', 'conversation_label_events_v2'],
  ['cw', 'conversation_attribute_history_v2'], ['cw', 'meta_capi_events'],
  ...(withContacts ? [['cw', 'contacts_current_v2']] : []),
];
const counts = [];
for (const [schema, table, extra = ''] of targets) {
  const rows = await rest(schema, `${table}?select=organization_id&organization_id=eq.${organizationId}${extra}&limit=1000`);
  counts.push([schema, table, rows.length]);
}
console.log('Supabase conversational rows:', counts.filter(([, , count]) => count > 0).map(([schema, table, count]) => `${schema}.${table}=${count}`).join(', ') || '0');
if (!apply) process.exit(0);
// Delete the conversations directly. Without --with-contacts, contacts may be connected/active and are
// deliberately retained so a new test from the same channel can start cleanly.
for (const conversation of conversations) await chatwoot(`conversations/${conversation.id}`, 'DELETE');
for (let attempt = 0; attempt < 20; attempt++) {
  const remaining = await listConversations();
  if (remaining.length === 0) break;
  if (attempt === 19) throw new Error(`${remaining.length} conversations remain in Chatwoot; Supabase not touched`);
  await new Promise((resolve) => setTimeout(resolve, 3000));
}
console.log('Chatwoot: 0 conversations');
if (withContacts) {
  for (let page = 1; page <= 50; page++) {
    const result = await chatwoot('contacts?page=1');
    const batch = result?.payload || [];
    if (!batch.length) break;
    for (const contact of batch) await chatwoot(`contacts/${contact.id}`, 'DELETE');
    if (page === 50) throw new Error('Too many contacts to delete');
  }
  const left = await chatwoot('contacts?page=1');
  if ((left?.payload || []).length) throw new Error('Chatwoot contacts remain');
  console.log('Chatwoot: 0 contacts');
}
for (const [schema, table, extra = ''] of targets) {
  await rest(schema, `${table}?organization_id=eq.${organizationId}${extra}`, 'DELETE');
}
for (const [schema, table, extra = ''] of targets) {
  const rows = await rest(schema, `${table}?select=organization_id&organization_id=eq.${organizationId}${extra}&limit=1`);
  if (rows.length) throw new Error(`${schema}.${table} still has conversational records`);
}
console.log('Supabase: conversational rows removed; billing and configuration preserved');
