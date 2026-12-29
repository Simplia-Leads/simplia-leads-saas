// Sede y horario de la sede en citas (2026-12-21, decisión del dueño).
//
// QUÉ FALTABA. La sede de una cita salía del prompt y su horario era el de «Reglas de tiempo» (lunes a viernes de 9 a
// 17, que en citas el negocio ni ve). Ahora la sede es la respuesta que el cliente eligió en «Qué preguntar antes»:
// qualification-runtime-api manda `location` (nombre, dirección, horario) y `durationMinutes`, y además contesta sin
// modelo «¿dónde están?» y una hora en que esa sede no atiende (`action: location_info`).
//
// OCHO NODOS, ninguna sticky note:
//   QUALIFICATION_RUNTIME_ADVANCE     `location_info` se responde directo; manda `lastAssistant` (de ahí sale el día si solo dan la hora).
//   QUALIFICATION_DIRECT_REPLY        redacta `location_info`; una respuesta de varias líneas (una sede) va separada por una línea en blanco.
//   BOT_BUILD_REQUEST                 una línea en las instrucciones del turno con la sede elegida.
//   BOT_PARSE_RESPONSE                la confirmación lleva el nombre de esa sede y no confirma fuera de su horario.
//   QUALIFICATION_PREPAY_GATE y QUALIFICATION_FINAL_BOOKING_GATE
//                                     mandan el día y la hora de la confirmación: el runtime rechaza lo que quede fuera.
//   QUALIFICATION_BOOKING_BLOCKED     si el runtime dice por qué, se lo dice al cliente.
//   RESPONSE_CHUNKER_FINAL (citas)    los datos de una sede llegan enteros, una sede no se parte en dos mensajes.
//
// Sin `location` ni respuestas de varias líneas, cada nodo produce byte a byte lo de antes: un negocio sin sedes en sus
// preguntas no cambia. ORDEN AL PUBLICAR: primero este parche y después qualification-runtime-api; al revés, n8n
// recibiría `location_info` y lo mandaría al modelo.
//
// Idempotente: si la marca ya está en un nodo, ese nodo no cambia. Sin `--apply` el despliegue es un ensayo.
//
// Uso: node scripts/n8n_sede_y_horario_2026-12-21.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_sede_y_horario_2026-12-21.mjs --env=pruebas [--apply]
//      Producción, solo con «a producción»: --env=produccion --confirmar-produccion --apply (rama main).
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

export const MARK = "SEDE_Y_HORARIO_2026_12_21";

const nodeOf = (workflow, name) => {
    const node = workflow.nodes.find((candidate) => candidate.name === name);
    assert(node, `${name} no encontrado`);
    return node;
};

/** Reemplazos exactos en el código de un nodo; si una pieza cambió en vivo, se detiene. */
const patchCode = (workflow, name, replacements) => {
    const node = nodeOf(workflow, name);
    let code = String(node.parameters.jsCode || "");
    if (code.includes(MARK)) return;
    for (const [from, to, times = 1] of replacements) {
        assert.equal(code.split(from).length - 1, times, `${name}: esperaba ${times} vez/veces «${from.slice(0, 70)}»`);
        code = code.split(from).join(to);
    }
    assert(code.includes(MARK), `${name}: falta la marca`);
    node.parameters.jsCode = code;
};

const LOCATION_INFO_BRANCH = `} else if (r.action === 'location_info') {
  // ${MARK}: datos y horario de las sedes, redactados por el runtime; aquí solo se arma el mensaje.
  output = [r.firstContact === true && !greet ? firstOpening : '', greet, lopdLine, String(r.text || '').trim(),
    r.question?.text ? qText + (qOptions.length ? optionGap + qOptions.map((label) => '• ' + label).join(optionGap) : '') : '',
    !r.question?.text ? (r.prompt || r.field?.question || '') : '', r.offerContact || ''].filter(Boolean).join('\\n\\n');
`;

const BRANCH_LINE = `// ${MARK}: la sede la eligió el cliente en las preguntas, no el modelo.
const branchLine = runtime.stage === 'enforce' && runtime.location && runtime.location.name
  ? 'LA SEDE DE LA CITA YA ESTÁ ELEGIDA: ' + runtime.location.name + (runtime.location.address ? ' (' + runtime.location.address + ')' : '')
    + '. No le preguntes en qué sede, agencia o lugar la quiere ni ofrezcas otra; en la confirmación escribe ese nombre tal cual. Los horarios libres de este turno ya respetan el horario de esa sede.'
  : '';
`;

