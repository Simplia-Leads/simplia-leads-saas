import fs from "node:fs";
import crypto from "node:crypto";

const APPLY = process.argv.includes("--apply");
const WORKFLOWS = ["n8n/workflows/citas.json", "n8n/workflows/reuniones.json"];

const id = () => crypto.randomUUID();
const resolveValue = (name) => `={{ $('Resolve Business').first().json.${name} }}`;

const MICROSOFT_SELECT = `  public.get_organization_secret(oca.organization_id, 'microsoft_client_id')          as microsoft_client_id,
  public.get_organization_secret(oca.organization_id, 'microsoft_client_secret')      as microsoft_client_secret,
  public.get_organization_secret(oca.organization_id, 'microsoft_tenant_id')          as microsoft_tenant_id,
  public.get_organization_secret(oca.organization_id, 'microsoft_oauth_refresh_token') as microsoft_refresh_token,
  coalesce(oip.email_provider, 'google')    as email_provider,
  coalesce(oip.calendar_provider, 'google') as calendar_provider,`;

const patchResolveBusiness = (workflow) => {
  const node = workflow.nodes.find((n) => n.name === "Resolve Business");
  if (!node) throw new Error("missing Resolve Business");
  let query = node.parameters.query;
  if (!query.includes("microsoft_client_id")) {
    query = query.replace(
      "  public.get_organization_secret(oca.organization_id, 'google_oauth_refresh_token')    as google_refresh_token,",
      "  public.get_organization_secret(oca.organization_id, 'google_oauth_refresh_token')    as google_refresh_token,\n" + MICROSOFT_SELECT,
    );
  }
  if (!query.includes("organization_integration_providers oip")) {
    query = query.replace(
      "where oca.chatwoot_account_id = {{ $('Webhook').first().json.body.account.id }}::bigint",
      "left join public.organization_integration_providers oip\n  on oip.organization_id = oca.organization_id\nwhere oca.chatwoot_account_id = {{ $('Webhook').first().json.body.account.id }}::bigint",
    );
  }
  node.parameters.query = query;
};

const patchVariables = (workflow) => {
  const node = workflow.nodes.find((n) => n.name === "Variables");
  if (!node) throw new Error("missing Variables");
  const assignments = node.parameters.assignments.assignments;
  const add = (name, type = "string") => {
    if (!assignments.some((item) => item.name === name)) {
      assignments.push({ id: id(), name, type, value: resolveValue(name) });
    }
  };
  [
    "microsoft_client_id",
    "microsoft_client_secret",
    "microsoft_tenant_id",
    "microsoft_refresh_token",
    "email_provider",
    "calendar_provider",
  ].forEach((name) => add(name));
};

