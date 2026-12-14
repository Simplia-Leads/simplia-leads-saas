// Una sola etiqueta por conversación (citas y reuniones, 2026-12-08). docs/operacion/BANDEJAS_Y_APROBACIONES.md,
// N8N_WORKFLOW.md §83.
//
// Antes, n8n armaba la lista de etiquetas con las que traía el webhook y escribía ~90 s después:
//   - sumaba «interesado» a cita_agendada y a tiene_dudas (73 conversaciones con dos etiquetas el 2026-12-07);
//   - podía pisar lo que una persona acababa de cambiar en la app.
// Ahora los siete nodos que escriben etiquetas mandan QUÉ pasó (una intención) a qualification-runtime-api
// (`apply_bot_labels`), que decide con las etiquetas y `en_historial` VIVOS (_shared/label-policy.ts):
//   - PIPELINE_STAGE_MATCHER emite `label_intent` (y ya no `labels_override`). Una derivación solo cuenta en el
//     turno en que el motor deriva (`action === 'handoff'`): después la solicitud sigue en «handoff» mientras el
//     asistente responde, y esos turnos no devuelven a la bandeja un lead que un administrador mandó al Listado.
//   - label lead → la intención del turno.
//   - label "Cita Agendada"1, label "CITA AGENDADA", label "CITA AGENDADA" prueba → { kind: 'booked' }.
//   - label 'solicita_informacion' (cancelar, antes CANCEL_KEEPS_INTERESADO) → { kind: 'cancelled' }.
//   - Label "desinteesado" y Label "desinteesado"1 → turno solicita_informacion (sin etiqueta queda esa; con
//     una más alta, la escalera la conserva). Antes reescribían las etiquetas del webhook tal cual.
//
// Como todo parche, se escribe contra la forma de producción (n8n/workflows/*.json): la URL de la función sale de
// .env.production y la variante de pruebas la traduce (scripts/n8n/environment-variant.mjs).
//
// Uso: node scripts/n8n_one_label_2026-12-08.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_one_label_2026-12-08.mjs --env=pruebas [--apply]
//      Producción, solo con «a producción»: --env=produccion --confirmar-produccion --apply (rama main).
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { readProductionReference } from "./lib/build-environment.mjs";
import { REPO_ROOT } from "./lib/environment.mjs";

export const MARK = "ONE_LABEL_2026_12_08";
export const RUNTIME_URL = `https://${readProductionReference(REPO_ROOT).supabaseHost}/functions/v1/qualification-runtime-api`;

// Desde el comentario de la regla vieja (describía labels_override) hasta el final del nodo.
const MATCHER_FROM = "// ---- Etiquetas coherentes para TODOS los negocios (2026-10-13/14) ----------";
const MATCHER_RUNTIME = `let runtime = {};
try { runtime = $('QUALIFICATION_RUNTIME_ADVANCE').first().json || {}; } catch (e) { runtime = {}; }
const enforce = runtime.stage === 'enforce';`;

export const MATCHER_TAIL = `${MATCHER_RUNTIME}

// ${MARK}: una sola etiqueta por conversación (docs/operacion/BANDEJAS_Y_APROBACIONES.md). Este nodo ya no arma
// la lista de etiquetas: dice QUÉ pasó en el turno (label_intent) y qualification-runtime-api (apply_bot_labels)
// decide la etiqueta con las etiquetas y en_historial VIVOS (_shared/label-policy.ts), así que no pisa lo que una
// persona cambió mientras el asistente esperaba. pipeline_stage sigue siendo la etapa del turno: la leen
// n8n_chat_histories (seguimiento automático), have doubts?, TEAM_HANDOFF_GUARD y la auditoría.
const LADDER = ['bienvenida', 'solicita_informacion', 'desinteresado', 'interesado'];
const REASONS = ['human_request', 'model_promised', 'configured_option', 'no_match'];
let current = [];
try {
  const labels = $('Webhook').first().json.body?.conversation?.labels;
  current = Array.isArray(labels) ? labels.map(String) : [];
} catch (e) { current = []; }

const action = String(runtime.action || '');
const status = String(runtime.status || '');
const handoffReason = REASONS.includes(runtime.handoffReason) ? runtime.handoffReason : null;
// Lo pidió el cliente → tiene_dudas; lo decidió el árbol del negocio → gestion_humana.
const handoffLabel = (reason) => (reason === 'configured_option' || reason === 'no_match') ? 'gestion_humana' : 'tiene_dudas';
let runtimeIntent = { kind: 'turn', stage: 'solicita_informacion' };
// Solo el turno en que el motor deriva. Después la solicitud sigue en «handoff» mientras el asistente responde,
// y un administrador pudo mandar el lead al Listado: esos turnos no lo devuelven a la bandeja.
if (action === 'handoff') runtimeIntent = { kind: 'handoff', reason: handoffReason };
else if (status === 'handoff' || action === 'handoff_pending') runtimeIntent = { kind: 'ensure' };
// CONVERSATION_MAP_2026_11_05: el cliente dijo que no le interesa. Si vuelve y califica, la etiqueta avanza como siempre.
else if (status === 'disqualified' || action === 'disqualified' || action === 'declined_interest') runtimeIntent = { kind: 'turn', stage: 'desinteresado' };
else if (['welcome', 'welcome_field', 'welcome_repeat', 'welcome_answer'].includes(action)) runtimeIntent = { kind: 'turn', stage: 'bienvenida' };
// HANDOFF_AFTER_DATA_2026_11_18: pide los datos antes de pasar al equipo; deriva cuando estén completos.
else if (runtime.handoffAfterData === true) runtimeIntent = { kind: 'turn', stage: 'solicita_informacion' };
else if (action === 'ready_to_book' || status === 'qualified' || status === 'bypass') runtimeIntent = { kind: 'turn', stage: 'interesado' };

const stageOf = (intent) => intent.kind === 'turn' ? intent.stage
  : intent.kind === 'handoff' ? handoffLabel(intent.reason)
  : (current.includes('gestion_humana') ? 'gestion_humana' : 'tiene_dudas');

return matched.map((item) => {
  const matcherStage = item.json && item.json.pipeline_stage;
  // Nunca "cita_agendada" en un turno: "¿coordinamos una reunión?" la activaba sin reserva. Esa etiqueta solo la
  // ponen los nodos que corren DESPUÉS de una reserva real.
  const intent = enforce ? runtimeIntent
    : ['welcome', 'welcome_answer'].includes(action) ? { kind: 'turn', stage: 'bienvenida' }
    : matcherStage === 'tiene_dudas' ? { kind: 'handoff', reason: 'human_request' }
    : { kind: 'turn', stage: LADDER.includes(matcherStage) ? matcherStage : (matcherStage === 'cita_agendada' ? 'interesado' : 'solicita_informacion') };
  return { ...item, json: { ...item.json, pipeline_stage: stageOf(intent), matcher_stage: matcherStage || null,
    runtime_override: enforce, label_intent: intent } };
});`;

