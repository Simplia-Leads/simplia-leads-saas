// Non-numeric synthetic conversation IDs cannot produce billable events.
const base = process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE;
const n8nKey = process.env.N8N_API_KEY;
if (!base || !serviceKey || !n8nKey) throw new Error('QA environment is incomplete');
const executionId = process.env.QA_EXECUTION_ID || '49766';
const executionResponse = await fetch(
  `https://n8n-padre.simpliaconsulting.com/api/v1/executions/${executionId}?includeData=true`,
  { headers: { 'X-N8N-API-KEY': n8nKey } },
);
if (!executionResponse.ok) throw new Error(`Cannot read n8n execution (${executionResponse.status})`);
const execution = await executionResponse.json();
const secret = execution.data?.resultData?.runData?.['Resolve Business']?.[0]
  ?.data?.main?.[0]?.[0]?.json?.bot_runtime_secret;
if (!secret) throw new Error('Runtime secret unavailable in test execution');
const conversationId = `qa-runtime-${Date.now()}`;
const organizationId = 'c4db1264-cb2a-4abe-ad25-df2381ba3dd4';
const projectId = 'ed0d9ba9-c5d3-4127-b805-d7aeb3024d90';
const restHeaders = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
const earlyConversationId = `qa-runtime-early-${Date.now()}`;
const offTopicConversationId = `qa-runtime-other-${Date.now()}`;
const steps = [
  ['quiero cotizar', 'ask', 'pregunta_1'],
  ['Seguro Médico', 'ask', 'pregunta_5'],
  ['Para mí', 'ask', 'pregunta_6'],
  ['La cobertura', 'ask_field', 'full_name'],
  ['Ana Pérez', 'ask_field', 'phone'],
  ['prefiero no', 'ask_field', 'email'],
  ['ana@example.com', 'ask_field', 'city'],
  ['Quito', 'ready_to_book', null],
];
try {
  for (const [index, [message, expectedAction, expectedKey]] of steps.entries()) {
    const response = await fetch(`${base}/functions/v1/qualification-runtime-api`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-bot-runtime-secret': secret },
      body: JSON.stringify({ action: 'advance', organizationId, projectId,
        conversationId, messageId: `qa-${index}`, message }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(`Turn ${index}: HTTP ${response.status} ${JSON.stringify(result)}`);
    const key = result.question?.nodeKey || result.field?.key || null;
    if (result.action !== expectedAction || key !== expectedKey
      || (expectedAction === 'ready_to_book' && result.bookingAllowed !== true)) {
      throw new Error(`Turn ${index}: expected ${expectedAction}/${expectedKey}, got ${result.action}/${key}`);
    }
    console.log(`${index + 1}. ${result.action}${key ? ` / ${key}` : ''}`);
  }
  const openedResponse = await fetch(`${base}/rest/v1/rpc/open_qualification_request`, {
    method: 'POST', headers: { ...restHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_organization_id: organizationId, p_project_id: projectId,
      p_conversation_id: earlyConversationId }),
  });
  const opened = await openedResponse.json();
  if (!openedResponse.ok || opened.status !== 'ok') throw new Error('Could not open early-field test request');
  const earlyFields = opened.request.lead_fields_snapshot.map((field) => {
    if (field.fieldKey === 'full_name' || field.fieldKey === 'national_id') {
      return { ...field, enabled: true, required: true,
        captureTiming: 'conversation_start', blocksEarlyFlow: true };
    }
    return field;
  });
  const patched = await fetch(`${base}/rest/v1/qualification_requests?id=eq.${opened.request.id}`, {
    method: 'PATCH', headers: { ...restHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ lead_fields_snapshot: earlyFields }),
  });
  if (!patched.ok) throw new Error(`Could not configure synthetic early fields: ${patched.status}`);
  for (const [index, [message, expectedAction, expectedKey]] of [
    ['quiero cotizar', 'ask_field', 'full_name'],
    ['Ana Pérez', 'ask_field', 'national_id'],
    ['prefiero no', 'ask_field', 'national_id'],
    ['1712345678', 'ask', 'pregunta_1'],
  ].entries()) {
    const response = await fetch(`${base}/functions/v1/qualification-runtime-api`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-bot-runtime-secret': secret },
      body: JSON.stringify({ action: 'advance', organizationId, projectId,
        conversationId: earlyConversationId, messageId: `qa-early-${index}`, message }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(`Early turn ${index}: HTTP ${response.status} ${JSON.stringify(result)}`);
    const key = result.field?.key || result.question?.nodeKey || null;
    if (result.action !== expectedAction || key !== expectedKey) {
      throw new Error(`Early turn ${index}: expected ${expectedAction}/${expectedKey}, got ${result.action}/${key}`);
    }
    console.log(`early ${index + 1}. ${result.action} / ${key}`);
  }
  for (const [index, [message, expectedAction]] of [
    ['quiero cotizar', 'ask'], ['apuestas', 'clarify'], ['Otro', 'handoff'],
  ].entries()) {
    const response = await fetch(`${base}/functions/v1/qualification-runtime-api`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-bot-runtime-secret': secret },
      body: JSON.stringify({ action: 'advance', organizationId, projectId,
        conversationId: offTopicConversationId, messageId: `qa-other-${index}`, message }),
    });
    const result = await response.json();
    if (!response.ok || result.action !== expectedAction) {
      throw new Error(`Other turn ${index}: expected ${expectedAction}, got ${JSON.stringify(result)}`);
    }
    console.log(`other ${index + 1}. ${result.action}`);
  }
} finally {
  const response = await fetch(`${base}/rest/v1/qualification_requests?organization_id=eq.${organizationId}&conversation_id=in.(${conversationId},${earlyConversationId},${offTopicConversationId})`, {
    method: 'DELETE', headers: restHeaders,
  });
  if (!response.ok) throw new Error(`Synthetic request cleanup failed: ${response.status}`);
}
