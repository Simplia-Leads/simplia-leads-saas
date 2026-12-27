/**
 * Define el workflow n8n "Technical Support Simplia Leads" — el manejador de
 * errores al que apuntan TODOS los demás workflows en `settings.errorWorkflow`.
 *
 * Qué arregla respecto a lo que había:
 *
 *  1. Escribía en `public."N8N_error_Logs"`, una tabla que **no existe** en el
 *     proyecto Supabase del SaaS (es de la instancia single-tenant vieja). No
 *     había registrado ni un solo error. Ahora escribe en
 *     `public.n8n_error_logs`, que sí existe y es multi-negocio.
 *  2. Los 3 parámetros de la plantilla de WhatsApp `aviso_crash` estaban fijos
 *     en el nodo, así que "en qué flujo falló" mentía en cuanto el workflow no
 *     era ese. Ahora el nombre del flujo lo pone n8n solo
 *     (`$json.workflow.name`), y por eso **un único workflow de soporte sirve a
 *     todos los flujos**, presentes y futuros, sin duplicar nada.
 *  3. El correo del primer parámetro (el que el mensaje te dice que revises) no
 *     coincidía con el destinatario real del correo. Ahora los dos salen de la
 *     misma constante y no pueden separarse.
 *  4. Solo entendía el fallo de una ejecución. Un fallo de *trigger* (por
 *     ejemplo un cron que no arranca) llega con otra forma y habría guardado
 *     campos vacíos.
 *  5. El lienzo tenía una nota adhesiva con un **token de larga duración de
 *     WhatsApp en texto plano**. Fuera.
 *  6. Un fallo cuyo pedido iba a uno de los 5 Chatwoot de prueba se registra,
 *     pero solo avisa si ese Chatwoot responde a una sonda hecha en ese
 *     momento (ver TEST_CHATWOOT_NODES y docs/operacion/ENTORNO_DE_PRUEBAS.md §10).
 *
 * Entornos (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): lo que se genera tiene la forma de producción.
 * En pruebas se arma con scripts/n8n/environment-variant.mjs, en el mismo n8n-padre: la copia de pruebas
 * escribe en la base de pruebas y sí avisa, y el aviso se reconoce porque el nombre del flujo que falló
 * termina en « - Entorno Pruebas» (decisión del dueño, 2026-12-10).
 *
 * Uso (la llave: N8N_API_KEY o N8N_API_TOKEN del proceso, o N8N_API_KEY de .env.qa; en pruebas, de
 * .env.pruebas.local):
 *   node scripts/n8n_technical_support_workflow.mjs                 sin llave: plan contra lo versionado
 *   node scripts/n8n_technical_support_workflow.mjs [--env=pruebas] con llave: compara con lo vivo, no escribe
 *   node scripts/n8n_technical_support_workflow.mjs --env=pruebas --apply
 *   node scripts/n8n_technical_support_workflow.mjs --env=produccion --confirmar-produccion --apply
 *   node scripts/n8n_technical_support_workflow.mjs --restore=scripts/.n8n_backups/x.json --env=<entorno> [...] --apply
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { resolveScriptEnvironment } from "./lib/environment.mjs";
import {
    environmentWorkflowId,
    fromEnvironment,
    loadVariant,
    productionLeftovers,
    SUPPORT_KEY,
    toEnvironment,
    writablePayload,
} from "./n8n/environment-variant.mjs";

/** Id en producción (el de n8n/workflows/soporte-tecnico.json). En pruebas sale de n8n/environments/pruebas.json. */
export const WORKFLOW_ID = "lwvhKbhFCKEPXJth";
export const WORKFLOW_NAME = "Technical Support Simplia Leads";

/**
 * Los destinatarios ya NO se escriben aqui: salen de
 * `public.n8n_alert_recipients`, administrable desde /admin -> Operacion. Antes
 * sumar a alguien del equipo obligaba a entrar al workflow.
 *
 * `public.n8n_alert_targets()` nunca devuelve vacio: si la lista se queda sin
 * nadie activo cae a los valores por defecto, porque un aviso de mas es
 * recuperable y uno que nunca llega no.
 */
const TARGETS_NODE = "Load Alert Recipients";

/**
 * Los 5 Chatwoot de prueba (chatwoot-test1 a chatwoot-test5) se apagan cuando no se usan
 * (docs/operacion/ENTORNO_DE_PRUEBAS.md §10). Un fallo cuyo pedido iba a uno de ellos se registra igual,
 * pero solo avisa si ese Chatwoot responde en ese momento: entonces el error es de verdad. Cualquier otro
 * destino, Cloud o autoalojado, avisa como siempre.
 *
 * No se usa la marca que pone chatwoot-sync: una ejecución a medias cuando se apaga el Chatwoot falla en
 * segundos, y la marca llega hasta 5 minutos después. Cada paso falla hacia avisar: si la base o la sonda
 * no contestan, el aviso sale.
 */
