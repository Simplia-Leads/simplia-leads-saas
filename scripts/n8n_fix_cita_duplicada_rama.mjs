/**
 * D11 + D13 — la cita duplicada revienta, y la rama "ya existe" no lleva a nada.
 *
 *   node scripts/n8n_fix_cita_duplicada_rama.mjs --dry-run
 *   node scripts/n8n_fix_cita_duplicada_rama.mjs --apply
 *
 * DOS DEFECTOS ENLAZADOS, encontrados leyendo `public.n8n_error_logs` (9 de los
 * 15 errores registrados son este):
 *
 *   duplicate key value violates unique constraint "scheduled_appointments_activa_unica"
 *   nodo: create new appointment
 *
 * **D11.** El gate `Does that appointment already exist?` sólo cuenta ocupación
 * por fecha+hora+sede. NO mira si ESE CONTACTO ya tiene una cita activa, que es
 * justo lo que protege el índice único. Así que el duplicado pasa el gate, llega
 * al insert y revienta: alerta de soporte y ejecución en error.
 *
 * **D13.** El IF `That appointment already exists?` tiene la rama "sí existe"
 * **conectada a nada**. Cuando el cupo está lleno la conversación se corta en
 * silencio: el cliente no recibe ningún mensaje. Lleva así desde siempre y no lo
 * veía nadie porque la batería afirma el número de filas, no que se respondiera.
 *
 * Por qué NO basta con poner `onError` en el insert: el bot ya le dijo al
 * cliente "su cita ha sido agendada" ANTES de este punto (el extractor lee la
 * confirmación que el modelo acaba de emitir). Callar el error dejaría al cliente
 * creyendo que tiene una cita que no existe. Hay que responderle.
 *
 * ARREGLO
 *   1. El gate añade `ya_tiene_cita`: si el contacto ya tiene una cita activa,
 *      el IF se va por la rama "ya existe" y el insert no llega a ejecutarse.
 *   2. Esa rama deja de ser un callejón: se conecta a un nodo que responde por
 *      Chatwoot. El texto distingue los dos motivos —ya tenías cita, o el bloque
 *      está lleno— porque para el cliente no son lo mismo.
 *
 * Sólo toca CITAS: reuniones tiene su propio gate y su propio índice, y el error
 * registrado allí era otro (§ del JSON). Se hace uno y se mide antes de replicar.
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

const NODO_AVISO = "Answer cita duplicada";

/**
 * Subconsulta que añade `ya_tiene_cita` al gate.
 *
 * Misma clave que el índice único: contacto + proyecto + estado activo. Se
 * resuelve por `contact_id` de Chatwoot, que es lo que el índice usa y lo único
 * estable entre conversaciones del mismo cliente.
 */