/** El cuerpo de cada nodo de etiqueta: la intención va a apply_bot_labels, nunca una lista. */
export const labelRequestParameters = (intentExpression) => ({
    method: "POST",
    url: RUNTIME_URL,
    sendHeaders: true,
    headerParameters: { parameters: [{ name: "x-bot-runtime-secret", value: "={{ $('Variables').first().json.bot_runtime_secret }}" }] },
    sendBody: true,
    specifyBody: "json",
    jsonBody: `={{ /* ${MARK} */ JSON.stringify({ action: 'apply_bot_labels', organizationId: $('Variables').first().json.organization_id, projectId: $('Variables').first().json.project_id, conversationId: String($('Variables').first().json.conversation_id), intent: ${intentExpression} }) }}`,
    options: {},
});

export const LABEL_NODES = {
    "label lead": "($json.label_intent || { kind: 'ensure' })",
    'Label "desinteesado"': "{ kind: 'turn', stage: 'solicita_informacion' }",
    'Label "desinteesado"1': "{ kind: 'turn', stage: 'solicita_informacion' }",
    'label "Cita Agendada"1': "{ kind: 'booked' }",
    'label "CITA AGENDADA"': "{ kind: 'booked' }",
    'label "CITA AGENDADA" prueba': "{ kind: 'booked' }",
    "label 'solicita_informacion'": "{ kind: 'cancelled' }",
};

export const patchWorkflow = (workflow) => {
    const node = (name) => workflow.nodes.find((item) => item.name === name);
    const matcher = node("PIPELINE_STAGE_MATCHER");
    assert(matcher, "PIPELINE_STAGE_MATCHER no encontrado");
    if (matcher.parameters.jsCode.includes(MARK)) return workflow;
    const code = matcher.parameters.jsCode;
    const cut = code.indexOf(MATCHER_FROM);
    assert(cut > 0 && code.split(MATCHER_FROM).length === 2, "PIPELINE_STAGE_MATCHER: texto inesperado");
    assert(code.slice(cut).includes(MATCHER_RUNTIME), "PIPELINE_STAGE_MATCHER: cambió la lectura del motor");
    assert(code.slice(cut).includes("const RANK = { bienvenida: 1, solicita_informacion: 2, desinteresado: 2, interesado: 3, tiene_dudas: 4, cita_agendada: 5 };"),
        "PIPELINE_STAGE_MATCHER: cambió la escalera vieja");
    matcher.parameters.jsCode = code.slice(0, cut) + MATCHER_TAIL;

    for (const [name, intent] of Object.entries(LABEL_NODES)) {
        const target = node(name);
        assert(target, `${name} no encontrado`);
        assert.equal(target.type, "n8n-nodes-base.httpRequest", `${name}: no es una petición HTTP`);
        assert(String(target.parameters.url || "").endsWith("/labels"), `${name}: ya no escribe en /labels`);
        target.parameters = labelRequestParameters(intent);
    }
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_one_label_2026-12-08.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado`);
    }
}