export const TEST_CHATWOOT_NODES = Object.freeze({
    find: "Find Test Chatwoot Target",
    route: "Targets Test Chatwoot?",
    probe: "Probe Test Chatwoot",
    record: "Record Test Chatwoot Probe",
    gate: "Alert Needed?",
});

/** Igual que TEST_INSTANCE_PROBE_TIMEOUT_MS de _shared/chatwoot-test-instances.ts. */
export const TEST_CHATWOOT_PROBE_TIMEOUT_MS = 5_000;

/** Plantilla de utilidad ya aprobada. 3 parámetros: correo, flujo, plataforma. */
const WHATSAPP_TEMPLATE = "aviso_crash|es";
const WHATSAPP_PHONE_NUMBER_ID = "735363923004637";
const WHATSAPP_RECIPIENT = "+593980267544";

const POSTGRES_CREDENTIAL = { id: "0bbeSrwCut57D5Gb", name: "Simplia Leads SaaS Production" };
// La credencial anterior (7Se3B6PKG2BmiMxM) es una REFERENCIA COLGADA: n8n
// responde `Credential ... does not exist`, asi que el correo nunca salia y la
// ejecucion igual terminaba en verde. Esta es la que usan los otros dos
// workflows de errores que si funcionan.
const GMAIL_CREDENTIAL = { id: "cP4ocxbIzELoCphX", name: "justin.gomezcoello@simpliaconsulting.com   Oauth" };
const WHATSAPP_CREDENTIAL = { id: "fjbYosqmvz5gRehX", name: "chatwoot facturas POINT" };

export const BUILD_REPORT_CODE = `// Normaliza el aviso de error, venga de donde venga.
//
// El Error Trigger de n8n entrega DOS formas distintas:
//   - fallo de ejecución: $json.execution.{error,url,lastNodeExecuted}
//   - fallo de trigger:   $json.trigger.error  (sin execution)
// Leer solo la primera deja el registro vacío justo cuando algo no llegó ni a
// arrancar, que es el caso más grave.

const source = $input.first().json || {};
const execution = source.execution || {};
const trigger = source.trigger || {};
const workflow = source.workflow || {};
const error = execution.error || trigger.error || {};

const text = (value) => {
  const clean = String(value ?? '').trim();
  return clean.length ? clean : null;
};

// Los mensajes de n8n a veces traen HTML (enlaces a su documentación); en un
// correo o en la base de datos eso solo estorba.
const stripHtml = (value) => text(String(value ?? '').replace(/<[^>]*>/g, ' ').replace(/\\s+/g, ' '));

const workflowName = text(workflow.name) || 'workflow sin nombre';
const nodeName = text(execution.lastNodeExecuted) || text(error.node && error.node.name);
const message = stripHtml(error.message) || stripHtml(error.description) || 'Error sin mensaje';

// A dónde iba el pedido que falló. El nodo HTTP Request deja la URL en error.context.request (uri o
// url); si no está, la primera URL del mensaje. Con ella la base decide si el destino era uno de los 5
// Chatwoot de prueba (public.n8n_error_test_chatwoot_host), y entonces se sondea antes de avisar.
const request = (error.context && error.context.request) || {};
const firstUrl = (value) => {
  const match = String(value ?? '').match(/https?:\\/\\/[^\\s"'<>]+/i);
  return match ? match[0] : null;
};
const requestUrl = text(request.uri) || text(request.url) || firstUrl(error.message) || firstUrl(error.description);

// La hora local de Ecuador, calculada con Intl y no restando 5 horas a mano:
// determinista y sin suponer el desfase.
const localTime = new Intl.DateTimeFormat('es-EC', {
  timeZone: 'America/Guayaquil',
  dateStyle: 'medium',
  timeStyle: 'medium',
}).format(new Date());

return [{
  json: {
    workflow_name: workflowName,
    workflow_id: text(workflow.id),
    node_name: nodeName,
    error_message: message,
    // 'warning' es lo que n8n marca cuando el flujo pudo continuar.
    severity: text(error.level) === 'warning' ? 'warning' : 'error',
    execution_id: text(execution.id),
    execution_url: text(execution.url),
    failure_kind: execution.error ? 'execution' : (trigger.error ? 'trigger' : 'unknown'),
    request_url: requestUrl,
    local_time: localTime,
    // El payload completo se guarda tal cual para poder investigar después sin
    // depender de qué campos supimos extraer hoy.
    error_payload: source,
  },
}];`;

/**
 * Últimos recursos si la base no responde. Duplican la semilla de
 * `n8n_alert_recipients` a propósito: son la red de seguridad de la red de
 * seguridad, y tienen que sobrevivir a que Postgres esté caído.
 */
const FALLBACK_EMAIL = "justin.gomezcoello@simpliaconsulting.com";
const FALLBACK_WHATSAPP = "+593980267544";

