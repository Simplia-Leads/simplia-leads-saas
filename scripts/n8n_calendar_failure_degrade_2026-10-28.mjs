// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-10-28). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Si el calendario del negocio falla, la reunión se guarda igual y se avisa (2026-10-28).
//
// Visto en el QA por el widget (Test 4, Microsoft con la suscripción vencida): `Create an event` devolvía
// 404, la ejecución se cortaba ahí y la reserva NO se guardaba, aunque el cliente ya había recibido
// «Su reunión ha sido registrada correctamente». Un token vencido, una suscripción cancelada o una cuenta
// sin buzón le pueden pasar a cualquier negocio.
//
// En reuniones solo `Create an event` va ANTES de guardar la reserva (los correos van después y ya degradan
// sin lanzar error), así que basta con que ese nodo no sea fatal. Si el proveedor falla, el nodo:
//   1. devuelve un evento vacío con la misma forma (como en `no_email`), con `calendar_error` para la fila;
//   2. le dice al cliente, honestamente, que un asesor le compartirá el enlace (la confirmación ya salió
//      diciendo «invitación enviada»);
//   3. deja una NOTA PRIVADA en la conversación de Chatwoot, donde ya atiende el asesor y que no depende de
//      la credencial rota (por correo no se puede avisar: es justo lo que falló);
//   4. registra el fallo (`qualification-runtime-api::record_calendar_failure`) para el aviso fijo de la app.
// La reserva queda con `metadata.calendar_error`. Citas no necesita esto: su reserva se guarda ANTES de los correos.
//
// Uso: node scripts/n8n_calendar_failure_degrade_2026-10-28.mjs [--write-local] [--apply]
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const apply = process.argv.includes("--apply");
const writeLocal = process.argv.includes("--write-local");
const token = process.env.N8N_API_KEY || process.env.N8N_API_TOKEN;
if (apply) assert(token, "N8N_API_KEY or N8N_API_TOKEN is required");

const target = { name: "reuniones", id: "wPpki2jnvFZNInw3" };
export const MARKER = "CALENDAR_FAILURE_2026_10_28";
export const START_ANCHOR = "const calendarProvider = (v.calendar_provider || 'google').toString().trim();\nconst out = $('EXTRACT_CONFIRMATION_TEMPLATE')";
export const START_NEW = `// ${MARKER}: si el proveedor falla se guarda la reserva igual y se avisa (ver n8n_calendar_failure_degrade_2026-10-28.mjs).
try {
` + START_ANCHOR;
export const CATCH_BLOCK = String.raw`
} catch (calendarError) {
  const calendarReason = String((calendarError && calendarError.message) || calendarError || 'error desconocido').replace(/\s+/g, ' ').slice(0, 300);
  const chatwootMessages = String(v.url_chatwoot || '') + 'conversations/' + String(v.conversation_id) + '/messages';
  const postMessage = async (content, isPrivate) => {
    try {
      await this.helpers.httpRequest({ method: 'POST', url: chatwootMessages,
        headers: { api_access_token: v.chatwoot_api_token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ content, message_type: 'outgoing', private: isPrivate }) });
    } catch (messageError) { /* el aviso no puede romper el guardado de la reserva */ }
  };
  // La confirmación ya salió diciendo «invitación enviada»: se corrige con honestidad.
  await postMessage('Aviso: no pudimos generar la invitación automática de su reunión. Su reunión sigue registrada y un asesor le compartirá el enlace antes de la hora.', false);
  // Nota privada: la ve el asesor en esta conversación; no depende de la credencial que falló.
  await postMessage('⚠️ No se pudo crear el evento del calendario de esta reunión (' + calendarReason + '). La reunión SÍ quedó registrada en el dashboard. Comparta usted el enlace con el cliente. Revise o reconecte el calendario en Integraciones → Correo y Calendario.', true);
  try {
    await this.helpers.httpRequest({ method: 'POST', url: 'https://imfgvtcqisknzuyzhsur.supabase.co/functions/v1/qualification-runtime-api',
      headers: { 'Content-Type': 'application/json', 'x-bot-runtime-secret': String(v.bot_runtime_secret || '') },
      body: JSON.stringify({ action: 'record_calendar_failure', organizationId: v.organization_id, projectId: v.project_id,
        conversationId: String(v.conversation_id), provider: String(v.calendar_provider || 'google').trim(), message: calendarReason }) });
  } catch (recordError) { /* sin aviso en la app, la nota privada y el cliente ya fueron avisados */ }
  return [{ json: { simulated: true, calendar_error: calendarReason, id: null, hangoutLink: '', htmlLink: '', organizer: { email: '' } } }];
}`;
export const METADATA_OLD = "{ scheduling_mode: $('Variables').first().json.scheduling_mode || 'real' }";
export const METADATA_NEW = "{ scheduling_mode: $('Variables').first().json.scheduling_mode || 'real', calendar_error: $('Create an event').first().json.calendar_error || undefined }";

