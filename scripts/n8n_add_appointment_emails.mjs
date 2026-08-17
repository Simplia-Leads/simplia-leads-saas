/**
 * A2 del plan — los 4 nodos de correo de confirmación en CITAS, calcados de
 * reuniones.
 *
 *   node scripts/n8n_add_appointment_emails.mjs --dry-run
 *   node scripts/n8n_add_appointment_emails.mjs --apply
 *
 * Contexto: reuniones avisa por correo al cliente y al negocio cuando se agenda
 * (`Meeting Email` → `Send meeting link`, `Business Meeting Email` → `Send
 * business notification`). Citas no enviaba NADA. N8N_WORKFLOW.md afirmaba que
 * citas "notifica por Gmail cuando se agenda una cita" — era falso, y hay que
 * corregirlo al documentar esto.
 *
 * Cuatro nodos, ni uno más: el emisor ya degrada solo (sin destinatario
 * devuelve `{sent:false, reason:'sin destinatario configurado'}` sin reventar),
 * así que LA CONDICIÓN VIVE EN EL CONSTRUCTOR — no hace falta ningún IF nuevo.
 *   · al cliente: solo si `email` está habilitado en bre.lead_capture_fields Y
 *     el usuario lo dio. Ambas cosas se cumplen solas: si el campo no está
 *     activo la plantilla no imprime la línea y el extractor devuelve null.
 *   · al negocio: organization_notification_settings.bot_events_email,
 *     respetando notify_appointments.
 *
 * DOS DIFERENCIAS DELIBERADAS CON REUNIONES, las dos a mejor:
 *
 *  1. Los correos cuelgan de `create new appointment` como SEGUNDA rama, detrás
 *     de la de Meta CAPI. En reuniones cuelgan de `Create an event`, que corre
 *     ANTES del INSERT (riesgo 5 del plan: un duplicado crea 2 eventos y 4
 *     correos). Aquí la fila ya existe cuando se envía, y como la rama de CAPI
 *     va primera en el orden de ejecución, un fallo de Gmail no puede comerse
 *     el evento de conversión. Tampoco se cuelgan al final de la cadena: con
 *     Meta opcional, META_CAPI_GATE va a falso a menudo y los correos no
 *     saldrían nunca.
 *
 *  2. Citas emite el extractor PLANO (`.json.email`) y reuniones anidado bajo
 *     `.output`. Copiar las expresiones tal cual dejaría todos los campos
 *     vacíos sin ningún error — la misma trampa que ya documenta
 *     N8N_WORKFLOW.md 22.
 *
 * También añade `notify_appointments` a `Variables`: la columna ya venía en la
 * consulta de `Resolve Business` pero nadie la propagaba, así que sin esto el
 * interruptor del negocio no se podría respetar.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const HOST = process.env.N8N_HOST || "https://primary-production-407f7.up.railway.app";
const KEY = process.env.N8N_API_KEY;

const CITAS_ID = "AxLLw9gXslVlv4Mn";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backupDir = path.join(root, "scripts", ".n8n_backups");

const api = async (method, endpoint, body) => {
    const response = await fetch(`${HOST}/api/v1${endpoint}`, {
        method,
        headers: { "X-N8N-API-KEY": KEY, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
        throw new Error(`${method} ${endpoint} -> HTTP ${response.status}: ${(await response.text()).slice(0, 600)}`);
    }
    return response.json();
};

const assert = (condition, message) => {
    if (!condition) throw new Error(`ABORTA (no se toca nada): ${message}`);
};

// --- Atajos de expresión (PLANO, que es como emite citas) --------------------

const X = "$('EXTRACT_CONFIRMATION_TEMPLATE').first().json";
const V = "$('Variables').first().json";
const NOMBRE = `${X}.NombreCompleto || ${X}.full_name || 'Cliente'`;
const NEGOCIO = `${V}.organization_name || 'Tu empresa'`;

/** Fila de la tabla de datos; se omite entera si no hay valor. */
const fila = (etiqueta, expresion) =>
    `{{ (${expresion}) ? '<tr><td style="padding:9px 14px;color:#5F6F8C;font-size:13px;vertical-align:top;">${etiqueta}</td>`
    + `<td style="padding:9px 14px;color:#071D4F;font-size:14px;font-weight:600;text-align:right;">' + (${expresion}) + '</td></tr>' : '' }}`;