const injectMicrosoftEmail = (code) => {
  if (code.includes("https://graph.microsoft.com/v1.0/me/sendMail")) return code;
  code = code.replace(
    "const refreshToken = (v.google_refresh_token || '').toString().trim();",
    `const refreshToken = (v.google_refresh_token || '').toString().trim();
const emailProvider = (v.email_provider || 'google').toString().trim();
const msTenantId = (v.microsoft_tenant_id || '').toString().trim();
const msClientId = (v.microsoft_client_id || '').toString().trim();
const msClientSecret = (v.microsoft_client_secret || '').toString().trim();
const msRefreshToken = (v.microsoft_refresh_token || '').toString().trim();`,
  );
  return code.replace(
    "if (!clientId || !clientSecret || !refreshToken) return [{ json: { sent: false, reason: 'google del negocio no conectado' } }];",
    `if (emailProvider === 'microsoft') {
  if (!msTenantId || !msClientId || !msClientSecret || !msRefreshToken) return [{ json: { sent: false, reason: 'microsoft del negocio no conectado' } }];
  try {
    const tokenRaw = await this.helpers.httpRequest({
      method: 'POST',
      url: 'https://login.microsoftonline.com/' + encodeURIComponent(msTenantId) + '/oauth2/v2.0/token',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'client_id=' + encodeURIComponent(msClientId) + '&client_secret=' + encodeURIComponent(msClientSecret) + '&refresh_token=' + encodeURIComponent(msRefreshToken) + '&grant_type=refresh_token' + '&scope=' + encodeURIComponent('offline_access https://graph.microsoft.com/Mail.Send https://graph.microsoft.com/Calendars.ReadWrite https://graph.microsoft.com/OnlineMeetings.ReadWrite https://graph.microsoft.com/User.Read'),
    });
    const token = typeof tokenRaw === 'string' ? JSON.parse(tokenRaw) : tokenRaw;
    const accessToken = token.access_token;
    if (!accessToken) return [{ json: { sent: false, reason: 'microsoft no access_token', to } }];
    await this.helpers.httpRequest({
      method: 'POST',
      url: 'https://graph.microsoft.com/v1.0/me/sendMail',
      headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: {
          subject: (m.subject || '').toString(),
          body: { contentType: 'HTML', content: (m.html || '').toString() },
          toRecipients: [{ emailAddress: { address: to } }],
        },
        saveToSentItems: true,
      }),
    });
    return [{ json: { sent: true, to, microsoft: true } }];
  } catch (e) {
    return [{ json: { sent: false, provider: 'microsoft', to, reason: (e && e.message) ? e.message : String(e) } }];
  }
}
if (!clientId || !clientSecret || !refreshToken) return [{ json: { sent: false, reason: 'google del negocio no conectado' } }];`,
  );
};

const patchEmailNodes = (workflow) => {
  for (const node of workflow.nodes) {
    const code = node.parameters?.jsCode;
    if (typeof code === "string" && code.includes("gmail.googleapis.com/gmail/v1/users/me/messages/send")) {
      node.parameters.jsCode = injectMicrosoftEmail(code);
    }
  }
};

