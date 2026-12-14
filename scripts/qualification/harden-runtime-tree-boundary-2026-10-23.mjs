// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-10-23). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Makes the qualification runtime the only owner of the configured filter tree.
// The conversational model keeps the rest of the published business prompt, but
// cannot preview/rephrase questions or options before the runtime emits them.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const replaceOnce = (source, from, to, label) => {
  const count = source.split(from).length - 1;
  assert.equal(count, 1, `${label}: expected one match, found ${count}`);
  return source.replace(from, to);
};

const targets = ['citas', 'reuniones'];
for (const target of targets) {
  const file = `n8n/workflows/${target}.json`;
  const workflow = JSON.parse(readFileSync(file, 'utf8'));
  const buildNode = workflow.nodes.find((node) => node.name === 'BOT_BUILD_REQUEST');
  const parseNode = workflow.nodes.find((node) => node.name === 'BOT_PARSE_RESPONSE');
  const advanceNode = workflow.nodes.find((node) => node.name === 'QUALIFICATION_RUNTIME_ADVANCE');
  assert(buildNode && parseNode && advanceNode, `${target}: required nodes missing`);

  let build = buildNode.parameters.jsCode;
  build = replaceOnce(build,
    `if (!compiledPrompt) {
  throw new Error('BOT_BUILD_REQUEST: RENDER_PROMPT_FROM_DB no entregó compiled_prompt.');
}
`,
    `if (!compiledPrompt) {
  throw new Error('BOT_BUILD_REQUEST: RENDER_PROMPT_FROM_DB no entregó compiled_prompt.');
}

// RUNTIME_TREE_BOUNDARY_2026_10_23: el árbol publicado sigue intacto en BRE,
// pero durante enforce solo el runtime puede verlo, preguntarlo y recorrerlo.
// Se elimina del contexto conversacional para que el modelo no adelante ni
// reformule opciones antes de que el runtime presente la pregunta exacta.
const runtime = nodeJson('QUALIFICATION_RUNTIME_ADVANCE');
function withoutRuntimeOwnedTree(prompt) {
  const source = String(prompt || '');
  const startMarker = 'PREGUNTAS FILTRO (ÁRBOL DE CALIFICACIÓN)';
  const start = source.indexOf(startMarker);
  if (start < 0) return source;
  const suffix = source.slice(start);
  const endMarkers = [
    '\\nPROTECCIÓN DE DATOS PERSONALES\\n',
    '\\nREGLA CRÍTICA SOBRE FILTROS NO BLOQUEANTES\\n',
  ];
  const relativeEnds = endMarkers.map((marker) => suffix.indexOf(marker)).filter((index) => index > 0);
  if (!relativeEnds.length) return source;
  const end = start + Math.min(...relativeEnds);
  return (source.slice(0, start) + source.slice(end)).replace(/\\n{3,}/g, '\\n\\n').trim();
}
const modelPrompt = runtime.stage === 'enforce'
  ? withoutRuntimeOwnedTree(compiledPrompt)
  : String(compiledPrompt);
`, `${target}: add runtime tree boundary`);

  build = replaceOnce(build, "  ? String(compiledPrompt) + '\\n\\nCATALOGO_RELEVANTE\\n' +",
    "  ? modelPrompt + '\\n\\nCATALOGO_RELEVANTE\\n' +", `${target}: catalog model prompt`);
  build = replaceOnce(build, '    catalogoRelevante\n  : String(compiledPrompt);',
    '    catalogoRelevante\n  : modelPrompt;', `${target}: base model prompt`);
  build = replaceOnce(build, "const runtime = nodeJson('QUALIFICATION_RUNTIME_ADVANCE');\nconst runtimeReminder =",
    'const runtimeReminder =', `${target}: remove late runtime declaration`);
  build = replaceOnce(build,
    "  ? '\\n\\nEn esta respuesta contesta solo la duda factual. No inicies preguntas filtro ni solicites datos personales.' : '';",
    "  ? '\\n\\nResponde únicamente la duda o información solicitada. No hagas preguntas, no enumeres alternativas, no sugieras categorías y no solicites datos personales: el runtime decidirá cuándo mostrar la siguiente pregunta configurada.' : '';",
    `${target}: factual boundary`);
  build = replaceOnce(build,
    "const ctaLine = runtime.reason !== 'booked' && runtime.status !== 'handoff' && !runtime.question && !runtime.field\n  && (runtime.action === 'disabled' || (runtime.stage === 'enforce' && runtime.action === 'answer_catalog'))",
    "const ctaLine = runtime.reason !== 'booked' && runtime.status !== 'handoff' && !runtime.question && !runtime.field\n  && runtime.action === 'disabled'",
    `${target}: no model CTA before root`);
  build = replaceOnce(build,
    `const virtualLine = `,
    `const runtimeTreeBoundary = runtime.stage === 'enforce'
  ? 'El runtime es el dueño exclusivo de las preguntas filtro. Nunca adelantes, enumeres, reformules ni infieras preguntas u opciones del árbol. Responde solo con información real del negocio. Si el runtime no adjunta una pregunta pendiente, no termines con una pregunta ni propongas alternativas: el sistema decidirá el siguiente paso.'
  : '';
const virtualLine = `,
    `${target}: runtime boundary instruction`);
  build = replaceOnce(build, 'const stableSystem = String(compiledPrompt) + identityRule;',
    'const stableSystem = modelPrompt + identityRule;', `${target}: stable model prompt`);
  build = replaceOnce(build, '  systemContent.slice(String(compiledPrompt).length).trim(),',
    '  systemContent.slice(modelPrompt.length).trim(),', `${target}: model prompt slice`);
  build = replaceOnce(build,
    '  (runtimeReminder + noSlots + directFactInstruction + fieldReminder + welcomeInstruction).trim(),\n  knownFieldsLine,',
    '  (runtimeReminder + noSlots + directFactInstruction + fieldReminder + welcomeInstruction).trim(),\n  runtimeTreeBoundary,\n  knownFieldsLine,',
    `${target}: add runtime boundary to turn context`);
  assert(!build.includes("const stableSystem = String(compiledPrompt)"), `${target}: raw prompt still reaches stable system`);
  assert(build.includes('RUNTIME_TREE_BOUNDARY_2026_10_23'), `${target}: missing boundary marker`);
  buildNode.parameters.jsCode = build;

  let parse = parseNode.parameters.jsCode;
  parse = replaceOnce(parse,
    `if (runtime.stage === 'enforce' && (runtime.status === 'handoff'
  || ((runtime.action === 'answer_catalog' || runtime.action === 'welcome_answer') && runtime.field))) {
  output = stripTrailingOffer(output);
}
`,
    `if (runtime.stage === 'enforce' && (runtime.status === 'handoff'
  || ((runtime.action === 'answer_catalog' || runtime.action === 'welcome_answer') && runtime.field))) {
  output = stripTrailingOffer(output);
}
// Antes de P1 el modelo solo informa. Cualquier pregunta final sería una ruta
// improvisada fuera del árbol, así que se retira sin conocer etiquetas concretas.
if (runtime.stage === 'enforce' && runtime.action === 'answer_catalog'
  && !runtime.question && !runtime.field && runtime.requestId) {
  const factualOnly = output.replace(/(?:\\\\n|\\s)*¿[^¿?]+\\?(?:\\\\n|[\\s\\p{Extended_Pictographic}️])*$/u, '').trim();
  if (/[\\p{L}\\d]/u.test(factualOnly)) output = factualOnly;
}
`, `${target}: trim improvised pre-root question`);
  parseNode.parameters.jsCode = parse;

  let advance = advanceNode.parameters.jsCode;
  advance = replaceOnce(advance,
    "const advanceOffered = /(?:quieres|quiere|deseas|desea|te gustaria|le gustaria|podemos).{0,120}(?:revis|cotiz|agend|reserv|asesor|avanz|continu|horari)|\\b(?:agendamos|avanzamos|continuamos)\\b/.test(priorText);",
    "const advanceOffered = /(?:quieres|quiere|deseas|desea|te gustaria|le gustaria|podemos).{0,80}(?:continuar|seguir|avanzar)|\\b(?:continuamos|seguimos|avanzamos)\\b/.test(priorText);",
    `${target}: generic advance offer`);
  advanceNode.parameters.jsCode = advance;

  writeFileSync(file, `${JSON.stringify(workflow, null, 2)}\n`);
  console.log(`${target}: runtime-owned tree boundary applied`);
}
