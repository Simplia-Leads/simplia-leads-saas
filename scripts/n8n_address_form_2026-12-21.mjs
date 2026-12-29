// Trato de tú o de usted en los flujos del asistente (citas y reuniones, 2026-12-21).
//
// El negocio elige el trato en «Tono y emojis». El compilador ya escribe sus plantillas en ese trato y
// deja en el prompt la línea «TRATO AL CLIENTE: …». Este parche hace lo que falta del lado de n8n:
//
//   1. BOT_BUILD_REQUEST deja de ordenarle al modelo «usa siempre trato de usted» y pasa a seguir el
//      trato del prompt publicado. Sin esto, un negocio en «tú» recibe plantillas en «tú» y un modelo
//      al que se le ordena hablar de usted: dos instrucciones contradictorias.
//   2. QUALIFICATION_DIRECT_REPLY, BOT_PARSE_RESPONSE, «Which appointment do you want to delete?» y
//      «Answer cita duplicada» pasan SUS PROPIOS textos fijos por el catálogo de
//      `supabase/functions/_shared/address-form.ts`, que se copia tal cual dentro del nodo
//      (tests/features/addressForm.test.mjs lo compara). Lo que sale del prompt publicado NO se toca:
//      ya viene en su trato, y una plantilla que el negocio editó a mano se respeta como la escribió.
//   3. RESPONSE_CHUNKER_FINAL reconoce la confirmación en los DOS tratos. Sin esto, la confirmación de
//      un negocio en «tú» deja de limpiarse (zona horaria y fecha legible) porque el reconocedor busca
//      «su cita ha sido agendada».
//
// El trato lo lee cada nodo del prompt publicado, que es el único canal: viaja con la versión, así que
// las plantillas y el trato nunca se contradicen (un negocio publicado no cambia hasta republicar).
//
// Uso: node scripts/n8n_address_form_2026-12-21.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_address_form_2026-12-21.mjs --env=pruebas --apply
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { addressFormN8nSnippet } = jiti("../supabase/functions/_shared/address-form.ts");

export const MARK = "ADDRESS_FORM_2026_12_21";

/** Lo mismo que `addressFormFromPrompt`, leído del prompt publicado que ya carga el flujo. */
const READER = `// ${MARK}: el trato (de tú o de usted) lo elige el negocio y viaja en el prompt publicado.
const ADDRESS_FORM = (function () {
  try {
    return /TRATO AL CLIENTE:\\s*tú/i.test(String($('RENDER_PROMPT_FROM_DB').first().json.compiled_prompt || ''))
      ? 'tu' : 'usted';
  } catch (e) { return 'usted'; }
})();`;

const catalogBlock = () => `${READER}\n${addressFormN8nSnippet()}\n`;

const replaceOnce = (code, oldText, newText, label) => {
    assert.equal(code.split(oldText).length, 2, `${label}: texto inesperado`);
    return code.replace(oldText, () => newText);
};

/** Mete el lector del trato y el catálogo al inicio del nodo, una sola vez. */
const withCatalog = (code, label) => {
    assert.ok(!code.includes(MARK), `${label}: el catálogo ya estaba`);
    return `${catalogBlock()}\n${code}`;
};

/** Cola fija del catálogo: el cierre de `addressForm(...)` más la línea en blanco que lo separa del nodo. */
const CATALOG_END = "\n  });\n}\n\n";

/**
 * Vuelve a escribir el catálogo ya puesto, sin tocar el resto del nodo. Así una entrada nueva del
 * catálogo llega al flujo sin tener que revertir el inventario versionado a mano.
 */
const refreshCatalog = (code, label) => {
    const start = code.indexOf(`// ${MARK}`);
    assert.ok(start >= 0, `${label}: el catálogo no estaba`);
    const end = code.indexOf(CATALOG_END, start);
    assert.ok(end > start, `${label}: no se encontró el final del catálogo`);
    return `${code.slice(0, start)}${catalogBlock()}\n${code.slice(end + CATALOG_END.length)}`;
};