const CREATE_EVENT_CODE = `// Crea el evento en el proveedor activo del negocio: Google Calendar o Microsoft Outlook + Teams.
const v = $('Variables').first().json;
const calendarProvider = (v.calendar_provider || 'google').toString().trim();
const out = $('EXTRACT_CONFIRMATION_TEMPLATE').first().json.output;
const tz = (out.business_timezone || 'America/Guayaquil');
const RFC3339 = /^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}$/;
if (!RFC3339.test(String(out.start_event || '')) || !RFC3339.test(String(out.end_event || ''))) {
  throw new Error('Fecha/hora del evento en formato invalido (se esperaba YYYY-MM-DDTHH:mm:ss). start_event=' + out.start_event + ' end_event=' + out.end_event);
}
const correoInvitado = String(out.correo || out.email || '').trim();
const arroba = correoInvitado.indexOf('@');
const punto = correoInvitado.lastIndexOf('.');
const correoValido = arroba > 0
  && punto > arroba + 1
  && punto < correoInvitado.length - 1
  && correoInvitado.indexOf(' ') === -1
  && correoInvitado.indexOf('@', arroba + 1) === -1;
const invitados = correoValido
  ? [{ email: correoInvitado, displayName: String(out.NombreCompleto || out.full_name || '').trim() || undefined }]
  : [];

if (calendarProvider === 'microsoft') {
  const tenantId = (v.microsoft_tenant_id || '').toString().trim();
  const clientId = (v.microsoft_client_id || '').toString().trim();
  const clientSecret = (v.microsoft_client_secret || '').toString().trim();
  const refreshToken = (v.microsoft_refresh_token || '').toString().trim();
  if (!tenantId || !clientId || !clientSecret || !refreshToken) {
    throw new Error('Microsoft del negocio no está conectado (faltan credenciales OAuth en Variables).');
  }
  const tokenRaw = await this.helpers.httpRequest({
    method: 'POST',
    url: 'https://login.microsoftonline.com/' + encodeURIComponent(tenantId) + '/oauth2/v2.0/token',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'client_id=' + encodeURIComponent(clientId) + '&client_secret=' + encodeURIComponent(clientSecret) + '&refresh_token=' + encodeURIComponent(refreshToken) + '&grant_type=refresh_token' + '&scope=' + encodeURIComponent('offline_access https://graph.microsoft.com/Mail.Send https://graph.microsoft.com/Calendars.ReadWrite https://graph.microsoft.com/OnlineMeetings.ReadWrite https://graph.microsoft.com/User.Read'),
  });
  const token = typeof tokenRaw === 'string' ? JSON.parse(tokenRaw) : tokenRaw;
  const accessToken = token.access_token;
  if (!accessToken) throw new Error('Microsoft no devolvió access_token.');
  const event = {
    subject: out.titulo_reunion,
    body: { contentType: 'HTML', content: out.descripcion || '' },
    start: { dateTime: out.start_event, timeZone: tz },
    end: { dateTime: out.end_event, timeZone: tz },
    isOnlineMeeting: true,
    onlineMeetingProvider: 'teamsForBusiness',
    attendees: invitados.map((item) => ({
      emailAddress: { address: item.email, name: item.displayName || item.email },
      type: 'required',
    })),
  };
  const respRaw = await this.helpers.httpRequest({
    method: 'POST',
    url: 'https://graph.microsoft.com/v1.0/me/events',
    headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json', Prefer: 'outlook.timezone="' + tz + '"' },
    body: JSON.stringify(event),
  });
  const ev = typeof respRaw === 'string' ? JSON.parse(respRaw) : respRaw;
  return [{ json: {
    ...ev,
    hangoutLink: ev.onlineMeeting && ev.onlineMeeting.joinUrl ? ev.onlineMeeting.joinUrl : '',
    htmlLink: ev.webLink || '',
    organizer: { email: ev.organizer && ev.organizer.emailAddress ? ev.organizer.emailAddress.address : '' },
  } }];
}

const clientId = (v.google_client_id || '').toString().trim();
const clientSecret = (v.google_client_secret || '').toString().trim();
const refreshToken = (v.google_refresh_token || '').toString().trim();
if (!clientId || !clientSecret || !refreshToken) {
  throw new Error('Google del negocio no está conectado (faltan google_client_id/secret/refresh_token en Variables).');
}
const tokenRaw = await this.helpers.httpRequest({
  method: 'POST',
  url: 'https://oauth2.googleapis.com/token',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: 'client_id=' + encodeURIComponent(clientId) + '&client_secret=' + encodeURIComponent(clientSecret) + '&refresh_token=' + encodeURIComponent(refreshToken) + '&grant_type=refresh_token',
});
const token = typeof tokenRaw === 'string' ? JSON.parse(tokenRaw) : tokenRaw;
const accessToken = token.access_token;
if (!accessToken) throw new Error('Google no devolvió access_token (revisa client_id/secret/refresh_token y el scope calendar).');
const event = {
  summary: out.titulo_reunion,
  description: out.descripcion,
  start: { dateTime: out.start_event, timeZone: tz },
  end: { dateTime: out.end_event, timeZone: tz },
  conferenceData: { createRequest: { requestId: 'meet-' + Date.now(), conferenceSolutionKey: { type: 'hangoutsMeet' } } },
  attendees: invitados,
};
const respRaw = await this.helpers.httpRequest({
  method: 'POST',
  url: 'https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all',
  headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
  body: JSON.stringify(event),
});
const ev = typeof respRaw === 'string' ? JSON.parse(respRaw) : respRaw;
return [{ json: ev }];
`;