/**
 * Reparte la lista de teléfonos en un item por destinatario y le adjunta a cada
 * uno lo que necesita la plantilla.
 *
 * Aquí `.first()` es correcto —al revés que en el workflow de campañas— porque
 * este flujo procesa SIEMPRE un único error: no hay lote que confundir.
 */
const FAN_OUT_WHATSAPP_CODE = `const report = $('Build Error Report').first().json;

let targets = {};
try {
  targets = $('${TARGETS_NODE}').first().json || {};
} catch (error) {
  // El nodo de destinatarios fallo por completo: se avisa igual.
  targets = {};
}

const phones = Array.isArray(targets.whatsapp_numbers) && targets.whatsapp_numbers.length
  ? targets.whatsapp_numbers
  : ['${FALLBACK_WHATSAPP}'];

const emails = String(targets.emails || '${FALLBACK_EMAIL}');

// El correo va a TODOS los destinatarios (el nodo de Gmail acepta la lista
// separada por comas), pero el WhatsApp solo tiene que decirte QUE BANDEJA
// revisar. Con 4 correos, meterlos todos en la plantilla la vuelve ilegible, asi
// que se nombra el primero y se cuenta el resto.
const emailList = emails.split(',').map((item) => item.trim()).filter(Boolean);
const emailsLabel = emailList.length > 1
  ? emailList[0] + ' (y ' + (emailList.length - 1) + ' mas)'
  : (emailList[0] || '${FALLBACK_EMAIL}');

return phones
  .map((phone) => String(phone || '').trim())
  .filter(Boolean)
  .map((phone) => ({
    json: {
      phone,
      emails: emailsLabel,
      workflow_name: report.workflow_name,
    },
  }));`;

/** Los datos del informe, leídos por nombre de nodo: el `$json` que llega al
 *  correo es la salida del INSERT, no el informe. */
const R = "$('Build Error Report').item.json";