const BRANCH_GUARD = `// ${MARK}: la cita es en la sede que el cliente eligió y dentro de su horario, aunque el modelo escriba otra cosa.
try {
  const branch = runtime && runtime.location && runtime.location.name ? runtime.location : null;
  const branchMatch = branch ? String(output).match(/(Le esperamos el ([^\\n\\\\]+?) a las? (\\d{1,2}):(\\d{2})[^\\n\\\\]*?) en (?:(?:la|las|el|los) )?([^\\n\\\\]+?)\\.?[ \\t]*(?=\\n|\\\\n|$)/i) : null;
  if (branchMatch && /ha sido agendad[ao]/i.test(String(output))) {
    const bFold = (value) => String(value ?? '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ').replace(/\\b(?:sedes?|agencias?|sucursal(?:es)?|oficinas?|local|locales|centro)\\b/g, ' ').replace(/\\s+/g, ' ').trim();
    // El lector de la confirmación corta el nombre en el primer punto.
    const bName = String(branch.name).replace(/^\\s*sede\\s+/i, '').replace(/\\./g, '').replace(/\\s+/g, ' ').trim();
    const bSaid = bFold(branchMatch[5]);
    const bSame = bSaid === bFold(branch.name) || (bSaid && bFold(branch.name).endsWith(' ' + bSaid));
    // Al mover una cita ya hecha (stage off) el cliente puede haber pedido otra sede: ahí no se corrige el nombre.
    if (runtime.stage === 'enforce') output = String(output).replace(branchMatch[0], () => branchMatch[1] + ' en la sede ' + bName + '.');
    if (runtime.stage === 'enforce' || bSame) {
      const bMonths = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
      const bDateText = String(branchMatch[2]).normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase();
      const bIso = bDateText.match(/(\\d{4})-(\\d{2})-(\\d{2})/);
      const bSlash = bDateText.match(/(\\d{1,2})[/-](\\d{1,2})[/-](\\d{4})/);
      const bWords = bDateText.match(/(\\d{1,2}) de ([a-z]+)(?: (?:de|del))? (\\d{4})/);
      const bParts = bIso ? [bIso[1], bIso[2], bIso[3]] : bSlash ? [bSlash[3], bSlash[2], bSlash[1]]
        : bWords && bMonths.includes(bWords[2]) ? [bWords[3], bMonths.indexOf(bWords[2]) + 1, bWords[1]] : null;
      const bMinutes = (value) => { const m = String(value ?? '').match(/^(\\d{1,2}):(\\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
      if (bParts) {
        const bDay = new Date(Date.UTC(Number(bParts[0]), Number(bParts[1]) - 1, Number(bParts[2]), 12)).getUTCDay();
        const bKeys = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
        const bShown = ['domingos', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados'];
        const bHours = (Array.isArray(branch.weeklyHours) ? branch.weeklyHours : []).find((entry) => entry && entry.day === bKeys[bDay] && entry.enabled);
        const bOpen = bHours ? bMinutes(bHours.startTime) : null;
        const bClose = bHours ? bMinutes(bHours.endTime) : null;
        const bStart = Number(branchMatch[3]) * 60 + Number(branchMatch[4]);
        const bLength = Math.max(5, Number(runtime.durationMinutes) || 30);
        const bClosed = bOpen === null || bClose === null || bOpen >= bClose;
        if (bClosed || bStart < bOpen || bStart + bLength > bClose) {
          const bDate = [bParts[0], String(bParts[1]).padStart(2, '0'), String(bParts[2]).padStart(2, '0')].join('-');
          const bList = runtime.freeSlots && runtime.freeSlots.window && Array.isArray(runtime.freeSlots.window.list) ? runtime.freeSlots.window.list
            : runtime.freeSlots && Array.isArray(runtime.freeSlots.days) ? runtime.freeSlots.days : [];
          const bFree = bList.filter((day) => (day.slots || []).length)
            .sort((a, b) => Math.abs(Date.parse(a.date) - Date.parse(bDate)) - Math.abs(Date.parse(b.date) - Date.parse(bDate)))
            .slice(0, 2).sort((a, b) => String(a.date).localeCompare(String(b.date)))
            .map((day) => '- ' + day.label + ': ' + day.slots.slice(0, 6).join(', ')).join('\\n');
          output = (bClosed ? 'Los ' + bShown[bDay] + ' no atendemos en ' + String(branch.name).trim() + '.'
            : 'Los ' + bShown[bDay] + ' atendemos en ' + String(branch.name).trim() + ' de ' + bHours.startTime + ' a ' + bHours.endTime + ', así que a esa hora no puedo agendar su cita.')
            + (bFree ? ' Estos son los horarios libres más cercanos:\\n' + bFree + '\\n\\n¿Cuál le queda mejor?' : ' ¿Qué otro día y hora le quedan bien?');
        }
      }
    }
  }
} catch (e) { /* ante cualquier duda se deja la respuesta tal cual: QUALIFICATION_FINAL_BOOKING_GATE vuelve a comprobarlo */ }
`;