/** Textos propios de cada nodo: se envuelven en `addressForm(...)`, nunca lo que sale del prompt. */
const OWN_TEXTS = {
    QUALIFICATION_DIRECT_REPLY: [
        [
            String.raw`const defaultWelcome = '👋 ¡Hola! Bienvenido a ' + business + '. Soy el asistente de ' + business + ' y con gusto le ayudo.';`,
            String.raw`const defaultWelcome = addressForm('👋 ¡Hola! Bienvenido a ' + business + '. Soy el asistente de ' + business + ' y con gusto le ayudo.');`,
        ],
        [
            String.raw`  const fallback = '🔒 Al compartir sus datos, acepta que sean tratados conforme a la ley de protección de datos personales. Puede solicitar su acceso, corrección o eliminación en cualquier momento.';`,
            String.raw`  const fallback = addressForm('🔒 Al compartir sus datos, acepta que sean tratados conforme a la ley de protección de datos personales. Puede solicitar su acceso, corrección o eliminación en cualquier momento.');`,
        ],
        [
            String.raw`    ? 'Perfecto. Para que un asesor de nuestro equipo le contacte' + (r.product ? ' sobre ' + r.product : '') + ', necesito algunos datos.'
    : 'Perfecto. Para coordinar su ' + (r.objective === 'appointments' ? 'cita' : 'reunión') + ' con un asesor' + (r.product ? ' sobre ' + r.product : '') + ', necesito algunos datos.')
  : '';`,
            String.raw`    ? addressForm('Perfecto. Para que un asesor de nuestro equipo le contacte') + (r.product ? ' sobre ' + r.product : '') + ', necesito algunos datos.'
    : addressForm('Perfecto. Para coordinar su ' + (r.objective === 'appointments' ? 'cita' : 'reunión') + ' con un asesor') + (r.product ? ' sobre ' + r.product : '') + ', necesito algunos datos.')
  : '';`,
        ],
        [
            String.raw`const KIND_PREFIX = { greeting: '¡Hola! 😊 Con gusto seguimos.', acknowledgement: 'Con gusto. Para continuar:',
  data_ahead: 'Gracias. Primero, para orientarle mejor:', declines_person: 'De acuerdo, seguimos por aquí.',
  booking: 'Con gusto le ayudo a agendar. Primero:' };
const kindPrefix = KIND_PREFIX[r.messageKind] || '';`,
            String.raw`const KIND_PREFIX = { greeting: '¡Hola! 😊 Con gusto seguimos.', acknowledgement: 'Con gusto. Para continuar:',
  data_ahead: 'Gracias. Primero, para orientarle mejor:', declines_person: 'De acuerdo, seguimos por aquí.',
  booking: 'Con gusto le ayudo a agendar. Primero:' };
const kindPrefix = addressForm(KIND_PREFIX[r.messageKind] || '');`,
        ],
        [
            String.raw`  const fallback = 'Apreciamos mucho su tiempo [nombre]. Si en otra ocasión desea conocer más sobre nuestros servicios, será un placer atenderle.';`,
            String.raw`  const fallback = addressForm('Apreciamos mucho su tiempo [nombre]. Si en otra ocasión desea conocer más sobre nuestros servicios, será un placer atenderle.');`,
        ],
        [
            String.raw`const resumeLine = r.bookingAvailable === true ? '\n\nSi prefiere agendar ahora mismo, dígamelo y seguimos por aquí.' : '';`,
            String.raw`const resumeLine = r.bookingAvailable === true ? addressForm('\n\nSi prefiere agendar ahora mismo, dígamelo y seguimos por aquí.') : '';`,
        ],
        [
            String.raw`const handoffText = 'Gracias por contarnos. Ya le avisé a nuestro equipo para que una persona revise su caso y continúe con usted por este mismo chat. Mientras tanto, si tiene cualquier duda sobre nuestros productos, con gusto le ayudo.';`,
            String.raw`const handoffText = addressForm('Gracias por contarnos. Ya le avisé a nuestro equipo para que una persona revise su caso y continúe con usted por este mismo chat. Mientras tanto, si tiene cualquier duda sobre nuestros productos, con gusto le ayudo.');`,
        ],
        [
            String.raw`const firstOpening = r.firstKind === 'booking' ? 'Con gusto le ayudo a agendar.'
  : r.firstKind === 'intent' ? 'Con gusto le ayudo.' : welcomeLine;`,
            String.raw`const firstOpening = r.firstKind === 'booking' ? addressForm('Con gusto le ayudo a agendar.')
  : r.firstKind === 'intent' ? addressForm('Con gusto le ayudo.') : welcomeLine;`,
        ],
        [
            String.raw`  output = parts.full || (defaultWelcome + '\n\n¿En qué puedo ayudarle hoy?');`,
            String.raw`  output = parts.full || (defaultWelcome + addressForm('\n\n¿En qué puedo ayudarle hoy?'));`,
        ],
        [
            String.raw`  output = welcomeLine + '\n\n' + (r.field?.question || 'Para atenderle mejor, ¿me comparte su nombre y apellido?');`,
            String.raw`  output = welcomeLine + '\n\n' + (r.field?.question || addressForm('Para atenderle mejor, ¿me comparte su nombre y apellido?'));`,
        ],
        [
            String.raw`  output = '¡Hola de nuevo! Cuénteme, ¿en qué puedo ayudarle?';`,
            String.raw`  output = addressForm('¡Hola de nuevo! Cuénteme, ¿en qué puedo ayudarle?');`,
        ],
        [
            String.raw`  output = (r.reason === 'complaint' ? 'Disculpe las molestias.' : 'Con gusto le ayudo a aclararlo.') + ' Si prefiere que una persona de nuestro equipo continúe con usted, ¿desea que le avise?';`,
            String.raw`  output = addressForm((r.reason === 'complaint' ? 'Disculpe las molestias.' : 'Con gusto le ayudo a aclararlo.') + ' Si prefiere que una persona de nuestro equipo continúe con usted, ¿desea que le avise?');`,
        ],
        [
            String.raw`  output = r.reason === 'booking_requested' ? 'Con gusto le ayudo a agendar.'
    : r.reason === 'route_reopened' ? 'Perfecto, con gusto seguimos con eso.' : 'De acuerdo, seguimos por aquí.';`,
            String.raw`  output = addressForm(r.reason === 'booking_requested' ? 'Con gusto le ayudo a agendar.'
    : r.reason === 'route_reopened' ? 'Perfecto, con gusto seguimos con eso.' : 'De acuerdo, seguimos por aquí.');`,
        ],
        [
            String.raw`  output = 'Sin problema. Cuando guste, aquí estaré para seguir con usted.';`,
            String.raw`  output = addressForm('Sin problema. Cuando guste, aquí estaré para seguir con usted.');`,
        ],
        [
            String.raw`    : r.prompt || r.field?.question || '¿Desea agendar una o tiene alguna consulta?';
  output = 'No veo ninguna reserva registrada en esta conversación.\n\n' + pendingStep;`,
            String.raw`    : r.prompt || r.field?.question || addressForm('¿Desea agendar una o tiene alguna consulta?');
  output = 'No veo ninguna reserva registrada en esta conversación.\n\n' + pendingStep;`,
        ],
        [
            String.raw`  output = 'Ya le avisé a nuestro equipo y una persona le escribirá por este mismo chat. Mientras tanto, si tiene cualquier pregunta sobre nuestros productos, con gusto le respondo.' + resumeLine;`,
            String.raw`  output = addressForm('Ya le avisé a nuestro equipo y una persona le escribirá por este mismo chat. Mientras tanto, si tiene cualquier pregunta sobre nuestros productos, con gusto le respondo.') + resumeLine;`,
        ],
        [
            String.raw`  output = 'Para su caso, una persona de nuestro equipo coordinará la ' + (r.objective === 'appointments' ? 'cita' : 'reunión') + ' con usted por este mismo chat. Mientras tanto, si tiene cualquier pregunta sobre nuestros productos, con gusto le respondo.';`,
            String.raw`  output = addressForm('Para su caso, una persona de nuestro equipo coordinará la ' + (r.objective === 'appointments' ? 'cita' : 'reunión') + ' con usted por este mismo chat. Mientras tanto, si tiene cualquier pregunta sobre nuestros productos, con gusto le respondo.');`,
        ],
        [
            String.raw`  const pendingLabel = r.field?.key === 'full_name' ? 'Su nombre y apellido' : 'Su ' + String(r.field?.label || 'dato pendiente');
  output = 'Con gusto le ayudo con eso.\n\n🔒 Para continuar, aún necesito:\n• ' + pendingLabel`,
            String.raw`  const pendingLabel = r.field?.key === 'full_name' ? addressForm('Su nombre y apellido') : addressForm('Su ') + String(r.field?.label || 'dato pendiente');
  output = addressForm('Con gusto le ayudo con eso.\n\n🔒 Para continuar, aún necesito:\n• ') + pendingLabel`,
        ],
        [
            String.raw`  output = ['Claro, le explico 😊 Con esta pregunta conocemos qué le interesa para orientarle mejor y preparar ' + (r.objective === 'appointments' ? 'su cita' : 'su reunión') + ' con la opción adecuada. Puede responder con el número o con sus propias palabras.',`,
            String.raw`  output = [addressForm('Claro, le explico 😊 Con esta pregunta conocemos qué le interesa para orientarle mejor y preparar ' + (r.objective === 'appointments' ? 'su cita' : 'su reunión') + ' con la opción adecuada. Puede responder con el número o con sus propias palabras.'),`,
        ],
        [
            String.raw`  const notedPrefix = r.noted === true && r.firstContact !== true ? 'Perfecto, lo tengo presente. Primero, para orientarle mejor:' : '';
  const prefix = r.action === 'ask_priority'
    ? 'Para continuar, ¿cuál de estas opciones atendemos primero?'
    : notedPrefix ? notedPrefix
    : r.action === 'clarify' && kindPrefix ? kindPrefix
    : r.action === 'clarify' && incomingIsGreeting ? '¡Hola! 😊 Con gusto seguimos.'
    : r.action === 'clarify' && r.question?.answerKind === 'free_text' ? 'Disculpe, no logré entender su respuesta. ¿Me lo puede contar con otras palabras?'
    : r.action === 'clarify' ? 'Disculpe, no logré identificar su respuesta. ¿Cuál de estas opciones se acerca más a lo que busca? Puede escribirla con sus palabras o indicar el número.' : '';`,
            String.raw`  const notedPrefix = r.noted === true && r.firstContact !== true ? 'Perfecto, lo tengo presente. Primero, para orientarle mejor:' : '';
  const prefix = addressForm(r.action === 'ask_priority'
    ? 'Para continuar, ¿cuál de estas opciones atendemos primero?'
    : notedPrefix ? notedPrefix
    : r.action === 'clarify' && kindPrefix ? kindPrefix
    : r.action === 'clarify' && incomingIsGreeting ? '¡Hola! 😊 Con gusto seguimos.'
    : r.action === 'clarify' && r.question?.answerKind === 'free_text' ? 'Disculpe, no logré entender su respuesta. ¿Me lo puede contar con otras palabras?'
    : r.action === 'clarify' ? 'Disculpe, no logré identificar su respuesta. ¿Cuál de estas opciones se acerca más a lo que busca? Puede escribirla con sus palabras o indicar el número.' : '');`,
        ],
        [
            String.raw`  output = 'Gracias por contarnos. Por ahora no tenemos una opción que se ajuste a lo que busca. Si desea explorar otra alternativa, con gusto le ayudo.';`,
            String.raw`  output = addressForm('Gracias por contarnos. Por ahora no tenemos una opción que se ajuste a lo que busca. Si desea explorar otra alternativa, con gusto le ayudo.');`,
        ],
    ],
    BOT_PARSE_RESPONSE: [
        [
            String.raw`    + '\n\nSi desea el detalle de alguno, pregúnteme por su nombre.';`,
            String.raw`    + addressForm('\n\nSi desea el detalle de alguno, pregúnteme por su nombre.');`,
        ],
        [
            String.raw`      ? (listsSlots ? '\n\n¿Cuál horario prefiere para su ' + noun + '?' : '\n\n¿Desea que revisemos los horarios disponibles para coordinar una ' + noun + '?')
      : '\n\n¿Desea que avancemos para coordinar una ' + noun + '?';`,
            String.raw`      ? addressForm(listsSlots ? '\n\n¿Cuál horario prefiere para su ' + noun + '?' : '\n\n¿Desea que revisemos los horarios disponibles para coordinar una ' + noun + '?')
      : addressForm('\n\n¿Desea que avancemos para coordinar una ' + noun + '?');`,
        ],
        [
            String.raw`        + '\n\n¿Cuál desea eliminar o cancelar? Responda únicamente con el número (por ejemplo, 1).';`,
            String.raw`        + addressForm('\n\n¿Cuál desea eliminar o cancelar? Responda únicamente con el número (por ejemplo, 1).');`,
        ],
        [
            String.raw`    output += '\n\n📬 Le enviamos la información por correo. Si no la ve en su bandeja de entrada, revise Spam o Correo no deseado y márquela como «No es spam».';`,
            String.raw`    output += addressForm('\n\n📬 Le enviamos la información por correo. Si no la ve en su bandeja de entrada, revise Spam o Correo no deseado y márquela como «No es spam».');`,
        ],
    ],
};

