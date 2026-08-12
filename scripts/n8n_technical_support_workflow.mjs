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
 *
 * Uso:
 *   N8N_API_TOKEN=... node scripts/n8n_technical_support_workflow.mjs --dry-run
 *   N8N_API_TOKEN=... node scripts/n8n_technical_support_workflow.mjs --apply
 */

const BASE = process.env.N8N_BASE_URL || "https://primary-production-407f7.up.railway.app";
const TOKEN = process.env.N8N_API_TOKEN;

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

const BUILD_REPORT_CODE = `// Normaliza el aviso de error, venga de donde venga.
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
            <img src="https://simplia-leads-saas.gerencia-49f.workers.dev/brand/simplia-email-wordmark.png" width="156" height="50" alt="Simplia" style="display:block;width:156px;max-width:100%;height:auto;border:0;color:#071D4F;font-size:20px;font-weight:bold;" />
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
                query: "select * from public.n8n_alert_targets();",
                options: {},
            },
            type: "n8n-nodes-base.postgres",
            typeVersion: 2.6,
            position: [840, 200],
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
            position: [1060, 200],
            name: "Notify by Email",
            credentials: { gmailOAuth2: GMAIL_CREDENTIAL },
            onError: "continueRegularOutput",
            alwaysOutputData: true,
        },
        {
            parameters: { jsCode: FAN_OUT_WHATSAPP_CODE },
            type: "n8n-nodes-base.code",
            typeVersion: 2,
            position: [1280, 200],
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
            position: [1500, 200],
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
        "Log Error": { main: [[{ node: TARGETS_NODE, type: "main", index: 0 }]] },
        [TARGETS_NODE]: { main: [[{ node: "Notify by Email", type: "main", index: 0 }]] },
        "Notify by Email": { main: [[{ node: "Fan Out WhatsApp Recipients", type: "main", index: 0 }]] },
        "Fan Out WhatsApp Recipients": { main: [[{ node: "Notify by WhatsApp", type: "main", index: 0 }]] },
    },
    settings: { executionOrder: "v1", timezone: "America/Guayaquil" },
});

// --- despliegue -------------------------------------------------------------

const api = async (path, init = {}) => {
    const response = await fetch(`${BASE}/api/v1${path}`, {
        ...init,
        headers: { "X-N8N-API-KEY": TOKEN, "Content-Type": "application/json", ...(init.headers || {}) },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${init.method || "GET"} ${path} -> ${response.status}: ${text.slice(0, 500)}`);
    return text ? JSON.parse(text) : null;
};

const main = async () => {
    if (!process.argv.includes("--apply")) {
        console.log(`[dry-run] "${WORKFLOW_NAME}": actualizar únicamente el logo del nodo Notify by Email.`);
        return;
    }
    if (!TOKEN) throw new Error("Falta N8N_API_TOKEN.");

    const before = await api(`/workflows/${WORKFLOW_ID}`);
    const desired = structuredClone(before);
    const notifyNode = desired.nodes.find((node) => node.name === "Notify by Email");
    if (!notifyNode || notifyNode.type !== "n8n-nodes-base.gmail") {
        throw new Error("El workflow vivo ya no contiene el nodo Gmail esperado.");
    }
    notifyNode.parameters.message = EMAIL_HTML;

    const changedNodes = desired.nodes
        .filter((node, index) => JSON.stringify(node.parameters) !== JSON.stringify(before.nodes[index]?.parameters))
        .map((node) => node.name);
    if (changedNodes.length !== 1 || changedNodes[0] !== "Notify by Email") {
        throw new Error(`Cambio fuera de allowlist: ${changedNodes.join(", ") || "ninguno"}.`);
    }

    const { writeFileSync, mkdirSync } = await import("node:fs");
    mkdirSync("scripts/.n8n_backups", { recursive: true });
    const backup = `scripts/.n8n_backups/technical_support_${Date.now()}.json`;
    writeFileSync(backup, JSON.stringify(before, null, 2));
    console.log(`Respaldo en ${backup} (${before.nodes.length} nodos, active=${before.active}).`);

    await api(`/workflows/${WORKFLOW_ID}`, {
        method: "PUT",
        body: JSON.stringify({
            name: desired.name,
            nodes: desired.nodes,
            connections: desired.connections,
            settings: {
                executionOrder: desired.settings?.executionOrder || "v1",
                timezone: desired.settings?.timezone || "America/Guayaquil",
            },
        }),
    });
    const after = await api(`/workflows/${WORKFLOW_ID}`);
    if (after.nodes.length !== before.nodes.length) throw new Error("Cambió el número de nodos.");
    if (JSON.stringify(after.connections) !== JSON.stringify(before.connections)) throw new Error("Cambió el grafo de conexiones.");
    if (after.active !== before.active) throw new Error("Cambió el estado active.");
    const beforeCredentials = before.nodes.map((node) => [node.id, node.credentials || null]);
    const afterCredentials = after.nodes.map((node) => [node.id, node.credentials || null]);
    if (JSON.stringify(afterCredentials) !== JSON.stringify(beforeCredentials)) throw new Error("Cambió una referencia de credencial.");
    const liveNotifyNode = after.nodes.find((node) => node.name === "Notify by Email");
    if (liveNotifyNode?.parameters?.message !== EMAIL_HTML) throw new Error("El GET de verificación no contiene el logo nuevo.");
    console.log(`Actualizado y verificado. ${after.nodes.length} nodos, active=${after.active}; solo cambió Notify by Email.`);
};

if (process.argv[1]?.endsWith("n8n_technical_support_workflow.mjs")) {
    main().catch((error) => {
        console.error(error.message);
        process.exit(1);
    });
}