const DELETE_EVENT_CODE = `// Borra el evento en el proveedor activo del negocio. No rompe la rama si el evento ya no existe.
const v = $('Variables').first().json;
const calendarProvider = (v.calendar_provider || 'google').toString().trim();
const eventId = $('delete quote').first().json.meeting_id;
if (!eventId) {
  return [{ json: { deleted: false, reason: 'sin meeting_id' } }];
}
if (calendarProvider === 'microsoft') {
  const tenantId = (v.microsoft_tenant_id || '').toString().trim();
  const clientId = (v.microsoft_client_id || '').toString().trim();
  const clientSecret = (v.microsoft_client_secret || '').toString().trim();
  const refreshToken = (v.microsoft_refresh_token || '').toString().trim();
  if (!tenantId || !clientId || !clientSecret || !refreshToken) {
    throw new Error('Microsoft del negocio no está conectado (faltan credenciales OAuth en Variables).');
  }
  const tokenRaw = await this.helpers.httpRequest({
    method: 'POST',
    url: 'https://login.microsoftonline.com/' + encodeURIComponent(tenantId) + '/oauth2/v2.0/token',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'client_id=' + encodeURIComponent(clientId) + '&client_secret=' + encodeURIComponent(clientSecret) + '&refresh_token=' + encodeURIComponent(refreshToken) + '&grant_type=refresh_token' + '&scope=' + encodeURIComponent('offline_access https://graph.microsoft.com/Mail.Send https://graph.microsoft.com/Calendars.ReadWrite https://graph.microsoft.com/OnlineMeetings.ReadWrite https://graph.microsoft.com/User.Read'),
  });
  const token = typeof tokenRaw === 'string' ? JSON.parse(tokenRaw) : tokenRaw;
  const accessToken = token.access_token;
  try {
    await this.helpers.httpRequest({
      method: 'DELETE',
      url: 'https://graph.microsoft.com/v1.0/me/events/' + encodeURIComponent(eventId),
      headers: { Authorization: 'Bearer ' + accessToken },
    });
    return [{ json: { deleted: true, eventId, provider: 'microsoft' } }];
  } catch (e) {
    return [{ json: { deleted: false, eventId, provider: 'microsoft', error: (e && e.message) ? e.message : String(e) } }];
  }
}

const clientId = (v.google_client_id || '').toString().trim();
const clientSecret = (v.google_client_secret || '').toString().trim();
const refreshToken = (v.google_refresh_token || '').toString().trim();
if (!clientId || !clientSecret || !refreshToken) {
  throw new Error('Google del negocio no está conectado (faltan credenciales OAuth en Variables).');
}
const tokenRaw = await this.helpers.httpRequest({
  method: 'POST',
  url: 'https://oauth2.googleapis.com/token',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: 'client_id=' + encodeURIComponent(clientId) + '&client_secret=' + encodeURIComponent(clientSecret) + '&refresh_token=' + encodeURIComponent(refreshToken) + '&grant_type=refresh_token',
});
const token = typeof tokenRaw === 'string' ? JSON.parse(tokenRaw) : tokenRaw;
const accessToken = token.access_token;
try {
  await this.helpers.httpRequest({
    method: 'DELETE',
    url: 'https://www.googleapis.com/calendar/v3/calendars/primary/events/' + encodeURIComponent(eventId),
    headers: { Authorization: 'Bearer ' + accessToken },
  });
  return [{ json: { deleted: true, eventId, provider: 'google' } }];
} catch (e) {
  return [{ json: { deleted: false, eventId, provider: 'google', error: (e && e.message) ? e.message : String(e) } }];
}
`;

const patchCalendarNodes = (workflow, file) => {
  if (!file.includes("reuniones")) return;
  const create = workflow.nodes.find((n) => n.name === "Create an event");
  const del = workflow.nodes.find((n) => n.name === "Delete an event");
  if (!create || !del) throw new Error("missing event nodes");
  create.parameters.jsCode = CREATE_EVENT_CODE;
  del.parameters.jsCode = DELETE_EVENT_CODE;
};

for (const file of WORKFLOWS) {
  const workflow = JSON.parse(fs.readFileSync(file, "utf8"));
  patchResolveBusiness(workflow);
  patchVariables(workflow);
  patchEmailNodes(workflow);
  patchCalendarNodes(workflow, file);
  if (APPLY) {
    fs.writeFileSync(file, JSON.stringify(workflow, null, 2) + "\n");
    console.log(`updated ${file}`);
  } else {
    console.log(`dry-run ok ${file}`);
  }
}