export const EMAIL_HTML = `=<!DOCTYPE html>
<html lang="es">
  <head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>Error en {{ ${R}.workflow_name }}</title></head>
  <body style="margin:0;padding:0;background:#F5F5F8;font-family:Arial,Helvetica,sans-serif;">
    <div style="display:none!important;max-height:0;opacity:0;overflow:hidden;">Revisa el fallo técnico y abre la ejecución asociada.</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F5F8;">
      <tr><td align="center" style="padding:32px 16px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#FFFFFF;border:1px solid #DFDDED;border-radius:20px;overflow:hidden;box-shadow:0 18px 50px rgba(7,29,79,.10);">
          <tr><td style="background:#FFFFFF;padding:24px 28px;border-bottom:1px solid #DFDDED;">
            <img src="https://simplialeads.com/brand/simplia-email-wordmark.png" width="156" height="50" alt="Simplia" style="display:block;width:156px;max-width:100%;height:auto;border:0;color:#071D4F;font-size:20px;font-weight:bold;" />
          </td></tr>
          <tr><td style="padding:30px 28px;">
            <p style="margin:0 0 10px;font-size:12px;line-height:1.3;font-weight:800;letter-spacing:1.4px;color:#773AFB;">OPERACIÓN · ERROR DE WORKFLOW</p>
            <h2 style="margin:0 0 18px 0;font-size:26px;line-height:1.25;color:#071D4F;">Revisa el flujo {{ ${R}.workflow_name }}</h2>
            <p style="margin:0 0 10px 0;font-size:15px;line-height:1.6;color:#5F6F8C;">
              Ocurrió el <strong>{{ ${R}.local_time }}</strong> (hora de Ecuador).
            </p>
            <p style="margin:0 0 10px 0;font-size:15px;line-height:1.6;color:#5F6F8C;">
              Nodo: <strong>{{ ${R}.node_name || 'no identificado' }}</strong>
            </p>
            <p style="margin:0 0 10px 0;font-size:15px;line-height:1.6;color:#5F6F8C;">
              Tipo: <strong>{{ ${R}.failure_kind }}</strong> &middot; Severidad: <strong>{{ ${R}.severity }}</strong>
            </p>
            <p style="margin:0 0 20px 0;font-size:15px;line-height:1.6;color:#5F6F8C;">
              Mensaje: <em>{{ ${R}.error_message }}</em>
            </p>
            {{ ${R}.execution_url ? '<a href="' + ${R}.execution_url + '" style="display:inline-block;min-height:44px;box-sizing:border-box;padding:14px 26px;background:#773AFB;background-image:linear-gradient(135deg,#773AFB,#8F64F4);color:#FFFFFF;font-weight:bold;font-size:15px;line-height:16px;text-decoration:none;border-radius:12px;">Abrir ejecución</a>' : '<p style="font-size:14px;color:#5F6F8C;">No existe una ejecución asociada porque falló el disparador.</p>' }}
          </td></tr>
          <tr><td style="padding:18px 28px;background:#FBFAFF;border-top:1px solid #DFDDED;"><p style="margin:0;font-size:12px;line-height:1.5;color:#5F6F8C;"><strong style="color:#071D4F;">SimpliaLeads Operación</strong><br />Referencia N8N-WORKFLOW-ERROR</p></td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;

export const buildWorkflow = () => ({
    name: WORKFLOW_NAME,
    nodes: [
        {
            parameters: {
                content: [
                    "## Manejador de errores de TODOS los workflows",
                    "",
                    "No se dispara solo: lo invoca n8n cuando otro workflow falla, porque ese",
                    "otro workflow lo tiene puesto en `Settings → Error Workflow`.",
                    "",
                    "**Un solo workflow sirve para todos los flujos.** El nombre del que falló",
                    "lo pone n8n (`$json.workflow.name`) y viaja como segundo parámetro de la",
                    "plantilla de WhatsApp. No hay que duplicar este flujo ni tocar parámetros",
                    "cuando se añade un workflow nuevo: basta con apuntarlo aquí.",
                    "",
                    "Registra en `public.n8n_error_logs`. `organization_id` y `bre_project_id`",
                    "quedan vacíos a propósito: el aviso de error de n8n no dice a qué negocio",
                    "pertenecía la ejecución, y es preferible un registro honesto a uno",
                    "adivinado.",
                    "",
                    "Manual: `docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md`",
                ].join("\n"),
                height: 420,
                width: 520,
            },
            type: "n8n-nodes-base.stickyNote",
            typeVersion: 1,
            position: [-420, -60],
            name: "Sticky Note",
        },
        {
            parameters: {},
            type: "n8n-nodes-base.errorTrigger",
            typeVersion: 1,
            position: [180, 200],
            name: "Error Trigger",
        },
        {
            parameters: { jsCode: BUILD_REPORT_CODE },
            type: "n8n-nodes-base.code",
            typeVersion: 2,
            position: [400, 200],
            name: "Build Error Report",
        },
        {
            parameters: {
                operation: "executeQuery",
                query: [
                    "insert into public.n8n_error_logs",
                    "  (workflow_name, node_name, error_message, error_payload, severity)",
                    "values ($1, $2, $3, $4::jsonb, $5);",
                ].join("\n"),
                options: {
                    // Array y no lista separada por comas: n8n parte la cadena por
                    // comas, y un mensaje de error casi siempre lleva alguna. Con
                    // la lista, el texto se troceaba y los parámetros se corrían.
                    // Aquí `$json` SÍ es el informe: este nodo recibe su salida.
                    queryReplacement:
                        "={{ [$json.workflow_name, $json.node_name, $json.error_message, JSON.stringify($json.error_payload), $json.severity] }}",
                },
            },
            type: "n8n-nodes-base.postgres",
            typeVersion: 2.6,
            position: [620, 200],
            name: "Log Error",
            credentials: { postgres: POSTGRES_CREDENTIAL },
            // Que no se pueda escribir en la base no debe impedir el aviso: el
            // correo y el WhatsApp son justamente para enterarse de que algo va mal.
            onError: "continueRegularOutput",
            alwaysOutputData: true,
        },
        {
            parameters: {
                operation: "executeQuery",
                // La lista de los 5 hosts vive solo en la base (chatwoot_test_instances), y la URL se
                // interpreta allí con chatwoot_url_host: el flujo no repite ninguna de las dos.
                query: "select public.n8n_error_test_chatwoot_host($1::text) as test_host;",
                options: {
                    queryReplacement: "={{ [$('Build Error Report').first().json.request_url] }}",
                },
            },
            type: "n8n-nodes-base.postgres",
            typeVersion: 2.6,
            position: [840, 200],
            name: TEST_CHATWOOT_NODES.find,
            credentials: { postgres: POSTGRES_CREDENTIAL },
            // Si la base no contesta, no hay host de prueba y el aviso sale como siempre.
            onError: "continueRegularOutput",
            alwaysOutputData: true,
        },
        {
            parameters: {
                conditions: {
                    options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 2 },
                    conditions: [
                        {
                            id: "0d2f6f53-8f8e-4a59-9a4b-5d0b7c2e8a11",
                            // Texto y no booleano: un valor ausente o raro cae en «avisar» sin error de tipo.
                            leftValue: "={{ $json.test_host ? 'probar' : 'avisar' }}",
                            rightValue: "probar",
                            operator: { type: "string", operation: "equals" },
                        },
                    ],
                    combinator: "and",
                },
                options: {},
            },
            type: "n8n-nodes-base.if",
            typeVersion: 2.2,
            position: [1060, 200],
            name: TEST_CHATWOOT_NODES.route,
        },
        {
            parameters: {
                // test_host sale de la base y su CHECK no admite «/», «:», «@» ni espacios: la sonda solo
                // puede ir a uno de los 5 hosts sembrados.
                url: "=https://{{ $json.test_host }}/api",
                options: {
                    timeout: TEST_CHATWOOT_PROBE_TIMEOUT_MS,
                    response: { response: { fullResponse: true, neverError: true, responseFormat: "autodetect" } },
                },
            },
            type: "n8n-nodes-base.httpRequest",
            typeVersion: 4.2,
            position: [1280, 40],
            name: TEST_CHATWOOT_NODES.probe,
            // Sin respuesta (conexión rechazada, tiempo agotado): sigue con el error, que es la evidencia.
            onError: "continueRegularOutput",
            alwaysOutputData: true,
        },
        {
            parameters: {
                operation: "executeQuery",
                query: "select public.n8n_error_record_test_chatwoot_probe($1::text, $2::integer, $3::text, $4::text) as suppress_alert;",
                options: {
                    queryReplacement:
                        "={{ [$('" + TEST_CHATWOOT_NODES.find + "').first().json.test_host, $json.statusCode || null, $json.body === undefined || $json.body === null ? null : (typeof $json.body === 'string' ? $json.body : JSON.stringify($json.body)).slice(0, 4000), $json.error ? String($json.error.message || $json.error.code || $json.error).slice(0, 300) : null] }}",
                },
            },
            type: "n8n-nodes-base.postgres",
            typeVersion: 2.6,
            position: [1500, 40],
            name: TEST_CHATWOOT_NODES.record,
            credentials: { postgres: POSTGRES_CREDENTIAL },
            // Si la base no contesta, no hay suppress_alert y el aviso sale.
            onError: "continueRegularOutput",
            alwaysOutputData: true,
        },
        {
            parameters: {
                conditions: {
                    options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 2 },
                    conditions: [
                        {
                            id: "6b1e3c9a-2f47-4d8e-b5a0-7c9d1e4f2a36",
                            // Solo un true explícito de la base calla el aviso.
                            leftValue: "={{ $json.suppress_alert === true ? 'silenciar' : 'avisar' }}",
                            rightValue: "avisar",
                            operator: { type: "string", operation: "equals" },
                        },
                    ],
                    combinator: "and",
                },
                options: {},
            },
            type: "n8n-nodes-base.if",
            typeVersion: 2.2,
            position: [1720, 40],
            name: TEST_CHATWOOT_NODES.gate,
        },
        {
            parameters: {
                operation: "executeQuery",
                query: "select * from public.n8n_alert_targets();",
                options: {},
            },
            type: "n8n-nodes-base.postgres",
            typeVersion: 2.6,
            position: [1940, 200],
            name: TARGETS_NODE,
            credentials: { postgres: POSTGRES_CREDENTIAL },
            // Si ni siquiera se puede leer la lista, se avisa igual: los nodos de
            // abajo caen a los destinatarios por defecto.
            onError: "continueRegularOutput",
            alwaysOutputData: true,
        },
        {
            parameters: {
                sendTo: `={{ $('${TARGETS_NODE}').item.json.emails || '${FALLBACK_EMAIL}' }}`,
                subject: "=[SimpliaLeads][n8n][Error] {{ $('Build Error Report').item.json.workflow_name }}",
                message: EMAIL_HTML,
                options: { appendAttribution: false },
            },
            type: "n8n-nodes-base.gmail",
            typeVersion: 2.1,
            position: [2160, 200],
            name: "Notify by Email",
            credentials: { gmailOAuth2: GMAIL_CREDENTIAL },
            onError: "continueRegularOutput",
            alwaysOutputData: true,
        },
        {
            parameters: { jsCode: FAN_OUT_WHATSAPP_CODE },
            type: "n8n-nodes-base.code",
            typeVersion: 2,
            position: [2380, 200],
            name: "Fan Out WhatsApp Recipients",
        },
        {
            parameters: {
                phoneNumberId: WHATSAPP_PHONE_NUMBER_ID,
                // Un item por destinatario: el nodo de WhatsApp envía a UN número
                // por ejecución de item, así que la lista se reparte antes.
                recipientPhoneNumber: "={{ $json.phone }}",
                template: WHATSAPP_TEMPLATE,
                components: {
                    component: [
                        {
                            bodyParameters: {
                                parameter: [
                                    // 1) a qué correo(s) llegó el detalle — el mensaje dice
                                    //    "VERIFICA CORREO", así que tiene que nombrar la bandeja
                                    //    real. Sale de la misma consulta que el nodo de Gmail y
                                    //    por eso no pueden apuntar a sitios distintos.
                                    { text: "={{ $json.emails }}" },
                                    // 2) en qué flujo — dinámico: esto es lo que evita duplicar
                                    //    este workflow una vez por cada flujo vigilado.
                                    { text: "={{ $json.workflow_name }}" },
                                    // 3) en qué plataforma.
                                    { text: "n8n" },
                                ],
                            },
                        },
                    ],
                },
            },
            type: "n8n-nodes-base.whatsApp",
            typeVersion: 1.1,
            position: [2600, 200],
            name: "Notify by WhatsApp",
            credentials: { whatsAppApi: WHATSAPP_CREDENTIAL },
            // Un número dado de baja en Meta no debe impedir avisar al resto.
            onError: "continueRegularOutput",
            alwaysOutputData: true,
        },
    ],
    connections: {
        "Error Trigger": { main: [[{ node: "Build Error Report", type: "main", index: 0 }]] },
        "Build Error Report": { main: [[{ node: "Log Error", type: "main", index: 0 }]] },
        // El registro va antes de decidir: un aviso callado igual queda en n8n_error_logs.
        "Log Error": { main: [[{ node: TEST_CHATWOOT_NODES.find, type: "main", index: 0 }]] },
        [TEST_CHATWOOT_NODES.find]: { main: [[{ node: TEST_CHATWOOT_NODES.route, type: "main", index: 0 }]] },
        // Salida 0 (iba a un Chatwoot de prueba): sondear. Salida 1 (cualquier otro destino): avisar.
        [TEST_CHATWOOT_NODES.route]: {
            main: [
                [{ node: TEST_CHATWOOT_NODES.probe, type: "main", index: 0 }],
                [{ node: TARGETS_NODE, type: "main", index: 0 }],
            ],
        },
        [TEST_CHATWOOT_NODES.probe]: { main: [[{ node: TEST_CHATWOOT_NODES.record, type: "main", index: 0 }]] },
        [TEST_CHATWOOT_NODES.record]: { main: [[{ node: TEST_CHATWOOT_NODES.gate, type: "main", index: 0 }]] },
        // Solo la salida «avisar» sigue; la otra queda sin conexión a propósito: ese aviso se calla.
        [TEST_CHATWOOT_NODES.gate]: { main: [[{ node: TARGETS_NODE, type: "main", index: 0 }]] },
        [TARGETS_NODE]: { main: [[{ node: "Notify by Email", type: "main", index: 0 }]] },
        "Notify by Email": { main: [[{ node: "Fan Out WhatsApp Recipients", type: "main", index: 0 }]] },
        "Fan Out WhatsApp Recipients": { main: [[{ node: "Notify by WhatsApp", type: "main", index: 0 }]] },
    },
    settings: { executionOrder: "v1", timezone: "America/Guayaquil" },
});

// --- despliegue -------------------------------------------------------------
//
// Mismo criterio que scripts/n8n_guarded_deploy.mjs (que solo cubre citas y reuniones): no se escribe
// sobre algo que no se conoce. Lo vivo tiene que ser igual a n8n/workflows/soporte-tecnico.json, o a una
// versión anterior de ese archivo en la historia de git: una copia vieja que nadie tocó a mano (la de
// pruebas se quedó en la del 2026-10-26 hasta el 2026-12-27). Cualquier otra diferencia es un cambio a mano
// o un repo viejo, y se detiene sin tocar nada. Las sticky notes vivas se conservan tal cual (nunca se
// editan), hay respaldo antes de escribir y --restore para volver.

export const VERSIONED_FILE = "n8n/workflows/soporte-tecnico.json";
const STICKY_TYPE = "n8n-nodes-base.stickyNote";

// Solo el comportamiento: posiciones, ids, orden de claves y metadatos de n8n no cuentan.
const BEHAVIOR_FIELDS = [
    "type", "typeVersion", "parameters", "credentials", "onError", "alwaysOutputData",
    "retryOnFail", "maxTries", "waitBetweenTries", "executeOnce", "disabled",
];
const sorted = (value) => Array.isArray(value) ? value.map(sorted)
    : value && typeof value === "object"
        ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]))
        : value;
const pickBehavior = (node) => Object.fromEntries(
    BEHAVIOR_FIELDS.filter((field) => node[field] !== undefined).map((field) => [field, node[field]]),
);
const byName = (a, b) => a.name.localeCompare(b.name);

export const behavior = (workflow) => JSON.stringify(sorted({
    nodes: workflow.nodes
        .filter((node) => node.type !== STICKY_TYPE)
        .map((node) => ({ name: node.name, ...pickBehavior(node) }))
        .sort(byName),
    connections: workflow.connections,
}));
export const stickies = (workflow) => JSON.stringify(sorted(
    workflow.nodes.filter((node) => node.type === STICKY_TYPE).sort(byName),
));

const gitText = (args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "pipe"] });

/** Cada versión de VERSIONED_FILE que estuvo en git, de la más nueva a la más vieja: `{ commit, date, workflow }`. */
export const versionedHistory = (git = gitText) =>
    git(["log", "--format=%H %ad", "--date=short", "--", VERSIONED_FILE])
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
            const [commit, date] = line.split(" ");
            return { commit, date, workflow: JSON.parse(git(["show", `${commit}:${VERSIONED_FILE}`])) };
        });

/**
 * La versión versionada que tiene exactamente el comportamiento de lo vivo, o null. `toLive` la arma para el
 * entorno (en pruebas, con la variante); una versión que no se puede armar no es la que está viva.
 */
export const matchingVersion = (live, history, toLive = (workflow) => workflow) => {
    const target = behavior(live);
    for (const version of history) {
        let candidate;
        try {
            candidate = behavior(toLive(version.workflow));
        } catch {
            continue;
        }
        if (candidate === target) return version;
    }
    return null;
};

/** Lo que queda en n8n: los nodos del generador con el id que ya tenían, y las sticky notes vivas tal cual. */
/**
 * El id de un nodo que no existe en ninguna parte: sale de su nombre, así que producción y pruebas le dan el mismo.
 * Con un id al azar, cada entorno terminaba con otro y `export --check` de pruebas daba DRIFT (2026-12-27).
 */
export const stableNodeId = (name) => {
    const hex = createHash("sha256").update(`${VERSIONED_FILE}#${name}`).digest("hex");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};

