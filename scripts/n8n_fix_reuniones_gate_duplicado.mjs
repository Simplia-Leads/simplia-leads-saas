/**
 * Reuniones: comprobar el hueco ANTES de crear nada, y responder cuando esta
 * ocupado.
 *
 *   node scripts/n8n_fix_reuniones_gate_duplicado.mjs --dry-run
 *   node scripts/n8n_fix_reuniones_gate_duplicado.mjs --apply
 *
 * POR QUE
 * El 2026-08-17 se arreglo en citas que la rama "ese hueco ya esta ocupado" del
 * IF no llevaba a ningun sitio (N8N_WORKFLOW.md §30). Reuniones se quedo fuera,
 * y alli el mismo defecto es bastante peor, porque su orden es el contrario:
 *
 *   If6 -> Create an event -> los 2 correos -> el enlace por Chatwoot ->
 *   etiqueta "CITA AGENDADA" -> save data1 -> [recien aqui] mirar el aforo
 *
 * Es decir, cuando el hueco ya era de otra persona el cliente recibia el enlace
 * de una reunion que no existia, el negocio recibia su aviso, el evento quedaba
 * en el calendario y el lead quedaba etiquetado como agendado. Y despues,
 * silencio: la rama del IF no estaba conectada. Reproducido en vivo con
 * `cupos/reuniones-hueco-de-otro`, con el bot diciendo "su reunion ha sido
 * registrada correctamente" y cero filas en la base.
 *
 * Ademas su consulta no calculaba `ya_tiene_cita`, asi que el duplicado del
 * propio solicitante no se detectaba: pasaba el control de aforo y reventaba
 * contra el indice unico en el insert.
 *
 * QUE HACE
 * Mueve el gate al principio, justo detras de If6, y conecta la rama ocupada a
 * un nodo que responde. El resto de la cadena no se toca.
 *
 *   If6 -> Does that appointment already exist? -> That appointment already exists?
 *            [ocupado] -> Answer reunion duplicada
 *            [libre]   -> Create an event -> ... -> save data1 ->
 *                         retrieve values -> TRIAL_PERSIST_GATE -> create new appointment
 *
 * LO QUE **NO** SE TOCA, Y ES DELIBERADO
 * Los correos y el evento siguen por DELANTE del insert. Es tentador moverlos
 * detras, como en citas, para que no pueda salir un correo sin fila — pero
 * `TRIAL_PERSIST_GATE` corta el insert en las cuentas de prueba gratuita, asi
 * que colgarlos del insert dejaria a esos negocios sin evento y sin correos, y
 * la diferencia del trial (SL-PMO-011) es no persistir y no disparar CAPI,
 * nada mas. Con el gate delante, el unico resto teorico es que dos
 * conversaciones simultaneas pasen el control a la vez; eso lo para el indice
 * unico, y es el mismo resto que tiene citas.
 */
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const HOST = process.env.N8N_HOST || "https://primary-production-407f7.up.railway.app";
const KEY = process.env.N8N_API_KEY;
const WF_REUNIONES = "wPpki2jnvFZNInw3";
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

const GATE = "Does that appointment already exist?";
const IF_GATE = "That appointment already exists?";
const RESPUESTA = "Answer reunion duplicada";
const EVENTO = "Create an event";
const SAVE = "save data1";
const TRIAL = "TRIAL_PERSIST_GATE";

/**
 * El nodo que hay que reenganchar detras de `save data1`.
 *
 * NO se busca por nombre, y las dos razones costaron un intento fallido cada
 * una: (1) su nombre real lleva DOS caracteres de ancho cero (U+200B)
 * incrustados — "retrieve values ​​from custom attributes"—, asi que
 * escribirlo a mano parece correcto y no casa con nada; (2) hay CUATRO nodos
 * que empiezan igual (`...1`, `...3`, `...4`), asi que buscar por prefijo
 * devuelve el primero del array, que alimenta el scoring y no el insert. Con
 * ese equivocado la cadena queda cortada y el insert deja de ser alcanzable.
 *
 * Se identifica por su PAPEL: es el unico que entra a TRIAL_PERSIST_GATE.
 */