const cabecera = (preheader) =>
    `<!doctype html><html lang="es"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width,initial-scale=1">`
    + `<style>@media(max-width:620px){.sl-p{padding:24px 20px!important}.sl-s{padding:16px 10px!important}}</style>`
    + `</head><body style="margin:0;background:#F5F5F8;font-family:Arial,Helvetica,sans-serif;">`
    + `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${preheader}</div>`
    + `<table class="sl-s" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F5F8;padding:30px 16px;">`
    + `<tr><td align="center"><table role="presentation" width="600" cellpadding="0" cellspacing="0" `
    + `style="width:100%;max-width:600px;background:#FFFFFF;border:1px solid #DFDDED;border-radius:18px;overflow:hidden;">`
    + `<tr><td class="sl-p" style="padding:24px 34px;border-bottom:1px solid #DFDDED;">`
    + `<p style="margin:0;color:#071D4F;font-size:20px;font-weight:800;">{{ ${NEGOCIO} }}</p></td></tr>`
    + `<tr><td class="sl-p" style="padding:34px;">`;

const pie = `</td></tr><tr><td class="sl-p" style="padding:18px 34px;border-top:1px solid #DFDDED;background:#FBFAFF;">`
    + `<p style="margin:0;color:#5F6F8C;font-size:12px;">Gestionado con SimpliaLeads</p>`
    + `</td></tr></table></td></tr></table></body></html>`;

const bloqueDatos = (filas) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" `
    + `style="margin:20px 0;border:1px solid #DFDDED;border-radius:12px;background:#FBFAFF;">${filas}</table>`;

// --- Correo al cliente -------------------------------------------------------

const HTML_CLIENTE = cabecera(`Hola <strong>{{ ${NOMBRE} }}</strong>. Tu cita quedó agendada correctamente.`)
    + `<p style="margin:0 0 10px;color:#773AFB;font-size:12px;line-height:1.4;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;">CITA CONFIRMADA</p>`
    + `<h1 style="margin:0 0 18px;color:#071D4F;font-size:27px;line-height:1.2;">Tu cita está confirmada</h1>`
    + `<p style="margin:0 0 16px;color:#5F6F8C;font-size:15px;line-height:1.65;">Hola <strong>{{ ${NOMBRE} }}</strong>. Tu cita quedó agendada correctamente.</p>`
    + bloqueDatos(
        fila("Sede", `${X}.agency`)
        + fila("Fecha", `${X}.appointment_date`)
        + fila("Hora", `${X}.appointment_time`)
        + fila("Motivo", `${X}.product`),
    )
    // Nota deliberadamente genérica y verdadera para cualquier negocio: no
    // tenemos ningún dato de "qué llevar" por negocio, e inventarlo sería
    // ponerle a un cliente real una instrucción que su negocio no aprobó.
    + `<p style="margin:0 0 16px;color:#5F6F8C;font-size:15px;line-height:1.65;">Te recomendamos llegar unos minutos antes de la hora agendada. Si necesitas cambiarla, respóndenos por el mismo canal por el que agendaste.</p>`
    + pie;

// --- Correo al negocio -------------------------------------------------------

const HTML_NEGOCIO = cabecera(`Nueva cita confirmada de {{ ${NOMBRE} }}.`)
    + `<p style="margin:0 0 10px;color:#773AFB;font-size:12px;line-height:1.4;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;">NUEVA CITA</p>`
    + `<h1 style="margin:0 0 18px;color:#071D4F;font-size:27px;line-height:1.2;">Se agendó una cita</h1>`
    + bloqueDatos(
        fila("Cliente", `${X}.NombreCompleto || ${X}.full_name`)
        + fila("Teléfono", `${X}.phone`)
        + fila("Correo", `${X}.email`)
        + fila("Sede", `${X}.agency`)
        + fila("Fecha", `${X}.appointment_date`)
        + fila("Hora", `${X}.appointment_time`)
        + fila("Producto de interés", `${X}.product`),
    )
    + pie;