// `id` y `webhookId` son la identidad del nodo en n8n, no su comportamiento: los pone n8n al azar (el `webhookId`,
// al guardar un nodo de correo o WhatsApp que no lo trae).
const IDENTITY_FIELDS = ["id", "webhookId"];

/**
 * Lo que el generador deja vivo, armado sobre `live`. La identidad de cada nodo sale de `reference` (lo versionado),
 * después de `live` y, si el nodo es nuevo, de su nombre: así pruebas queda igual a lo versionado, nodo por nodo.
 */
export const desiredFrom = (live, newId = stableNodeId, reference = null) => {
    const built = buildWorkflow();
    const liveByName = new Map(live.nodes.map((node) => [node.name, node]));
    const referenceByName = new Map((reference?.nodes ?? []).map((node) => [node.name, node]));
    const identity = (name) => {
        const known = [referenceByName.get(name), liveByName.get(name)];
        const webhookId = known.find((node) => node?.webhookId !== undefined)?.webhookId;
        return {
            id: known.find((node) => node?.id !== undefined)?.id ?? newId(name),
            ...(webhookId === undefined ? {} : { webhookId }),
        };
    };
    return {
        ...live,
        nodes: [
            ...live.nodes.filter((node) => node.type === STICKY_TYPE),
            ...built.nodes
                .filter((node) => node.type !== STICKY_TYPE)
                .map((node) => ({ ...node, ...identity(node.name) })),
        ],
        connections: built.connections,
    };
};

