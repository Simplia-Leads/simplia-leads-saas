/**
 * Guarda nombre, correo y celular EN CUANTO el lead los da, sin esperar a que
 * agende.
 *
 *   node scripts/n8n_add_captura_temprana.mjs --dry-run
 *   node scripts/n8n_add_captura_temprana.mjs --apply
 *
 * POR QUÉ
 * Hoy esos datos solo se escriben en el contacto de Chatwoot desde `save data1`,
 * que cuelga de `label "CITA AGENDADA"` — es decir, únicamente cuando la cita ya
 * se confirmó. Dos consecuencias:
 *
 *  1. Un lead que conversa y NO agenda no deja sus datos en ninguna parte. Son
 *     la mayoría. En el dashboard aparece sin nombre ni correo, y en Seguimiento
 *     el equipo no sabe a quién está llamando — justo en los leads que más
 *     necesitan persecución humana.
 *  2. En conversaciones largas el nombre vive sólo en los 30 mensajes que carga
 *     BOT_LOAD_MEMORY; si se sale de esa ventana, el bot lo vuelve a pedir.
 *
 * ES ADITIVO: `save data1` no se toca. Al confirmar sigue escribiendo todo, y su
 * valor manda porque viene de la plantilla de confirmación, que es la fuente
 * fiable. Esto sólo rellena huecos antes.
 *
 * LA REGLA QUE HACE ESTO SEGURO
 * Sólo se escribe un campo si está VACÍO y si la extracción es inequívoca. Un
 * dato equivocado en el contacto es peor que uno tardío: sale en el dashboard,
 * en los correos y en la confirmación, y el cliente lo lee.
 *
 * Por eso NO se acepta "soy X": "soy de Quito" daría "de Quito" como nombre. Se
 * exigen fórmulas inequívocas: "me llamo", "mi nombre es", "(le) habla". Se
 * pierden capturas —una respuesta con el nombre a secas no se detecta— y se
 * prefiere perderlas: ese caso lo sigue cubriendo `save data1` al confirmar.
 *
 * Los patrones han crecido a base de que la BATERÍA cace formas reales: "habla
 * X" se añadió cuando `memoria/conversacion-larga` fallo en el turno 17 con
 * "Buenas, habla Mariana Solis". Si aparece otra forma comun, se añade con su
 * guarda y su test — no se relajan las existentes.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const HOST = process.env.N8N_HOST || "https://primary-production-407f7.up.railway.app";
const KEY = process.env.N8N_API_KEY;
const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backupDir = path.join(root, "scripts", ".n8n_backups");

const api = async (m, e, b) => {
    const r = await fetch(`${HOST}/api/v1${e}`, {
        method: m,
        headers: { "X-N8N-API-KEY": KEY, "Content-Type": "application/json" },
        body: b ? JSON.stringify(b) : undefined,
    });
    if (!r.ok) throw new Error(`${m} ${e} -> ${r.status}: ${(await r.text()).slice(0, 400)}`);
    return r.json();
};

const NODO_EXTRAER = "EXTRAER_DATOS_TEMPRANO";
const NODO_GUARDAR = "save lead data early";

/** El extractor, exportado para poder probarlo fuera de n8n. */
export const EXTRACTOR_JS = `
// === Captura temprana de datos del lead =====================================
// Solo se escribe lo INEQUIVOCO y solo si el atributo esta vacio. Un dato
// equivocado en el contacto es peor que uno tardio: lo lee el cliente.

// Se acepta "me llamo" / "mi nombre es". NO se acepta "soy X": "soy de Quito"
// daria "de Quito" como nombre. La respuesta con el nombre a secas tampoco se
// detecta — ese caso lo sigue cubriendo save data1 al confirmar.
// "habla X" / "le habla X" se anadio despues de que la bateria lo cazara: el
// caso memoria/conversacion-larga empieza con "Buenas, habla Mariana Solis", el
// extractor no lo reconocia, el atributo quedaba vacio y a los 30 mensajes el
// bot volvia a pedir el nombre. Es como se presenta media Latinoamerica.
function extraerNombre(texto) {
  const m = String(texto || "").match(/\\b(?:me llamo|mi nombre es|(?:le )?habla)\\s+([^\\n,.;:!?]{2,60})/i);
  if (!m) return null;
  const bruto = m[1].trim().replace(/\\s+/g, " ");
  // Entre 1 y 4 palabras, solo letras (con tildes) y espacios.
  if (!/^[a-zA-ZáéíóúñüÁÉÍÓÚÑÜ]+(?: [a-zA-ZáéíóúñüÁÉÍÓÚÑÜ]+){0,3}$/.test(bruto)) return null;
  // Descarta arranques que no son un nombre.
  if (/^(de|del|la|el|los|las|un|una|para|por|con|sin)\\b/i.test(bruto)) return null;
  // El riesgo de aceptar "habla X": "habla espanol", "alguien habla ingles".
  if (/^(espa[nñ]ol|castellano|ingl[eé]s|english|portugu[eé]s|franc[eé]s|italiano|alem[aá]n)\\b/i.test(bruto)) return null;
  return bruto;
}

function extraerCorreo(texto) {
  const m = String(texto || "").match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}/);
  return m ? m[0] : null;
}

// Un numero suelto puede ser una fecha, una hora o un importe. Se exige que el
// texto lo presente como telefono, o que sea un bloque de 9-15 digitos seguidos.
function extraerCelular(texto) {
  const s = String(texto || "");
  const conEtiqueta = s.match(/\\b(?:celular|tel[eé]fono|telefono|whatsapp|movil|m[oó]vil|n[uú]mero)\\b[^\\d]{0,15}([\\d][\\d\\s.-]{7,20})/i);
  const bruto = conEtiqueta ? conEtiqueta[1] : (s.match(/(?<![\\d.:\\/-])(\\d{9,15})(?![\\d.:\\/-])/) || [])[1];
  if (!bruto) return null;
  const digitos = String(bruto).replace(/\\D/g, "");
  if (digitos.length < 9 || digitos.length > 15) return null;
  return digitos;
}

const cuerpo = $('Webhook').first().json.body || {};
const texto = String(cuerpo.content || "");
const mensajes = cuerpo.conversation && cuerpo.conversation.messages;
const actuales =
  (cuerpo.sender && cuerpo.sender.custom_attributes) ||
  (mensajes && mensajes[0] && mensajes[0].sender && mensajes[0].sender.custom_attributes) ||
  {};

const vacio = (v) => v === undefined || v === null || String(v).trim() === "";

const candidatos = {
  nombre_completo: extraerNombre(texto),
  correo: extraerCorreo(texto),
  celular: extraerCelular(texto),
};

const aEscribir = {};
for (const clave of Object.keys(candidatos)) {
  // Solo rellena huecos. Nunca pisa lo que ya hay: si save data1 lo escribio al
  // confirmar, ese valor viene de la plantilla y es mas fiable que este.
  if (candidatos[clave] && vacio(actuales[clave])) aEscribir[clave] = candidatos[clave];
}

// Sin nada que escribir NO se devuelve item: asi el PUT no llega a ejecutarse y
// no se gasta una llamada a Chatwoot en cada mensaje.
if (!Object.keys(aEscribir).length) return [];
return [{ json: { custom_attributes: aEscribir } }];
`;