// --- El emisor, idéntico al de reuniones ------------------------------------
// Copiado a propósito en vez de compartido: n8n no tiene forma de importar
// código entre nodos, y tenerlo divergido bajo el mismo nombre es justo el
// problema que documenta D3 con los chunkers.
const EMISOR_JS = `// Envía un correo DESDE el Gmail del negocio (API Gmail, MIME base64url).
// - to/subject/html vienen del nodo Set inmediatamente anterior ($input).
// - Las credenciales OAuth del negocio (client_id/secret/refresh_token) de Variables.
// Degradación elegante: si el negocio no conectó Google o no hay destinatario,
// NO lanza error (para no cortar la conversación) — solo no envía. Eso es lo que
// permite que la condición viva en el constructor y no en un IF.
const v = $('Variables').first().json;
const clientId = (v.google_client_id || '').toString().trim();
const clientSecret = (v.google_client_secret || '').toString().trim();
const refreshToken = (v.google_refresh_token || '').toString().trim();
const m = $input.first().json;
const to = (m.to || '').toString().trim();
if (!to) return [{ json: { sent: false, reason: 'sin destinatario configurado' } }];
if (!clientId || !clientSecret || !refreshToken) return [{ json: { sent: false, reason: 'google del negocio no conectado' } }];

const tokenRaw = await this.helpers.httpRequest({
  method: 'POST',
  url: 'https://oauth2.googleapis.com/token',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: 'client_id=' + encodeURIComponent(clientId) + '&client_secret=' + encodeURIComponent(clientSecret) + '&refresh_token=' + encodeURIComponent(refreshToken) + '&grant_type=refresh_token',
});
const token = typeof tokenRaw === 'string' ? JSON.parse(tokenRaw) : tokenRaw;
const accessToken = token.access_token;
if (!accessToken) return [{ json: { sent: false, reason: 'no access_token', to } }];

const subject = (m.subject || '').toString();
const html = (m.html || '').toString();
const mime = [
  'To: ' + to,
  'Subject: =?UTF-8?B?' + Buffer.from(subject, 'utf8').toString('base64') + '?=',
  'MIME-Version: 1.0',
  'Content-Type: text/html; charset="UTF-8"',
  'Content-Transfer-Encoding: base64',
  '',
  Buffer.from(html, 'utf8').toString('base64'),
].join('\\r\\n');
const raw = Buffer.from(mime, 'utf8').toString('base64').replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
const resp = await this.helpers.httpRequest({
  method: 'POST',
  url: 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
  headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
  body: JSON.stringify({ raw }),
});
return [{ json: { sent: true, to, gmail: typeof resp === 'string' ? JSON.parse(resp) : resp } }];`;

const nodoSet = (nombre, posicion, to, subject, html) => ({
    parameters: {
        assignments: {
            assignments: [
                { id: randomUUID(), name: "to", value: `=${to}`, type: "string" },
                { id: randomUUID(), name: "subject", value: `=${subject}`, type: "string" },
                { id: randomUUID(), name: "html", value: `=${html}`, type: "string" },
            ],
        },
        options: {},
    },
    id: randomUUID(),
    name: nombre,
    type: "n8n-nodes-base.set",
    typeVersion: 3.4,
    position: posicion,
});

const nodoEmisor = (nombre, posicion) => ({
    parameters: { jsCode: EMISOR_JS },
    id: randomUUID(),
    name: nombre,
    type: "n8n-nodes-base.code",
    typeVersion: 2,
    position: posicion,
});

const NOMBRES = [
    "Appointment Email",
    "Send appointment confirmation",
    "Business Appointment Email",
    "Send business appointment notification",
];