export const planChanges = (live, desired) => {
    const liveNodes = new Map(live.nodes.map((node) => [node.name, node]));
    const desiredNodes = new Map(desired.nodes.map((node) => [node.name, node]));
    const differs = (name) =>
        JSON.stringify(sorted(pickBehavior(liveNodes.get(name)))) !== JSON.stringify(sorted(pickBehavior(desiredNodes.get(name))));
    const identityDiffers = (name) =>
        IDENTITY_FIELDS.some((field) => liveNodes.get(name)[field] !== desiredNodes.get(name)[field]);
    return {
        added: [...desiredNodes.keys()].filter((name) => !liveNodes.has(name)),
        removed: [...liveNodes.keys()].filter((name) => !desiredNodes.has(name)),
        changed: [...desiredNodes.keys()].filter((name) => liveNodes.has(name) && differs(name)),
        connectionsChanged: JSON.stringify(sorted(live.connections)) !== JSON.stringify(sorted(desired.connections)),
        identityChanged: [...desiredNodes.keys()].filter((name) => liveNodes.has(name) && identityDiffers(name)),
    };
};

const makeClient = (environment, workflowId) => {
    const token = environment.n8nApiKey();
    const api = async (path, init = {}) => {
        const response = await fetch(`${environment.n8nBaseUrl}/api/v1${path}`, {
            ...init,
            headers: { "X-N8N-API-KEY": token, "Content-Type": "application/json", ...(init.headers || {}) },
        });
        const text = await response.text();
        if (!response.ok) throw new Error(`${init.method || "GET"} ${path} -> ${response.status}: ${text.slice(0, 500)}`);
        return text ? JSON.parse(text) : null;
    };
    // Un PUT que omite binaryMode/availableInMCP los conserva; incluirlos da 400 (writablePayload los quita).
    const put = async (workflow) => {
        await api(`/workflows/${workflowId}`, { method: "PUT", body: JSON.stringify(writablePayload(workflow)) });
        return api(`/workflows/${workflowId}`);
    };
    return { api, put };
};