const CHUNKER_EXTRACT = `// ${MARK}: lo que redactó el runtime con los datos de una sede (varias líneas) llega entero y tal cual: ni emojis
// añadidos, ni líneas reordenadas, ni una sede partida en dos mensajes. Sin nada de eso, todo sigue como siempre.
let branchTail = [];
try {
  const branchRuntime = $('QUALIFICATION_RUNTIME_ADVANCE').first().json || {};
  const branchBlocks = ((branchRuntime.question || {}).options || []).map((label) => cleanBlock(label))
    .filter((label) => label.includes("\\n")).map((label) => "• " + label.charAt(0).toUpperCase() + label.slice(1))
    .concat(branchRuntime.action === 'location_info'
      ? cleanBlock(branchRuntime.text).split(/\\n\\n+/).filter((block) => block.includes("\\n")) : []);
  const branchStarts = branchBlocks.map((block) => text.indexOf(block)).filter((at) => at >= 0);
  if (branchStarts.length) {
    const branchFrom = Math.min(...branchStarts);
    branchTail = text.slice(branchFrom).split(/\\n\\n+/).map(cleanBlock).filter(Boolean);
    text = text.slice(0, branchFrom).trim();
  }
} catch (e) { branchTail = []; }

// Add smart line breaks when bullets/questions come inline`;

const CHUNKER_PACK = `
if (branchTail.length) {
  const branchHead = Array.from({ length: MAX_PARTS }, (_, idx) => out[\`part_\${idx + 1}\`]).filter(Boolean);
  const branchClean = (piece) => sanitize(emojiMode === 'none' ? tidy(piece.replace(emojiPattern, ''))
    : emojiMode === 'commercial_only' ? tidy(piece.replace(EMOJI_RE, (match) => (businessEmojis.has(match) ? match : ''))) : piece);
  // La pregunta («¿En cuál de estas sedes…?») viaja con sus opciones.
  const branchPieces = branchHead.slice(-1).concat(branchTail.map(branchClean).filter(Boolean));
  const branchBefore = branchHead.slice(0, -1);
  let branchPacked = [];
  for (let limit = 900; ; limit += 300) {
    branchPacked = [];
    for (const piece of branchPieces) {
      const last = branchPacked.length - 1;
      if (last >= 0 && branchPacked[last].length + piece.length + 4 <= limit) branchPacked[last] += '\\\\n\\\\n' + piece;
      else branchPacked.push(piece);
    }
    if (branchBefore.length + branchPacked.length <= MAX_PARTS) break;
  }
  branchBefore.concat(branchPacked).concat(Array(MAX_PARTS).fill('')).slice(0, MAX_PARTS)
    .forEach((part, idx) => { out[\`part_\${idx + 1}\`] = part; });
}

return [{ json: out }];`;