const run = async () => {
    if (!KEY) {
        console.error("Falta N8N_API_KEY en el entorno.");
        process.exit(2);
    }
    const apply = process.argv.includes("--apply");
    mkdirSync(backupDir, { recursive: true });

    const workflow = await api("GET", `/workflows/${CITAS_ID}`);
    console.log(`citas: ${workflow.nodes.length} nodos, active=${workflow.active}`);

    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);
    const backupPath = path.join(backupDir, `citas_pre_correos_${stamp}Z.json`);
    writeFileSync(backupPath, JSON.stringify(workflow, null, 2), "utf8");
    console.log(`backup: ${path.relative(root, backupPath)}`);

    for (const nombre of NOMBRES) {
        assert(!workflow.nodes.some((n) => n.name === nombre), `el nodo "${nombre}" ya existe (¿script ya aplicado?)`);
    }

    const insert = workflow.nodes.find((n) => n.name === "create new appointment");
    assert(insert, "no existe create new appointment");
    assert(workflow.nodes.some((n) => n.name === "META_CAPI_GATE"), "no existe META_CAPI_GATE");

    const salida = workflow.connections["create new appointment"]?.main?.[0];
    assert(Array.isArray(salida), "create new appointment no tiene salida principal");
    assert(salida.length === 1 && salida[0].node === "META_CAPI_GATE",
        `se esperaba que create new appointment fuera solo a META_CAPI_GATE, y va a: ${salida.map((s) => s.node).join(", ")}`);

    const changes = [];

    // --- notify_appointments, que la consulta traía y nadie propagaba -------
    const variables = workflow.nodes.find((n) => n.name === "Variables");
    assert(variables, "no existe Variables");
    const asignaciones = variables.parameters?.assignments?.assignments;
    assert(Array.isArray(asignaciones), "Variables no tiene la forma esperada");
    assert((workflow.nodes.find((n) => n.name === "Resolve Business").parameters.query || "").includes("notify_appointments"),
        "Resolve Business no trae notify_appointments");
    if (!asignaciones.some((a) => a.name === "notify_appointments")) {
        asignaciones.push({
            id: randomUUID(),
            name: "notify_appointments",
            value: "={{ $('Resolve Business').first().json.notify_appointments }}",
            type: "boolean",
        });
        changes.push("Variables: + notify_appointments (la consulta ya la traía, nadie la propagaba)");
    }

    // --- Los 4 nodos --------------------------------------------------------
    const [bx, by] = insert.position;
    const nuevos = [
        nodoSet(
            NOMBRES[0], [bx, by + 220],
            `{{ ${X}.email || '' }}`,
            `Confirmación de tu cita con {{ ${NEGOCIO} }}`,
            HTML_CLIENTE,
        ),
        nodoEmisor(NOMBRES[1], [bx + 200, by + 220]),
        nodoSet(
            NOMBRES[2], [bx + 400, by + 220],
            // El interruptor del negocio se respeta aquí, vaciando el destino.
            `{{ ${V}.notify_appointments === false ? '' : (${V}.notification_email || '') }}`,
            `[SimpliaLeads][Citas][Confirmada] {{ ${NOMBRE} }}`,
            HTML_NEGOCIO,
        ),
        nodoEmisor(NOMBRES[3], [bx + 600, by + 220]),
    ];
    workflow.nodes.push(...nuevos);
    changes.push(`+ 4 nodos: ${NOMBRES.join(" -> ")}`);

    // --- Cableado -----------------------------------------------------------
    // Segunda rama de create new appointment, DETRÁS de la de CAPI: el orden de
    // ejecución v1 respeta el orden del array, así que el evento de conversión
    // se dispara antes de que ningún fallo de Gmail pueda abortar la ejecución.
    workflow.connections["create new appointment"].main[0] = [
        { node: "META_CAPI_GATE", type: "main", index: 0 },
        { node: NOMBRES[0], type: "main", index: 0 },
    ];
    for (let i = 0; i < NOMBRES.length - 1; i += 1) {
        workflow.connections[NOMBRES[i]] = { main: [[{ node: NOMBRES[i + 1], type: "main", index: 0 }]] };
    }
    changes.push("cableado: create new appointment -> [META_CAPI_GATE, Appointment Email] -> ... -> notificación al negocio");

    for (const change of changes) console.log(`  · ${change}`);

    // El emisor tiene que compilar antes de subirlo.
    try {
        new Function(`(async () => { ${EMISOR_JS} })`);
    } catch (error) {
        throw new Error(`ABORTA: el emisor no compila: ${error.message}`);
    }

    if (!apply) {
        console.log("  (dry-run: no se envía nada)");
        return;
    }

    await api("PUT", `/workflows/${CITAS_ID}`, {
        name: workflow.name,
        nodes: workflow.nodes,
        connections: workflow.connections,
        settings: { executionOrder: "v1" },
    });

    const after = await api("GET", `/workflows/${CITAS_ID}`);
    const buscar = (nombre) => after.nodes.find((n) => n.name === nombre);
    const salidaDespues = (after.connections["create new appointment"]?.main?.[0] || []).map((s) => s.node);

    const checks = [
        [after.nodes.length === workflow.nodes.length, `conteo de nodos ${after.nodes.length}`],
        [after.active === true, "sigue activo"],
        [after.settings?.binaryMode === "separate", "binaryMode preservado"],
        [after.settings?.errorWorkflow === "lwvhKbhFCKEPXJth", "errorWorkflow preservado"],
        [NOMBRES.every((n) => Boolean(buscar(n))), "los 4 nodos existen"],
        [salidaDespues[0] === "META_CAPI_GATE", "la rama de CAPI sigue siendo la primera"],
        [salidaDespues.includes(NOMBRES[0]), "los correos cuelgan del insert"],
        [NOMBRES.slice(0, 3).every((n, i) => (after.connections[n]?.main?.[0] || [])[0]?.node === NOMBRES[i + 1]),
            "los 4 están encadenados"],
        [!JSON.stringify(buscar(NOMBRES[0]).parameters).includes(".output."), "el correo al cliente usa la forma PLANA"],
        [!JSON.stringify(buscar(NOMBRES[2]).parameters).includes(".output."), "el correo al negocio usa la forma PLANA"],
        [(buscar("Variables").parameters?.assignments?.assignments || []).some((a) => a.name === "notify_appointments"),
            "Variables propaga notify_appointments"],
    ];

    let ok = true;
    for (const [passed, description] of checks) {
        console.log(`  ${passed ? "OK " : "MAL"} ${description}`);
        if (!passed) ok = false;
    }
    if (!ok) {
        console.error("\n  La verificación posterior FALLÓ. Restaura desde el backup.");
        process.exit(1);
    }
    console.log("  citas: aplicado y verificado.");
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    run().catch((error) => {
        console.error(error.message);
        process.exit(1);
    });
}