const backup = async (workflow, label, environment) => {
    const { mkdir, writeFile } = await import("node:fs/promises");
    await mkdir("scripts/.n8n_backups", { recursive: true });
    const prefix = environment.isProduction ? "" : `${environment.name}_`;
    const file = `scripts/.n8n_backups/technical_support_${prefix}pre_${label}_${Date.now()}.json`;
    await writeFile(file, JSON.stringify(workflow, null, 2));
    return file;
};

const verifyWritten = (after, expected, before) => {
    if (behavior(after) !== behavior(expected)) throw new Error("Lo escrito no quedó igual a lo esperado. Revisa y usa --restore.");
    if (stickies(after) !== stickies(before)) throw new Error("Cambió una sticky note. Usa --restore.");
    if (after.active !== before.active) throw new Error("Cambió el estado active. Usa --restore.");
};

const main = async () => {
    const apply = process.argv.includes("--apply");
    const restoreFile = process.argv.find((item) => item.startsWith("--restore="))?.slice("--restore=".length);
    const { readFile } = await import("node:fs/promises");
    const environment = resolveScriptEnvironment({ writes: apply });
    const variant = loadVariant(environment);
    const workflowId = environmentWorkflowId(variant, SUPPORT_KEY);
    const afterHint = environment.isProduction
        ? `Corre node scripts/n8n_export_workflows.mjs y commitea ${VERSIONED_FILE}.`
        : `Comprueba con node scripts/n8n_export_workflows.mjs --env=${environment.name} --check.`;
    // Lo versionado, con la forma de producción: de ahí sale la identidad de cada nodo (desiredFrom).
    const versionedRaw = JSON.parse(await readFile(VERSIONED_FILE, "utf8"));
    // Lo que el generador deja en el entorno: se arma con la forma de producción y se pasa al entorno.
    const desiredIn = (live) => toEnvironment(
        desiredFrom(fromEnvironment(live, variant, SUPPORT_KEY), stableNodeId, structuredClone(versionedRaw)),
        variant,
        SUPPORT_KEY,
    );

    if (restoreFile) {
        const { api, put } = makeClient(environment, workflowId);
        const saved = JSON.parse(await readFile(restoreFile, "utf8"));
        if (saved.id !== workflowId) throw new Error(`El respaldo no es de Technical Support Simplia Leads de ${environment.label}.`);
        const live = await api(`/workflows/${workflowId}`);
        console.log(behavior(live) === behavior(saved) ? "Ya está igual al respaldo." : "Difiere del respaldo.");
        if (!apply) return;
        console.log(`Respaldo de lo actual en ${await backup(live, "restore", environment)}`);
        verifyWritten(await put(saved), saved, live);
        console.log(`Restaurado y verificado. ${afterHint}`);
        return;
    }

    // Lo versionado, armado para el entorno (en producción, tal cual).
    const versioned = toEnvironment(structuredClone(versionedRaw), variant, SUPPORT_KEY);
    if (!environment.hasN8nApiKey()) {
        if (apply) environment.n8nApiKey(); // lanza diciendo qué llave falta
        console.log(`[plan, sin llave] contra ${VERSIONED_FILE} (${environment.label}):`);
        console.log(JSON.stringify(planChanges(versioned, desiredIn(versioned)), null, 2));
        return;
    }

    const { api, put } = makeClient(environment, workflowId);
    const live = await api(`/workflows/${workflowId}`);
    if (behavior(live) !== behavior(versioned)) {
        const previous = matchingVersion(live, versionedHistory(), (workflow) => toEnvironment(workflow, variant, SUPPORT_KEY));
        if (!previous) {
            throw new Error(
                `Lo vivo de ${environment.label} no coincide con ${VERSIONED_FILE} ni con ninguna versión anterior suya: `
                + "alguien lo cambió a mano o el repo está viejo. "
                + `Compara con node scripts/n8n_export_workflows.mjs --env=${environment.name} --check y vuelve a intentar.`,
            );
        }
        console.log(
            `Lo vivo de ${environment.label} es la versión de ${VERSIONED_FILE} del ${previous.date} `
            + `(${previous.commit.slice(0, 8)}), sin cambios a mano: se actualiza a la de hoy.`,
        );
    }
    const desired = desiredIn(live);
    const leftovers = productionLeftovers(desired, variant);
    if (leftovers.length) throw new Error(`Quedaría con cosas de producción en ${environment.label}:\n  ${leftovers.join("\n  ")}`);
    const plan = planChanges(live, desired);
    console.log(JSON.stringify(plan, null, 2));
    if (plan.removed.length) throw new Error(`El generador quitaría nodos: ${plan.removed.join(", ")}.`);
    if (!plan.added.length && !plan.changed.length && !plan.connectionsChanged && !plan.identityChanged.length) {
        console.log("Ya está al día: nada que aplicar.");
        return;
    }
    if (!apply) {
        console.log("[dry-run] No se escribió nada. Con --apply se aplica.");
        return;
    }
    console.log(`Respaldo en ${await backup(live, "deploy", environment)} (${live.nodes.length} nodos, active=${live.active}).`);
    verifyWritten(await put(desired), desired, live);
    console.log(`Aplicado y verificado. ${afterHint}`);
};

if (process.argv[1]?.endsWith("n8n_technical_support_workflow.mjs")) {
    main().catch((error) => {
        console.error(error.message);
        process.exit(1);
    });
}