/** Compila el extractor fuera de n8n para probarlo. Ver el test del repo. */
export const compilarExtractor = () => {
    const cuerpo = EXTRACTOR_JS.slice(0, EXTRACTOR_JS.indexOf("const cuerpo = $('Webhook')"));
    return new Function(`${cuerpo}\nreturn { extraerNombre, extraerCorreo, extraerCelular };`)();
};

const run = async () => {
    if (!KEY) { console.error("Falta N8N_API_KEY"); process.exit(2); }
    const apply = process.argv.includes("--apply");
    mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);

    for (const [objetivo, id] of Object.entries(WORKFLOWS)) {
        console.log(`\n=== ${objetivo} ===`);
        const wf = await api("GET", `/workflows/${id}`);
        writeFileSync(path.join(backupDir, `${objetivo}_pre_captura_${stamp}Z.json`), JSON.stringify(wf, null, 2), "utf8");

        const existente = wf.nodes.find((n) => n.name === NODO_EXTRAER);
        if (existente) {
            // Reaplicar SOLO actualiza el codigo del extractor. Los patrones han
            // crecido a base de que la bateria cace formas reales de presentarse
            // ("habla X"), asi que hace falta poder refrescarlo sin recablear.
            existente.parameters.jsCode = EXTRACTOR_JS;
            if (apply) {
                await api("PUT", `/workflows/${id}`, { name: wf.name, nodes: wf.nodes, connections: wf.connections, settings: { executionOrder: "v1" } });
                const tras = await api("GET", `/workflows/${id}`);
                const c = tras.nodes.find((n) => n.name === NODO_EXTRAER).parameters.jsCode || "";
                console.log(c.includes("le )?habla") ? "  OK  extractor actualizado" : "  MAL no se actualizo");
            } else {
                console.log("  (dry-run: actualizaria el extractor)");
            }
            continue;
        }
        const score = wf.nodes.find((n) => n.name === "SCORE UPDATE");
        if (!score) { console.error(`  ABORTA: no existe SCORE UPDATE en ${objetivo}`); process.exit(1); }
        const salida = wf.connections["SCORE UPDATE"]?.main?.[0] ?? [];
        if (salida.length) {
            console.error(`  ABORTA: SCORE UPDATE ya no es terminal (va a ${salida.map((s) => s.node).join(", ")})`);
            process.exit(1);
        }

        try { new Function(EXTRACTOR_JS); } catch (e) { console.error(`  ABORTA: el extractor no compila: ${e.message}`); process.exit(1); }

        wf.nodes.push({
            parameters: { jsCode: EXTRACTOR_JS },
            id: randomUUID(), name: NODO_EXTRAER,
            type: "n8n-nodes-base.code", typeVersion: 2,
            position: [score.position[0] + 200, score.position[1] + 160],
        }, {
            parameters: {
                method: "PUT",
                url: "={{ $('Variables').first().json.url_chatwoot }}contacts/{{ $('Variables').first().json.contact_id }}",
                sendHeaders: true,
                headerParameters: { parameters: [{ name: "api_access_token", value: "={{ $('Variables').first().json.chatwoot_api_token }}" }] },
                sendBody: true,
                specifyBody: "json",
                jsonBody: "={{ JSON.stringify($json) }}",
                options: {},
            },
            id: randomUUID(), name: NODO_GUARDAR,
            type: "n8n-nodes-base.httpRequest", typeVersion: 4.2,
            position: [score.position[0] + 400, score.position[1] + 160],
            // Un fallo escribiendo un dato opcional NUNCA puede tumbar la
            // conversacion: el mensaje al cliente ya salio antes de este punto.
            onError: "continueRegularOutput",
        });
        wf.connections["SCORE UPDATE"] = { main: [[{ node: NODO_EXTRAER, type: "main", index: 0 }]] };
        wf.connections[NODO_EXTRAER] = { main: [[{ node: NODO_GUARDAR, type: "main", index: 0 }]] };
        console.log(`  · + ${NODO_EXTRAER} -> ${NODO_GUARDAR} (detras de SCORE UPDATE)`);

        if (!apply) { console.log("  (dry-run)"); continue; }

        await api("PUT", `/workflows/${id}`, { name: wf.name, nodes: wf.nodes, connections: wf.connections, settings: { executionOrder: "v1" } });
        const after = await api("GET", `/workflows/${id}`);
        const checks = [
            [after.nodes.length === wf.nodes.length, `nodos ${after.nodes.length}`],
            [after.active === true, "sigue activo"],
            [after.settings?.binaryMode === "separate", "binaryMode preservado"],
            [after.settings?.errorWorkflow === "lwvhKbhFCKEPXJth", "errorWorkflow preservado"],
            [Boolean(after.nodes.find((n) => n.name === NODO_EXTRAER)), "el extractor existe"],
            [(after.connections["SCORE UPDATE"]?.main?.[0] ?? [])[0]?.node === NODO_EXTRAER, "cuelga de SCORE UPDATE"],
            // save data1 no se toca: sigue siendo la fuente fiable al confirmar.
            [Boolean(after.nodes.find((n) => n.name === "save data1")), "save data1 intacto"],
        ];
        let ok = true;
        for (const [p, d] of checks) { console.log(`  ${p ? "OK " : "MAL"} ${d}`); if (!p) ok = false; }
        if (!ok) { console.error("  verificacion FALLO. Restaura desde el backup."); process.exit(1); }
    }
    console.log(apply ? "\naplicado y verificado en los dos." : "\n(dry-run)");
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    run().catch((e) => { console.error(e.message); process.exit(1); });
}