const buscarRetrieve = (wf) => {
    const padres = Object.entries(wf.connections)
        .filter(([, c]) => (c.main ?? []).flat().some((s) => s.node === TRIAL))
        .map(([n]) => n);
    return padres.length === 1 ? padres[0] : null;
};

/**
 * La consulta, calcada de la de citas salvo dos diferencias obligadas:
 *
 *  - SIN filtro por `agency`: en reuniones no hay sedes, y anadirlo compararia
 *    siempre contra NULL y no contaria nada.
 *  - El extractor de reuniones emite ANIDADO bajo `.output` (§23), asi que
 *    copiar la expresion plana de citas dejaria las tres fechas vacias y el
 *    gate diria "libre" siempre.
 */
const CONSULTA = `with slot_capacity as (
  select greatest(coalesce(nullif('{{ $('Variables').first().json.capacity_per_slot }}', '')::int, 1), 0) as capacity
),
slot_count as (
  select count(*) as booked
  from public.scheduled_appointments sa
  where sa.bre_project_id = '{{ $('Variables').first().json.project_id }}'::uuid
    and sa.status = 'scheduled'
    and sa.appointment_date = nullif('{{ $('EXTRACT_CONFIRMATION_TEMPLATE').item.json.output.appointment_date }}', '')::date
    and sa.appointment_time = nullif('{{ $('EXTRACT_CONFIRMATION_TEMPLATE').item.json.output.appointment_time }}', '')::time
)
select (slot_capacity.capacity > 0 and slot_count.booked >= slot_capacity.capacity) as exists,
  -- Replica EXACTA de la clave del indice scheduled_appointments_activa_unica.
  -- \`create new appointment\` escribe SOLO conversation_id, asi que la clave de
  -- la fila nueva es siempre 'v:' + conversacion; comparar por contact_id no
  -- sirve, en produccion es siempre NULL (§31).
  (select count(*) > 0
     from public.scheduled_appointments sa2
    where sa2.bre_project_id = '{{ $('Variables').first().json.project_id }}'::uuid
      and sa2.status in ('scheduled', 'rescheduled')
      and sa2.appointment_date = nullif('{{ $('EXTRACT_CONFIRMATION_TEMPLATE').item.json.output.appointment_date }}', '')::date
      and sa2.appointment_time = nullif('{{ $('EXTRACT_CONFIRMATION_TEMPLATE').item.json.output.appointment_time }}', '')::time
      and (case when sa2.contact_id is not null
                then 'c:' || sa2.contact_id
                else 'v:' || sa2.conversation_id end)
          = 'v:' || nullif('{{ $('Variables').first().json.conversation_id }}', '')
  ) as ya_tiene_cita
from slot_capacity, slot_count;`;

/**
 * El salto de linea se genera con String.fromCharCode(10) DENTRO de la
 * expresion, no con "\\n" en el texto: un "\\n" acaba convertido en salto real
 * dentro del literal JS al viajar por la API, y un literal JS no puede abarcar
 * varias lineas. Costo tres intentos en citas (§31).
 */
const CUERPO_RESPUESTA = `={
  "content": {{ JSON.stringify($json.ya_tiene_cita ? ["Ya tenía registrada esa misma reunión, así que no hemos creado una copia. Su reserva sigue en pie tal cual.","Si necesita cambiarla de fecha u hora, dígamelo y la reprogramamos."].join(String.fromCharCode(10)+String.fromCharCode(10)) : ["Ese horario acaba de completarse y ya no queda cupo disponible.","¿Le gustaría que revisemos otra hora para ese mismo día, u otra fecha?"].join(String.fromCharCode(10)+String.fromCharCode(10))) }},
  "message_type": "outgoing",
  "private": false
}`;