const COLUMNA_YA_TIENE = `,
  -- D11. Replica EXACTA de la clave del indice unico
  -- scheduled_appointments_activa_unica (ver migracion 20260817060000):
  --   (bre_project_id, appointment_date, appointment_time,
  --    case when contact_id is not null then 'c:'||contact_id
  --         else 'v:'||conversation_id end)
  --   where status in ('scheduled','rescheduled')
  --
  -- Impide que la MISMA identidad reserve el MISMO hueco dos veces. Sin
  -- comprobarlo aqui, ese duplicado pasaba el gate de cupo, reventaba en el
  -- insert y disparaba una alerta de soporte.
  --
  -- Se compara contra 'v:' + conversation_id porque \`create new appointment\`
  -- escribe UNICAMENTE conversation_id: en produccion contact_id es siempre
  -- NULL. Dos versiones anteriores de esta condicion fallaron por no mirar eso
  -- — una cruzaba contact_id con el conversation_id de otra fila (y bloqueaba
  -- reservas legitimas), y la siguiente comparaba por contact_id, que al ser
  -- NULL no casaba nunca.
  (select count(*) > 0
     from public.scheduled_appointments sa2
    where sa2.bre_project_id = '{{ $("Variables").first().json.project_id }}'::uuid
      and sa2.status in ('scheduled', 'rescheduled')
      and sa2.appointment_date = nullif('{{ $("EXTRACT_CONFIRMATION_TEMPLATE").first().json.appointment_date }}', '')::date
      and sa2.appointment_time = nullif('{{ $("EXTRACT_CONFIRMATION_TEMPLATE").first().json.appointment_time }}', '')::time
      and (case when sa2.contact_id is not null
                then 'c:' || sa2.contact_id
                else 'v:' || sa2.conversation_id end)
          = 'v:' || nullif('{{ $("Variables").first().json.conversation_id }}', '')
  ) as ya_tiene_cita`;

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
    const backupPath = path.join(backupDir, `citas_pre_duplicada_${stamp}Z.json`);
    writeFileSync(backupPath, JSON.stringify(workflow, null, 2), "utf8");
    console.log(`backup: ${path.relative(root, backupPath)}`);

    const gate = workflow.nodes.find((n) => n.name === "Does that appointment already exist?");
    const ifNodo = workflow.nodes.find((n) => n.name === "That appointment already exists?");
    assert(gate, "no existe el gate de ocupación");
    assert(ifNodo, "no existe el IF de ocupación");
    assert(!workflow.nodes.some((n) => n.name === NODO_AVISO), "ya existe el nodo de aviso (¿aplicado?)");

    const cambios = [];

    // --- 1. El gate detecta el duplicado del propio contacto ----------------
    const consulta = gate.parameters.query || "";
    assert(!consulta.includes("ya_tiene_cita"), "el gate ya comprueba ya_tiene_cita");
    const ANCLA = /\bas\s+booked\b/;
    assert(ANCLA.test(consulta), "no se encontró la forma esperada de la consulta del gate");
    // Se añade al SELECT final, que es el que alimenta al IF.
    const ultimoSelect = consulta.lastIndexOf("select");
    assert(ultimoSelect > 0, "no se encontró el select final del gate");
    const finalSelect = consulta.slice(ultimoSelect);
    const conColumna = finalSelect.replace(/(\s*)(from\s)/i, `${COLUMNA_YA_TIENE}\n$2`);
    assert(conColumna !== finalSelect, "no se pudo insertar la columna en el select final");
    gate.parameters.query = consulta.slice(0, ultimoSelect) + conColumna;
    cambios.push("gate: + ya_tiene_cita (misma clave que el índice único)");

    // --- 2. El IF también entra por 'ya existe' si el contacto ya tiene cita -
    const condiciones = ifNodo.parameters?.conditions?.conditions;
    assert(Array.isArray(condiciones) && condiciones.length, "el IF no tiene condiciones");
    condiciones.push({
        id: randomUUID(),
        leftValue: "={{ $json.ya_tiene_cita }}",
        rightValue: "",
        operator: { type: "boolean", operation: "true", singleValue: true },
    });
    // `any`: cupo lleno O duplicado del contacto. Con `and` (el valor previo)
    // sólo entraría cuando se dieran las dos, que casi nunca es el caso.
    ifNodo.parameters.conditions.combinator = "or";
    cambios.push("IF: combinador 'or' + condición ya_tiene_cita");

    // --- 3. La rama muerta pasa a responder --------------------------------
    const salidaSi = workflow.connections[ifNodo.name]?.main?.[0] ?? [];
    assert(salidaSi.length === 0, `la rama "ya existe" ya está conectada a: ${salidaSi.map((s) => s.node).join(", ")}`);

    const referencia = workflow.nodes.find((n) => n.name === "Answer 5");
    assert(referencia, "no existe Answer 5 para clonar credenciales/estructura");

    // Los dos motivos NO son lo mismo para el cliente: en uno ya tiene su cita
    // (buena noticia, no hay que hacer nada) y en el otro se quedó sin cupo
    // (hay que ofrecerle alternativa). Un texto único para ambos confundiría.
    const contenido = [
        "{{ $json.ya_tiene_cita",
        "  ? 'Ya tenía registrada esa misma cita, así que no hemos creado una copia. Su reserva sigue en pie tal cual.\\n\\nSi necesita cambiarla de fecha u hora, dígamelo y la reprogramamos.'",
        "  : 'Ese horario acaba de completarse y ya no queda cupo disponible.\\n\\n¿Le gustaría que revisemos otra hora para ese mismo día, u otra fecha?' }}",
    ].join("\n");

    const aviso = {
        parameters: {
            method: "POST",
            url: "={{ $('Variables').first().json.url_chatwoot }}conversations/{{ $('Variables').first().json.conversation_id }}/messages",
            sendHeaders: true,
            headerParameters: {
                parameters: [{ name: "api_access_token", value: "={{ $('Variables').first().json.chatwoot_api_token }}" }],
            },
            sendBody: true,
            specifyBody: "json",
            // El texto va por JSON.stringify por la misma razón que §D12: lleva
            // saltos de línea y apóstrofes.
            jsonBody: `={\n  "content": {{ JSON.stringify(\n${contenido}\n) }},\n  "message_type": "outgoing",\n  "private": false\n}`,
            options: {},
        },
        id: randomUUID(),
        name: NODO_AVISO,
        type: "n8n-nodes-base.httpRequest",
        typeVersion: 4.2,
        position: [ifNodo.position[0] + 200, ifNodo.position[1] + 200],
    };
    workflow.nodes.push(aviso);
    workflow.connections[ifNodo.name].main[0] = [{ node: NODO_AVISO, type: "main", index: 0 }];
    cambios.push(`+ ${NODO_AVISO}: la rama "ya existe" deja de ser un callejón`);

    for (const c of cambios) console.log(`  · ${c}`);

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
    const gateDespues = after.nodes.find((n) => n.name === "Does that appointment already exist?");
    const ifDespues = after.nodes.find((n) => n.name === "That appointment already exists?");
    const ramaSi = (after.connections[ifNodo.name]?.main?.[0] ?? []).map((s) => s.node);

    const checks = [
        [after.nodes.length === workflow.nodes.length, `nodos ${after.nodes.length}`],
        [after.active === true, "sigue activo"],
        [after.settings?.binaryMode === "separate", "binaryMode preservado"],
        [after.settings?.errorWorkflow === "lwvhKbhFCKEPXJth", "errorWorkflow preservado"],
        [(gateDespues.parameters.query || "").includes("ya_tiene_cita"), "el gate detecta el duplicado del contacto"],
        [ifDespues.parameters?.conditions?.combinator === "or", "el IF entra por cualquiera de los dos motivos"],
        [ramaSi.includes(NODO_AVISO), "la rama 'ya existe' responde al cliente"],
        [Boolean(after.nodes.find((n) => n.name === NODO_AVISO)), "el nodo de aviso existe"],
    ];
    let ok = true;
    for (const [passed, d] of checks) {
        console.log(`  ${passed ? "OK " : "MAL"} ${d}`);
        if (!passed) ok = false;
    }
    if (!ok) {
        console.error("\n  La verificación FALLÓ. Restaura desde el backup.");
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
