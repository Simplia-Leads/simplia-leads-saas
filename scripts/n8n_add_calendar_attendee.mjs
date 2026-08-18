/**
 * El cliente entra como INVITADO del evento de Calendar.
 *
 *   node scripts/n8n_add_calendar_attendee.mjs --dry-run
 *   node scripts/n8n_add_calendar_attendee.mjs --apply
 *
 * POR QUE
 * Hasta ahora el evento se creaba con `attendees` vacio: se guardaba en el
 * Calendar DEL NEGOCIO y al cliente le llegaba el enlace de Meet por correo,
 * pero la reunion no aparecia en su calendario. Comprobado en vivo el
 * 2026-08-18 (evento `6unafsdk3s6aaj4e361jrf764k`, `attendees: null`): el
 * correo llegaba y el evento no.
 *
 * QUE CAMBIA
 *  - `attendees: [{ email, displayName }]` con el correo del solicitante.
 *  - `sendUpdates=all` en la URL, que es lo que hace que Google mande su propia
 *    invitacion. Sin ese parametro el invitado se anade pero no se le avisa, y
 *    el evento puede no aparecerle hasta que lo acepte.
 *
 * CONSECUENCIAS ACEPTADAS (decididas con el negocio)
 *  - El cliente recibe DOS avisos: el correo del bot y la invitacion de Google.
 *  - El cliente puede rechazar el evento desde su calendario. Eso no cancela la
 *    reunion en `scheduled_appointments`: el estado de la fila lo manda el bot,
 *    no Google.
 *
 * GUARDA
 * Solo se anade si hay un correo con forma valida. Un negocio que no capture
 * `email` seguira creando el evento sin invitados — y con un correo invalido
 * Google responde 400 y tumbaria la reunion entera, que es peor que no invitar.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOST = process.env.N8N_HOST || "https://primary-production-407f7.up.railway.app";
const KEY = process.env.N8N_API_KEY;
const WF = "wPpki2jnvFZNInw3";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backupDir = path.join(root, "scripts", ".n8n_backups");
const NODO = "Create an event";

const api = async (m, e, b) => {
    const r = await fetch(`${HOST}/api/v1${e}`, {
        method: m,
        headers: { "X-N8N-API-KEY": KEY, "Content-Type": "application/json" },
        body: b ? JSON.stringify(b) : undefined,
    });
    if (!r.ok) throw new Error(`${m} ${e} -> ${r.status}: ${(await r.text()).slice(0, 400)}`);
    return r.json();
};

/** Se inserta ANTES de `const event = {`. Sin barras invertidas (se degradan). */
export const INVITADO_JS = `
// El cliente como invitado, para que la reunion le aparezca en SU calendario.
//
// SIN NINGUNA BARRA INVERTIDA, a proposito. La primera version validaba el
// correo con un patron que llego al nodo degradado —la clase quedo excluyendo
// la LETRA "s"— y "justingomezcoello@gmail.com" dejaba de casar: el evento se
// creaba sin invitado y la verificacion daba verde porque la linea existia.
// Segunda vez que las barras se degradan en silencio por el camino.
//
// Solo se invita si el correo tiene forma valida: uno invalido hace que Google
// responda 400 y se pierda la reunion entera, que vale mas que el invitado.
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
`;

/** Compila la guarda fuera de n8n para probarla. Ver el test del repo. */
export const compilarGuardaCorreo = () => {
    const cuerpo = INVITADO_JS
        .replace("String(out.correo || out.email || '')", "String(correo || '')")
        .split("const invitados")[0];
    return new Function("correo", `${cuerpo}
return correoValido;`);
};