const run = async () => {
    if (!KEY) { console.error("Falta N8N_API_KEY"); process.exit(2); }
    const apply = process.argv.includes("--apply");
    mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);

    const wf = await api("GET", `/workflows/${WF_REUNIONES}`);
    const respaldo = path.join(backupDir, `reuniones_pre_gate_duplicado_${stamp}Z.json`);
    writeFileSync(respaldo, JSON.stringify(wf, null, 2), "utf8");
    console.log(`respaldo: ${path.relative(root, respaldo)}`);

    const nodo = (n) => wf.nodes.find((x) => x.name === n);
    const nodosAntes = wf.nodes.length;
    const yaTeniaRespuesta = Boolean(nodo(RESPUESTA));

    // --- Asertos que abortan ANTES del PUT ----------------------------------
    const aborta = (m) => { console.error(`ABORTA: ${m}`); process.exit(1); };

    const RETRIEVE = buscarRetrieve(wf);
    if (!RETRIEVE) aborta(`no hay exactamente UN nodo entrando a ${TRIAL}; el flujo cambio y hay que revisarlo a mano`);
    console.log(`  · el nodo previo al gate del trial es ${JSON.stringify(RETRIEVE)}`);
    for (const n of [GATE, IF_GATE, EVENTO, SAVE, "If6", "Variables", "EXTRACT_CONFIRMATION_TEMPLATE"]) {
        if (!nodo(n)) aborta(`no existe el nodo "${n}"`);
    }
    // Si el orden ya fuera el correcto, este script no tiene nada que hacer y
    // reaplicarlo a ciegas dejaria la cadena rota.
    const if6Sale = (wf.connections.If6?.main?.[0] ?? []).map((s) => s.node);
    if (!if6Sale.includes(EVENTO) && !if6Sale.includes(GATE)) {
        aborta(`If6 no sale ni a "${EVENTO}" ni a "${GATE}", sale a ${JSON.stringify(if6Sale)}; el flujo cambio y hay que revisarlo a mano`);
    }
    const saveSale = (wf.connections[SAVE]?.main?.[0] ?? []).map((s) => s.node);
    if (!saveSale.includes(GATE) && !saveSale.includes(RETRIEVE)) {
        aborta(`"${SAVE}" no sale ni al gate ni a "${RETRIEVE}", sale a ${JSON.stringify(saveSale)}`);
    }

    // --- Cambios -------------------------------------------------------------
    nodo(GATE).parameters.query = CONSULTA;

    const cond = nodo(IF_GATE).parameters.conditions;
    cond.combinator = "or"; // con AND, un hueco lleno de OTRO no dispararia la rama
    const tieneYaTiene = (cond.conditions ?? []).some((c) => String(c.leftValue ?? "").includes("ya_tiene_cita"));
    if (!tieneYaTiene) {
        cond.conditions.push({
            id: randomUUID(),
            leftValue: "={{ $json.ya_tiene_cita }}",
            rightValue: "",
            operator: { type: "boolean", operation: "true", singleValue: true },
        });
    }

    if (!nodo(RESPUESTA)) {
        const base = nodo(IF_GATE).position;
        wf.nodes.push({
            parameters: {
                method: "POST",
                url: "={{ $('Variables').first().json.url_chatwoot }}conversations/{{ $('Variables').first().json.conversation_id }}/messages",
                sendHeaders: true,
                headerParameters: { parameters: [{ name: "api_access_token", value: "={{ $('Variables').first().json.chatwoot_api_token }}" }] },
                sendBody: true,
                specifyBody: "json",
                jsonBody: CUERPO_RESPUESTA,
                options: {},
            },
            id: randomUUID(),
            name: RESPUESTA,
            type: "n8n-nodes-base.httpRequest",
            typeVersion: 4.2,
            position: [base[0] + 220, base[1] - 180],
        });
    }

    // Recableado. El gate solo lee $('Variables') y
    // $('EXTRACT_CONFIRMATION_TEMPLATE'), los dos aguas arriba de If6, asi que
    // adelantarlo no le quita ningun dato.
    wf.connections.If6 = { main: [[{ node: GATE, type: "main", index: 0 }]] };
    wf.connections[GATE] = { main: [[{ node: IF_GATE, type: "main", index: 0 }]] };
    wf.connections[IF_GATE] = {
        main: [
            [{ node: RESPUESTA, type: "main", index: 0 }],
            [{ node: EVENTO, type: "main", index: 0 }],
        ],
    };
    wf.connections[SAVE] = { main: [[{ node: RETRIEVE, type: "main", index: 0 }]] };

    console.log(`  · gate movido detras de If6 (antes iba detras de "${SAVE}")`);
    console.log(`  · consulta con ya_tiene_cita, combinator OR`);
    console.log(`  · + ${RESPUESTA} en la rama de ocupado`);

    if (!apply) { console.log("\n(dry-run: no se ha enviado nada)"); return; }

    await api("PUT", `/workflows/${WF_REUNIONES}`, {
        name: wf.name, nodes: wf.nodes, connections: wf.connections,
        settings: { executionOrder: "v1" },
    });

    // --- Verificacion contra lo que quedo de verdad --------------------------
    const after = await api("GET", `/workflows/${WF_REUNIONES}`);
    const conex = (n, i = 0) => (after.connections[n]?.main?.[i] ?? []).map((s) => s.node);
    const nAfter = (n) => after.nodes.find((x) => x.name === n);
    const alcanza = (desde, hasta, vistos = new Set()) => {
        if (desde === hasta) return true;
        if (vistos.has(desde)) return false;
        vistos.add(desde);
        return (after.connections[desde]?.main ?? []).flat().some((s) => alcanza(s.node, hasta, vistos));
    };

    const checks = [
        [after.nodes.length === nodosAntes + (yaTeniaRespuesta ? 0 : 1), `nodos ${nodosAntes} -> ${after.nodes.length}`],
        [after.active === true, "sigue activo"],
        [after.settings?.binaryMode === "separate", "binaryMode preservado"],
        [after.settings?.errorWorkflow === "lwvhKbhFCKEPXJth", "errorWorkflow preservado"],
        [conex("If6").includes(GATE), "If6 -> gate"],
        [conex(IF_GATE, 0).includes(RESPUESTA), "rama ocupado -> respuesta"],
        [conex(IF_GATE, 1).includes(EVENTO), "rama libre -> Create an event"],
        [conex(SAVE).includes(RETRIEVE), "save data1 -> retrieve values"],
        [/ya_tiene_cita/.test(nAfter(GATE).parameters.query ?? ""), "la consulta calcula ya_tiene_cita"],
        [/output\.appointment_date/.test(nAfter(GATE).parameters.query ?? ""), "lee el extractor en su forma anidada (.output)"],
        [!/sa\.agency/.test(nAfter(GATE).parameters.query ?? ""), "no filtra por sede, que reuniones no tiene"],
        [nAfter(IF_GATE).parameters.conditions.combinator === "or", "combinator OR"],
        [alcanza(GATE, EVENTO), "el gate va DELANTE del evento"],
        [!alcanza(EVENTO, GATE), "y el evento ya no va delante del gate"],
        // El insert tiene que seguir siendo alcanzable por la rama libre.
        [alcanza(EVENTO, "create new appointment"), "la rama libre sigue llegando al insert"],
    ];
    let ok = true;
    for (const [p, d] of checks) { console.log(`  ${p ? "OK " : "MAL"} ${d}`); if (!p) ok = false; }

    if (!ok) {
        console.error("\nverificacion FALLO. Restaurando desde el respaldo...");
        const previo = JSON.parse(readFileSync(respaldo, "utf8"));
        await api("PUT", `/workflows/${WF_REUNIONES}`, {
            name: previo.name, nodes: previo.nodes, connections: previo.connections,
            settings: { executionOrder: "v1" },
        });
        console.error("restaurado. Revisa el respaldo antes de reintentar.");
        process.exit(1);
    }
    console.log("\naplicado y verificado.");
};

run().catch((e) => { console.error(e.message); process.exit(1); });