const api = async (method, id, payload) => {
    const response = await fetch(`https://n8n-padre.simpliaconsulting.com/api/v1/workflows/${id}`, {
        method,
        headers: { "X-N8N-API-KEY": token, ...(payload ? { "Content-Type": "application/json" } : {}) },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    const body = await response.text();
    if (!response.ok) throw new Error(`${method} ${id}: HTTP ${response.status} ${body.slice(0, 200)}`);
    return JSON.parse(body);
};

export const patchWorkflow = (workflow) => {
    const event = workflow.nodes.find((n) => n.name === "Create an event");
    const create = workflow.nodes.find((n) => n.name === "create new appointment");
    assert(event?.parameters?.jsCode && create?.parameters?.fieldsUi?.fieldValues, "nodos de la reunión no encontrados");
    if (event.parameters.jsCode.includes(MARKER)) return workflow;
    assert.equal(event.parameters.jsCode.split(START_ANCHOR).length, 2, "inicio del cuerpo del evento no encontrado exactamente una vez");
    event.parameters.jsCode = event.parameters.jsCode.replace(START_ANCHOR, () => START_NEW).trimEnd() + "\n" + CATCH_BLOCK + "\n";
    const metadata = create.parameters.fieldsUi.fieldValues.find((item) => item.fieldId === "metadata");
    assert.equal(String(metadata?.fieldValue).split(METADATA_OLD).length, 2, "metadata de la reserva cambió: revisar antes de parchear");
    metadata.fieldValue = metadata.fieldValue.replace(METADATA_OLD, () => METADATA_NEW);
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_calendar_failure_degrade_2026-10-28.mjs")) {
    const file = `n8n/workflows/${target.name}.json`;
    if (writeLocal) {
        await writeFile(file, `${JSON.stringify(patchWorkflow(JSON.parse(await readFile(file, "utf8"))), null, 2)}\n`);
        console.log("reuniones: inventario local actualizado");
    }
    if (apply) {
        const remote = await api("GET", target.id);
        assert(remote.active, "reuniones: workflow inactive");
        await mkdir("scripts/.n8n_backups", { recursive: true });
        await writeFile(join("scripts/.n8n_backups", `reuniones_pre_calendar_failure_degrade_${Date.now()}.json`), JSON.stringify(remote, null, 2));
        patchWorkflow(remote);
        const settings = { ...remote.settings };
        delete settings.binaryMode;
        delete settings.availableInMCP;
        await api("PUT", target.id, { name: remote.name, nodes: remote.nodes, connections: remote.connections, settings });
        const verified = await api("GET", target.id);
        assert(verified.active && verified.nodes.find((n) => n.name === "Create an event")?.parameters?.jsCode?.includes(MARKER));
        console.log("reuniones: si el calendario falla, la reunión se guarda y se avisa; desplegado y activo");
    }
}