/** `output = 'Con gusto le ayudo…'` aparece varias veces con el mismo texto: se cambian todas. */
const REPEATED_TEXTS = {
    BOT_PARSE_RESPONSE: [
        [
            String.raw`if (!/[\p{L}\d]/u.test(output)) output = 'Con gusto le ayudo con eso.';`,
            String.raw`if (!/[\p{L}\d]/u.test(output)) output = addressForm('Con gusto le ayudo con eso.');`,
        ],
        [
            String.raw`if (!/[\p{L}\d]/u.test(output)) output = 'Con gusto le ayudo.';`,
            String.raw`if (!/[\p{L}\d]/u.test(output)) output = addressForm('Con gusto le ayudo.');`,
        ],
    ],
};

/** Reconocedores de texto fijo: tienen que aceptar los dos tratos o dejan de reconocer la plantilla. */
const RECOGNIZERS = {
    citas: {
        RESPONSE_CHUNKER_FINAL: [
            [
                String.raw`if (/su cita ha sido agendada/i.test(String(text).normalize('NFD').replace(/[̀-ͯ]/g, ''))) {`,
                String.raw`if (/[st]u cita ha sido agendada/i.test(String(text).normalize('NFD').replace(/[̀-ͯ]/g, ''))) {`,
            ],
            [
                String.raw`.replace(/(?:\\n|\n)?[^\n\\]*no olvide llevar los requisitos[^\n\\]*/gi, '')`,
                String.raw`.replace(/(?:\\n|\n)?[^\n\\]*no olvide?s? llevar los requisitos[^\n\\]*/gi, '')`,
            ],
        ],
    },
    reuniones: {
        RESPONSE_CHUNKER_FINAL: [
            [
                String.raw`    n.includes("su reunion ha sido registrada correctamente") &&`,
                String.raw`    /[st]u reunion ha sido registrada correctamente/.test(n) &&`,
            ],
            [
                String.raw`  return n.includes("su reunion ha sido registrada correctamente") && !n.includes("invitacion envia`,
                String.raw`  return /[st]u reunion ha sido registrada correctamente/.test(n) && !n.includes("invitacion envia`,
            ],
            [
                String.raw`    if (normalizeForMatch(line).includes("su reunion ha sido registrada")) break;`,
                String.raw`    if (/[st]u reunion ha sido registrada/.test(normalizeForMatch(line))) break;`,
            ],
            [
                String.raw`      normalized.includes("su reunion ha sido registrada correctamente")`,
                String.raw`      /[st]u reunion ha sido registrada correctamente/.test(normalized)`,
            ],
        ],
    },
};