export const patchWorkflow = (workflow) => {
    patchCode(workflow, "QUALIFICATION_RUNTIME_ADVANCE", [
        ["'postponed', 'no_booking_to_manage'];", `'postponed', 'no_booking_to_manage', 'location_info']; // ${MARK}`],
        ["    firstContact: !priorAssistant }),", "    lastAssistant: String(priorAssistant?.data?.content || priorAssistant?.content || '').slice(-2000),\n    firstContact: !priorAssistant }),"],
    ]);

    patchCode(workflow, "QUALIFICATION_DIRECT_REPLY", [
        ["const qOptions = (q.options || []).map(polishOption);", `const qOptions = (q.options || []).map(polishOption);\n// ${MARK}: una respuesta de varias líneas (una sede con su dirección y horario) se separa de la siguiente.\nconst optionGap = qOptions.some((label) => label.includes('\\n')) ? '\\n\\n' : '\\n';`],
        ["    + qOptions.map((label) => '\\n• ' + label).join('');", "    + qOptions.map((label) => optionGap + '• ' + label).join('');"],
        ["qText + qOptions.map((label) => '\\n• ' + label).join('')\n", "qText + qOptions.map((label) => optionGap + '• ' + label).join('')\n"],
        ["qText, qOptions.map((label) => '• ' + label).join('\\n')]", "qText, qOptions.map((label) => '• ' + label).join(optionGap)]"],
        ["prefix, qText, options.join('\\n')]", "prefix, qText, options.join(optionGap)]"],
        ["} else if (r.action === 'disqualified') {", `${LOCATION_INFO_BRANCH}} else if (r.action === 'disqualified') {`],
    ]);

    patchCode(workflow, "BOT_BUILD_REQUEST", [
        ["// FREE_SLOTS_2026_10_14: horarios libres reales calculados por el runtime.", `${BRANCH_LINE}// FREE_SLOTS_2026_10_14: horarios libres reales calculados por el runtime.`],
        ["  qualifiedLine,\n  freeSlotsLine,", "  qualifiedLine,\n  branchLine,\n  freeSlotsLine,"],
    ]);

    patchCode(workflow, "BOT_PARSE_RESPONSE", [
        ["      + (runtime.question.options || []).map(function (label) { return '\\n• ' + polishOption(label); }).join('');",
            `      // ${MARK}: una sede trae varias líneas y va separada de la siguiente.\n      + (runtime.question.options || []).map(function (label) {\n        return ((runtime.question.options || []).some(function (item) { return String(item).trim().includes('\\n'); }) ? '\\n\\n• ' : '\\n• ') + polishOption(label);\n      }).join('');`],
        ["// SLOT_FULL_GUARD_2026_10_28:", `${BRANCH_GUARD}// SLOT_FULL_GUARD_2026_10_28:`],
    ]);

    // Con un pago pendiente la cita se reserva sin pasar por la barrera final: la de antes del pago comprueba lo mismo.
    // Reuniones no tiene cobros antes de reservar, así que tampoco esa barrera.
    for (const gate of ["QUALIFICATION_PREPAY_GATE", "QUALIFICATION_FINAL_BOOKING_GATE"]
        .filter((name) => name !== "QUALIFICATION_PREPAY_GATE" || workflow.nodes.some((node) => node.name === name))) patchCode(workflow, gate, [
        ["const raw = await this.helpers.httpRequest(", `// ${MARK}: el runtime rechaza una hora fuera del horario de la sede elegida.\nlet confirmed = {};\ntry { const read = $('EXTRACT_CONFIRMATION_TEMPLATE').first().json || {}; confirmed = read.output && typeof read.output === 'object' ? read.output : read; } catch (_) { confirmed = {}; }\nconst raw = await this.helpers.httpRequest(`],
        ["conversationId: String(v.conversation_id), requestId }) });", "conversationId: String(v.conversation_id), requestId,\n    appointmentDate: String(confirmed.appointment_date || '').slice(0, 10), appointmentTime: String(confirmed.appointment_time || '').slice(0, 5) }) });"],
    ]);

    const blocked = nodeOf(workflow, "QUALIFICATION_BOOKING_BLOCKED");
    const body = String(blocked.parameters.jsonBody || "");
    if (!body.includes("$json.message ||")) {
        const from = "JSON.stringify('Antes de reservar,";
        const to = "'. Puedo ayudarte con eso ahora.')";
        assert.equal(body.split(from).length, 2, "QUALIFICATION_BOOKING_BLOCKED: cambió el mensaje");
        assert.equal(body.split(to).length, 2, "QUALIFICATION_BOOKING_BLOCKED: cambió el final del mensaje");
        blocked.parameters.jsonBody = body.replace(from, () => "JSON.stringify($json.message || ('Antes de reservar,").replace(to, () => "'. Puedo ayudarte con eso ahora.'))");
    }

    // Solo citas tiene sedes: el troceador de reuniones es otro código y no cambia.
    if (String(nodeOf(workflow, "RESPONSE_CHUNKER_FINAL").parameters.jsCode).includes("RESPONSE_CHUNKER_FINAL_SMART")) {
        patchCode(workflow, "RESPONSE_CHUNKER_FINAL", [
            ["// Add smart line breaks when bullets/questions come inline", CHUNKER_EXTRACT],
            ["if (!text) {\n  return [{ json: emptyOutput() }];", "if (!text && !branchTail.length) {\n  return [{ json: emptyOutput() }];"],
            ["if (!usefulBlocks.length) {", "if (!usefulBlocks.length && !branchTail.length) {"],
            ["\n\nreturn [{ json: out }];", `\n${CHUNKER_PACK}`],
        ]);
    }
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_sede_y_horario_2026-12-21.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado`);
    }
}