const run = async () => {
    if (!KEY) { console.error("Falta N8N_API_KEY"); process.exit(2); }
    const apply = process.argv.includes("--apply");
    mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);

    const wf = await api("GET", `/workflows/${WF}`);
    writeFileSync(path.join(backupDir, `reuniones_pre_invitado_${stamp}Z.json`), JSON.stringify(wf, null, 2), "utf8");

    const nodo = wf.nodes.find((n) => n.name === NODO);
    if (!nodo) { console.error(`ABORTA: no existe "${NODO}"`); process.exit(1); }
    let c = nodo.parameters.jsCode ?? "";

    // Re-aplicable: si ya hay una guarda puesta se REEMPLAZA, no se aborta. Hizo
    // falta justo por esto — la primera version se aplico con el patron
    // degradado y hubo que sustituirla sin tocar el resto del nodo.
    const marca = "// El cliente como invitado";
    if (c.includes(marca)) {
        const desde = c.indexOf(marca);
        const hasta = c.indexOf("const event = {", desde);
        if (hasta === -1) { console.error("ABORTA: no encuentro el final de la guarda"); process.exit(1); }
        c = c.slice(0, desde) + INVITADO_JS.trim() + "\n\n" + c.slice(hasta);
        const AF = Object.getPrototypeOf(async function () {}).constructor;
        try { new AF(c); } catch (e) { console.error(`ABORTA: no compila: ${e.message}`); process.exit(1); }
        nodo.parameters.jsCode = c;
        console.log("  · guarda del correo REEMPLAZADA");
        if (!apply) { console.log("\n(dry-run)"); return; }
        await api("PUT", `/workflows/${WF}`, {
            name: wf.name, nodes: wf.nodes, connections: wf.connections,
            settings: { executionOrder: "v1" },
        });
        const tras = await api("GET", `/workflows/${WF}`);
        const d2 = tras.nodes.find((x) => x.name === NODO)?.parameters?.jsCode ?? "";
        // El ultimo `!` es la comprobacion que faltaba la primera vez: que el
        // patron degradado NO siga ahi.
        const bien = /correoValido/.test(d2) && /attendees: invitados/.test(d2)
            && /sendUpdates=all/.test(d2) && !d2.includes("[^@s]");
        console.log(bien ? "  OK  guarda nueva en vivo, sin el patron degradado" : "  MAL revisar");
        if (!bien) process.exit(1);
        console.log("\naplicado y verificado.");
        return;
    }

    const anclaEvento = "const event = {";
    const anclaUrl = "https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1";
    if (!c.includes(anclaEvento) || !c.includes(anclaUrl)) {
        console.error("ABORTA: el nodo cambio de forma; revisar a mano"); process.exit(1);
    }

    c = c.replace(anclaEvento, `${INVITADO_JS}\nconst event = {`);
    // `attendees` se anade AL FINAL del objeto para no tocar las claves que ya
    // leen otros nodos.
    c = c.replace(
        "conferenceData: { createRequest: { requestId: 'meet-' + Date.now(), conferenceSolutionKey: { type: 'hangoutsMeet' } } },",
        "conferenceData: { createRequest: { requestId: 'meet-' + Date.now(), conferenceSolutionKey: { type: 'hangoutsMeet' } } },\n  attendees: invitados,",
    );
    // sendUpdates=all: sin esto el invitado se anade pero Google no le avisa.
    c = c.replace(anclaUrl, `${anclaUrl}&sendUpdates=all`);

    // AsyncFunction y no Function: el nodo usa `await` en el nivel superior, que
    // n8n admite porque envuelve el codigo en una funcion async. Comprobarlo con
    // `new Function` daba un falso "no compila" y abortaba un cambio correcto.
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    try { new AsyncFunction(c); } catch (e) { console.error(`ABORTA: no compila: ${e.message}`); process.exit(1); }
    nodo.parameters.jsCode = c;
    console.log("  · attendees + sendUpdates=all");

    if (!apply) { console.log("\n(dry-run)"); return; }

    await api("PUT", `/workflows/${WF}`, {
        name: wf.name, nodes: wf.nodes, connections: wf.connections,
        settings: { executionOrder: "v1" },
    });
    const after = await api("GET", `/workflows/${WF}`);
    const d = after.nodes.find((n) => n.name === NODO)?.parameters?.jsCode ?? "";
    const checks = [
        [after.nodes.length === wf.nodes.length, `nodos ${after.nodes.length}`],
        [after.active === true, "sigue activo"],
        [after.settings?.binaryMode === "separate", "binaryMode preservado"],
        [after.settings?.errorWorkflow === "lwvhKbhFCKEPXJth", "errorWorkflow preservado"],
        [/attendees: invitados/.test(d), "attendees puesto"],
        [/sendUpdates=all/.test(d), "sendUpdates=all puesto"],
        [/const invitados =/.test(d), "la guarda del correo esta"],
        [/conferenceSolutionKey/.test(d), "Meet sigue creandose"],
        [/RFC3339/.test(d), "la validacion de formato (§15) sigue"],
    ];
    let ok = true;
    for (const [p, t] of checks) { console.log(`  ${p ? "OK " : "MAL"} ${t}`); if (!p) ok = false; }
    if (!ok) { console.error("verificacion FALLO. Restaura desde el respaldo."); process.exit(1); }
    console.log("\naplicado y verificado.");
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    run().catch((e) => { console.error(e.message); process.exit(1); });
}