/** El modelo ya no recibe «usa siempre trato de usted»: el trato lo manda el prompt del negocio. */
const BUILD_REQUEST_OLD = "y usa siempre trato de usted.";
const BUILD_REQUEST_NEW = "y mantén SIEMPRE el trato (de tú o de usted) que indique la línea «TRATO AL CLIENTE» del prompt del negocio, sin mezclar los dos.";

const nodeOf = (workflow, name) => {
    const node = workflow.nodes.find((item) => item.name === name);
    assert(node, `${name} no encontrado`);
    return node;
};

export const patchWorkflow = (workflow) => {
    // El flujo de reuniones se llama «Onborading Meeting scheduling» (sin la palabra «reunión»).
    const name = /reuni|meeting/i.test(String(workflow.name || "")) ? "reuniones" : "citas";
    const reply = nodeOf(workflow, "QUALIFICATION_DIRECT_REPLY");
    if (reply.parameters.jsCode.includes(MARK)) {
        for (const nodeName of Object.keys(OWN_TEXTS)) {
            const node = nodeOf(workflow, nodeName);
            node.parameters.jsCode = refreshCatalog(node.parameters.jsCode, nodeName);
        }
        return workflow;
    }

    // 1) El modelo sigue el trato del prompt.
    const build = nodeOf(workflow, "BOT_BUILD_REQUEST");
    build.parameters.jsCode = replaceOnce(build.parameters.jsCode, BUILD_REQUEST_OLD, BUILD_REQUEST_NEW, "BOT_BUILD_REQUEST");

    // 2) Los textos propios de cada nodo, en el trato del negocio.
    for (const [nodeName, edits] of Object.entries(OWN_TEXTS)) {
        const node = nodeOf(workflow, nodeName);
        let code = withCatalog(node.parameters.jsCode, nodeName);
        for (const [oldText, newText] of edits) code = replaceOnce(code, oldText, newText, `${nodeName}`);
        for (const [oldText, newText] of REPEATED_TEXTS[nodeName] || []) {
            assert.ok(code.includes(oldText), `${nodeName}: no se encontró «${oldText.slice(0, 40)}…»`);
            code = code.split(oldText).join(newText);
        }
        node.parameters.jsCode = code;
    }

    // 3) Los reconocedores aceptan los dos tratos.
    for (const [nodeName, edits] of Object.entries(RECOGNIZERS[name])) {
        const node = nodeOf(workflow, nodeName);
        let code = node.parameters.jsCode;
        for (const [oldText, newText] of edits) code = replaceOnce(code, oldText, newText, `${nodeName} (${name})`);
        node.parameters.jsCode = code;
    }
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_address_form_2026-12-21.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado`);
    }
}
